import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  formatTime,
  loadModelStatus,
  MAX_MODELS,
  modelLabel,
  PROVIDERS,
  type ModelStatus,
} from "../lib/models";
import type { ModelProvider, TutorModel } from "../types";

interface ModelsDialogProps {
  models: TutorModel[];
  onChange: (models: TutorModel[]) => void;
  onClose: () => void;
}

const PROVIDER_IDS = Object.keys(PROVIDERS) as ModelProvider[];

function describeStatus(status: ModelStatus | undefined): string {
  if (!status) return "Ready";
  if (status.kind === "limit") {
    return `Daily limit reached. Back after ${formatTime(status.until)}`;
  }
  if (status.kind === "key") return "Its API key was refused";
  if (status.kind === "request") return "Didn't work last time. Check the model name";
  return "Busy. Will be tried again shortly";
}

export function ModelsDialog({ models, onChange, onClose }: ModelsDialogProps) {
  const [adding, setAdding] = useState(models.length === 0);
  const [provider, setProvider] = useState<ModelProvider>("openrouter");
  const [modelName, setModelName] = useState(PROVIDERS.openrouter.defaultModel);
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [readsImages, setReadsImages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = loadModelStatus();

  const cleanUrl = baseUrl.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
  const savedKey = models.find(
    (m) => m.provider === provider && (provider !== "custom" || m.baseUrl === cleanUrl)
  )?.apiKey;

  const pickProvider = (next: ModelProvider) => {
    setProvider(next);
    setModelName(PROVIDERS[next].defaultModel);
    setReadsImages(PROVIDERS[next].readsImages);
    setApiKey("");
    setError(null);
  };

  const move = (index: number, by: number) => {
    const next = [...models];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    onChange(next);
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const model = modelName.trim();
    const key = apiKey.trim() || savedKey;
    const url = provider === "custom" ? cleanUrl : "";
    if (!model) return setError("Enter the model's name.");
    if (provider === "custom" && !/^https:\/\/\S+$/.test(url)) {
      return setError("Enter the service's API address, starting with https://");
    }
    if (!key) return setError("Paste an API key.");
    if (models.some((m) => m.provider === provider && m.model === model && m.baseUrl === url && m.apiKey === key)) {
      return setError("That model is already in your list.");
    }
    onChange([
      ...models,
      { id: crypto.randomUUID(), provider, model, baseUrl: url, apiKey: key, readsImages },
    ]);
    setAdding(false);
    setApiKey("");
    setError(null);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card models-dialog"
        role="dialog"
        aria-label="AI models"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <Sparkles size={18} />
          <h3>AI Models</h3>
        </div>
        <p className="modal-desc">
          The tutor uses the first model that's ready. If it hits its limit or
          goes down, the next one takes over. Models and keys are saved to your
          account, so they work on all your devices.
        </p>

        {models.length === 0 && (
          <ol className="setup-steps">
            <li>Pick a service. Gemini and OpenRouter both have free models.</li>
            <li>Open its "get one" link, sign in there and create an API key.</li>
            <li>
              Paste the key below. Use a key made just for this app, so you can
              cancel it without affecting anything else.
            </li>
          </ol>
        )}

        {models.length > 0 && (
          <ol className="model-list">
            {models.map((m, i) => (
              <li key={m.id} className="model-item">
                <div className="model-info">
                  <span className="model-name">
                    {i + 1}. {modelLabel(m)}
                  </span>
                  <span className="model-sub">
                    {m.provider === "custom" ? new URL(m.baseUrl).host : PROVIDERS[m.provider].name}
                    {m.readsImages ? " · reads handwriting" : ""}
                  </span>
                  <span className={`model-sub ${status[m.id] ? "resting" : ""}`}>
                    {describeStatus(status[m.id])}
                  </span>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${modelLabel(m)} up`}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Move ${modelLabel(m)} down`}
                  disabled={i === models.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${modelLabel(m)}`}
                  onClick={() => {
                    if (window.confirm(`Remove ${modelLabel(m)} and its saved key?`)) {
                      onChange(models.filter((x) => x.id !== m.id));
                    }
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </li>
            ))}
          </ol>
        )}

        {adding ? (
          <form onSubmit={handleAdd} className="modal-form">
            <label className="model-field">
              <span>Service</span>
              <select
                value={provider}
                onChange={(e) => pickProvider(e.target.value as ModelProvider)}
              >
                {PROVIDER_IDS.map((id) => (
                  <option key={id} value={id}>
                    {id === "custom" ? "Other (OpenAI-compatible)" : PROVIDERS[id].name}
                  </option>
                ))}
              </select>
            </label>
            {provider === "custom" && (
              <label className="model-field">
                <span>API address</span>
                <input
                  type="url"
                  placeholder="https://api.example.com/v1"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                />
              </label>
            )}
            <label className="model-field">
              <span>Model name</span>
              <input
                type="text"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
              />
            </label>
            <label className="model-field">
              <span>
                API key{" "}
                {PROVIDERS[provider].keyUrl && (
                  <a href={PROVIDERS[provider].keyUrl} target="_blank" rel="noreferrer">
                    (get one)
                  </a>
                )}
              </span>
              <input
                type="password"
                autoComplete="off"
                placeholder={savedKey ? "Leave blank to reuse your saved key" : "Paste your key"}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={readsImages}
                onChange={(e) => setReadsImages(e.target.checked)}
              />
              <span>Use for handwriting and photos</span>
            </label>
            {error && (
              <div className="error-text" role="alert">
                {error}
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => (models.length > 0 ? setAdding(false) : onClose())}
              >
                Cancel
              </button>
              <button type="submit" className="primary-btn">
                Add Model
              </button>
            </div>
          </form>
        ) : (
          <div className="modal-actions">
            <button
              type="button"
              className="secondary-btn"
              disabled={models.length >= MAX_MODELS}
              onClick={() => setAdding(true)}
            >
              <Plus size={15} />
              <span>Add a Model</span>
            </button>
            <button type="button" className="primary-btn" onClick={onClose}>
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
