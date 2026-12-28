import { GoogleGenAI } from "@google/genai";
import type { ModelProvider, TutorModel } from "../types";

// The tutor can use several models. They're tried in the user's order, and one
// that is at its limit or down is skipped until it should work again.

/** Must match firestore.rules. */
export const MAX_MODELS = 30;

export const PROVIDERS: Record<
  ModelProvider,
  { name: string; defaultModel: string; keyUrl: string; baseUrl: string; readsImages: boolean }
> = {
  openrouter: {
    name: "OpenRouter",
    defaultModel: "nvidia/nemotron-3.5-super-vl:free",
    keyUrl: "https://openrouter.ai/settings/keys",
    baseUrl: "https://openrouter.ai/api/v1",
    readsImages: false,
  },
  gemini: {
    name: "Gemini",
    defaultModel: "gemini-3.5-flash-lite",
    keyUrl: "https://aistudio.google.com/apikey",
    baseUrl: "",
    readsImages: true,
  },
  custom: {
    name: "Other",
    defaultModel: "",
    keyUrl: "",
    baseUrl: "",
    readsImages: false,
  },
};

export function modelLabel(model: Pick<TutorModel, "model">): string {
  return (model.model.split("/").pop() ?? model.model).replace(/:free$/, "");
}

/* ---------- Which models are resting ---------- */

type FailureKind = "limit" | "busy" | "key" | "request" | "reply";

export interface ModelStatus {
  kind: FailureKind;
  until: number;
}

const STATUS_KEY = "strict_tutor_model_status_v1";
const MINUTE = 60_000;

/** Models being skipped on this device, by id. Holds no keys. */
export function loadModelStatus(): Record<string, ModelStatus> {
  try {
    const all = JSON.parse(localStorage.getItem(STATUS_KEY) ?? "{}") as Record<
      string,
      ModelStatus
    >;
    return Object.fromEntries(
      Object.entries(all).filter(([, s]) => s.until > Date.now())
    );
  } catch {
    return {};
  }
}

export function clearModelStatus(): void {
  localStorage.removeItem(STATUS_KEY);
}

function rest(ids: string[], status: ModelStatus) {
  const all = loadModelStatus();
  for (const id of ids) all[id] = status;
  try {
    localStorage.setItem(STATUS_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage errors
  }
}

function wake(id: string) {
  const all = loadModelStatus();
  delete all[id];
  localStorage.setItem(STATUS_KEY, JSON.stringify(all));
}

/* ---------- Errors ---------- */

export class ModelError extends Error {
  kind: FailureKind;
  /** How long to skip the model for. */
  restMs: number;
  /** True if every model using the same key is affected. */
  wholeKey: boolean;
  /** True if the service itself failed, rather than turning us away. */
  isOutage = false;

  constructor(kind: FailureKind, message: string, restMs = 0, wholeKey = false) {
    super(message);
    this.kind = kind;
    this.restMs = restMs;
    this.wholeKey = wholeKey;
  }
}

/** Reads waits like "retry in 14h28m47s" or "retry in 12.5s". */
function parseWait(text: string): number | null {
  const m = text.match(/(?:retry|try again) in\s+(?:(\d+)h)?\s*(?:(\d+)m(?!s))?\s*(?:([\d.]+)s)?/i);
  const seconds =
    Number(m?.[1] ?? 0) * 3600 + Number(m?.[2] ?? 0) * 60 + Number(m?.[3] ?? 0);
  return seconds > 0 ? seconds * 1000 : null;
}

/** `text` is the provider's error message or response body. */
export function classifyError(status: number | undefined, text: string): ModelError {
  if (
    status === 401 ||
    status === 402 ||
    status === 403 ||
    /api.?key not valid|invalid api.?key/i.test(text)
  ) {
    return new ModelError("key", "its API key was refused", 10 * MINUTE, true);
  }
  if (status === 429 || /quota/i.test(text)) {
    const daily = /per[\s-]?day|daily/i.test(text);
    const reset = Number(text.match(/X-RateLimit-Reset\\?"?:\s*\\?"?(\d{13})/i)?.[1] ?? 0);
    const wait =
      parseWait(text) ?? (reset > Date.now() ? reset - Date.now() : null);
    return daily
      ? new ModelError(
          "limit",
          "it's at its daily limit",
          wait ?? 60 * MINUTE,
          /free-models-per-day/i.test(text)
        )
      : new ModelError("busy", "it's busy", Math.min(wait ?? MINUTE, 10 * MINUTE));
  }
  if (status === undefined || status >= 500 || status === 408) {
    const error = new ModelError("busy", "it's not responding", MINUTE);
    error.isOutage = true;
    return error;
  }
  if (status === 404) {
    return new ModelError("request", "the model wasn't found", 10 * MINUTE);
  }
  return new ModelError("request", "it couldn't handle the request", MINUTE);
}

function toModelError(err: unknown): ModelError {
  if (err instanceof ModelError) return err;
  const text = err instanceof Error ? err.message : String(err);
  const status =
    (err as { status?: unknown } | null)?.status ?? text.match(/^\D{0,12}([45]\d\d)\b/)?.[1];
  return classifyError(status === undefined ? undefined : Number(status), text);
}

/** Thrown when no model could reply. */
export class NoModelError extends Error {
  /** When the first one should be ready, if they're only resting. */
  retryAt: number | null;

  constructor(message: string, retryAt: number | null) {
    super(message);
    this.retryAt = retryAt;
  }
}

/* ---------- Trying models in order ---------- */

/** Runs a request on the first model that can handle it. */
export async function withModels<T>(
  models: TutorModel[],
  needsImages: boolean,
  run: (model: TutorModel) => Promise<T>
): Promise<{ result: T; model: TutorModel }> {
  const usable = models.filter((m) => !needsImages || m.readsImages);
  if (usable.length === 0) {
    throw new NoModelError(
      needsImages
        ? "None of your AI models can read handwriting or scans. Add one that can, such as Gemini, then upload the file again."
        : "Please add an AI model first.",
      null
    );
  }

  const status = loadModelStatus();
  const ready = usable.filter((m) => !status[m.id]);
  // If all are resting, retry any that aren't at a daily limit.
  const order =
    ready.length > 0 ? ready : usable.filter((m) => status[m.id].kind !== "limit");

  const failures = new Map<string, string>();
  const usedUpKeys = new Set<string>();
  const wentDown = new Set<string>();
  const started = Date.now();
  const attempt = async (model: TutorModel) => {
    try {
      return { result: await run(model), model };
    } catch (err) {
      const error = toModelError(err);
      failures.set(model.id, `${modelLabel(model)}: ${error.message}`);
      if (error.isOutage) wentDown.add(model.id);
      if (error.wholeKey) usedUpKeys.add(model.apiKey);
      if (error.restMs > 0) {
        const ids = error.wholeKey
          ? models
              .filter((m) => m.provider === model.provider && m.apiKey === model.apiKey)
              .map((m) => m.id)
          : [model.id];
        rest(ids, { kind: error.kind, until: Date.now() + error.restMs });
      }
      return null;
    }
  };

  for (const model of order) {
    if (usedUpKeys.has(model.apiKey)) continue;
    const done = await attempt(model);
    if (done) return done;
  }
  // Outages often last only seconds, so give those one more chance.
  if (wentDown.size > 0 && Date.now() - started < 20_000) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    for (const model of order.filter((m) => wentDown.has(m.id))) {
      const done = await attempt(model);
      if (done) {
        wake(model.id);
        return done;
      }
    }
  }

  const now = loadModelStatus();
  const waits = usable.map((m) => now[m.id]).filter((s) => s !== undefined);
  const retryAt =
    waits.length > 0 ? Math.min(...waits.map((s) => s.until)) : null;
  if (retryAt && waits.length === usable.length && waits.every((s) => s.kind === "limit")) {
    throw new NoModelError(
      `${
        usable.length === 1 ? `${modelLabel(usable[0])} is` : "All of your models are"
      } at the daily limit. Try again after ${formatTime(retryAt)}, or add another model.`,
      retryAt
    );
  }
  throw new NoModelError(`No model could reply. ${[...failures.values()].join("; ")}.`, retryAt);
}

export function formatTime(ts: number): string {
  const time = new Date(ts).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  return new Date(ts).toDateString() === new Date().toDateString()
    ? time
    : `${time} tomorrow`;
}

/* ---------- Calling a model ---------- */

export type InputPart =
  | { type: "text"; text: string }
  | { type: "image"; jpegBase64: string };

export interface ModelRequest {
  system: string;
  input: InputPart[];
  /** JSON schema for the reply, or none for plain text. */
  schema?: object;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
}

export interface ModelReply {
  text: string;
  /** True if the reply hit the length limit. */
  cutOff: boolean;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export function callModel(model: TutorModel, req: ModelRequest): Promise<ModelReply> {
  return model.provider === "gemini" ? callGemini(model, req) : callOpenAi(model, req);
}

async function callGemini(model: TutorModel, req: ModelRequest): Promise<ModelReply> {
  const interaction = await new GoogleGenAI({
    apiKey: model.apiKey,
  }).interactions.create(
    {
      model: model.model,
      system_instruction: req.system,
      input: req.input.map((part) =>
        part.type === "text"
          ? { type: "text" as const, text: part.text }
          : {
              type: "image" as const,
              data: part.jpegBase64,
              mime_type: "image/jpeg" as const,
              resolution: "high" as const,
            }
      ),
      store: false,
      generation_config: {
        temperature: req.temperature,
        thinking_level: "minimal",
        max_output_tokens: req.maxTokens,
      },
      ...(req.schema
        ? {
            response_format: {
              type: "text" as const,
              mime_type: "application/json" as const,
              schema: req.schema,
            },
          }
        : {}),
    },
    // Moving on to the next model beats retrying this one.
    { maxRetries: 0, timeout: req.timeoutMs }
  );
  return {
    text: interaction.output_text ?? "",
    cutOff: interaction.status === "incomplete",
    inputTokens: interaction.usage?.total_input_tokens ?? 0,
    outputTokens: interaction.usage?.total_output_tokens ?? 0,
    totalTokens: interaction.usage?.total_tokens ?? 0,
  };
}

interface ChatCompletion {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  error?: { message?: string; code?: number };
}

async function callOpenAi(model: TutorModel, req: ModelRequest): Promise<ModelReply> {
  const isOpenRouter = model.provider === "openrouter";
  const base = (PROVIDERS[model.provider].baseUrl || model.baseUrl).replace(/\/+$/, "");
  const body = {
    model: model.model,
    messages: [
      {
        role: "system",
        content: req.schema
          ? `${req.system}\n\nReply with only a JSON object that matches this schema:\n${JSON.stringify(req.schema)}`
          : req.system,
      },
      {
        role: "user",
        content: req.input.some((p) => p.type === "image")
          ? req.input.map((p) =>
              p.type === "text"
                ? p
                : {
                    type: "image_url",
                    image_url: { url: `data:image/jpeg;base64,${p.jpegBase64}` },
                  }
            )
          : req.input.map((p) => (p.type === "text" ? p.text : "")).join("\n"),
      },
    ],
    temperature: req.temperature,
    // Some models on OpenRouter think first, which counts toward the limit.
    max_tokens: req.maxTokens * (isOpenRouter ? 3 : 1),
  };
  const extras = {
    ...(isOpenRouter ? { reasoning: { enabled: false } } : {}),
    ...(req.schema
      ? {
          response_format: {
            type: "json_schema",
            json_schema: { name: "reply", schema: req.schema },
          },
        }
      : {}),
  };

  const send = async (payload: object) => {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${model.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(req.timeoutMs),
    });
    return { status: res.status, text: await res.text() };
  };

  let res = await send({ ...body, ...extras });
  // Not every model accepts the optional settings.
  if (res.status === 400) res = await send(body);
  if (res.status !== 200) throw classifyError(res.status, res.text);

  let data: ChatCompletion;
  try {
    data = JSON.parse(res.text) as ChatCompletion;
  } catch {
    throw new ModelError("reply", "its reply couldn't be read");
  }
  // OpenRouter can report a provider's failure inside a 200 response.
  if (!data.choices?.length) {
    throw classifyError(data.error?.code ?? 500, res.text);
  }
  return {
    text: (data.choices[0].message?.content ?? "")
      .replace(/<think>[\s\S]*?<\/think>/g, "")
      .trim()
      .replace(/^```(?:json)?\s*|\s*```$/g, ""),
    cutOff: data.choices[0].finish_reason === "length",
    inputTokens: data.usage?.prompt_tokens ?? 0,
    outputTokens: data.usage?.completion_tokens ?? 0,
    totalTokens: data.usage?.total_tokens ?? 0,
  };
}
