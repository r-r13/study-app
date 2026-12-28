import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import JSZip from "jszip";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function extractXmlText(xmlString: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, "application/xml");
  const texts: string[] = [];
  const walker = doc.createTreeWalker(doc, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const val = node.nodeValue?.trim();
    if (val) texts.push(val);
    node = walker.nextNode();
  }
  return texts.join(" ");
}

async function extractPptxText(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || "0", 10);
      const numB = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || "0", 10);
      return numA - numB;
    });

  const slides: string[] = [];
  for (const path of slideFiles) {
    const xml = await zip.files[path].async("string");
    const slideNum = path.match(/slide(\d+)\.xml/i)?.[1] || "?";
    const text = extractXmlText(xml);
    if (text) {
      slides.push(`Slide ${slideNum}: ${text}`);
    }
  }
  return slides.join("\n\n").trim();
}

async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) return "";
  const xml = await docFile.async("string");
  return extractXmlText(xml).trim();
}

// Decoders for scanned images (JPEG 2000, JBIG2) and the standard PDF fonts.
// Without them, some pages would be drawn blank.
const PDF_ASSETS = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>(
      [
        "/node_modules/pdfjs-dist/wasm/{openjpeg,jbig2,qcms_bg}.wasm",
        "/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}",
      ],
      { query: "?url", import: "default", eager: true }
    )
  ).map(([path, url]) => [path.split("/").pop(), url])
);

class PdfAssetFactory {
  async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const url = PDF_ASSETS[filename];
    if (!url) throw new Error(`Missing PDF asset: ${filename}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Unable to load PDF asset: ${filename}`);
    return new Uint8Array(await res.arrayBuffer());
  }
}

/** Turns page pictures (base64 JPEG) into text, one entry per picture. */
export type TranscribePages = (
  images: string[],
  onWait: () => void
) => Promise<string[]>;

export interface ExtractedNotes {
  text: string;
  /** Set when some pages could not be read. */
  warning: string | null;
}

interface ExtractOptions {
  transcribe: TranscribePages;
  onProgress: (message: string) => void;
}

const PAGES_PER_REQUEST = 4;
const CONFIRM_ABOVE_PAGES = 20;
const MAX_IMAGE_SIDE = 1800;
// Pages with less typed text than this are treated as handwritten or scanned.
const MIN_TYPED_CHARS = 50;

function canvasToJpeg(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
}

async function renderPdfPage(page: pdfjsLib.PDFPageProxy): Promise<string> {
  const base = page.getViewport({ scale: 1 });
  const scale = MAX_IMAGE_SIDE / Math.max(base.width, base.height);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvasToJpeg(canvas);
}

async function extractPdfText(
  buffer: ArrayBuffer,
  { transcribe, onProgress }: ExtractOptions
): Promise<ExtractedNotes> {
  const task = pdfjsLib.getDocument({
    data: buffer,
    BinaryDataFactory: PdfAssetFactory,
  });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    const picturePages: number[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ");
      pages.push(pageText);
      if (pageText.replace(/\s/g, "").length < MIN_TYPED_CHARS) {
        picturePages.push(i);
      }
    }

    const requests = Math.ceil(picturePages.length / PAGES_PER_REQUEST);
    if (
      picturePages.length > CONFIRM_ABOVE_PAGES &&
      !window.confirm(
        `${picturePages.length} pages look handwritten or scanned. Reading them will use about ${requests} AI requests. Continue?`
      )
    ) {
      return { text: "", warning: "Upload cancelled." };
    }

    const unread: number[] = [];
    let failure = "";
    for (let i = 0; i < picturePages.length; i += PAGES_PER_REQUEST) {
      const batch = picturePages.slice(i, i + PAGES_PER_REQUEST);
      const status = `Reading handwriting: ${i} of ${picturePages.length} pages done...`;
      onProgress(status);
      try {
        const images: string[] = [];
        for (const n of batch) {
          images.push(await renderPdfPage(await pdf.getPage(n)));
        }
        const texts = await transcribe(images, () =>
          onProgress("The AI model is busy. Trying again shortly...")
        );
        batch.forEach((n, k) => {
          if (texts[k]) pages[n - 1] = texts[k];
          else if (!pages[n - 1].trim()) unread.push(n);
        });
      } catch (err) {
        // Keep the pages already read rather than losing them all.
        failure = err instanceof Error ? err.message : "Something went wrong.";
        unread.push(
          ...picturePages.slice(i).filter((n) => !pages[n - 1].trim())
        );
        break;
      }
    }

    const text = pages
      .map((p) => p.trim())
      .filter(Boolean)
      .join("\n\n");
    if (failure && !text) throw new Error(failure);
    const skipped = unread.length
      ? `No text was read from page${unread.length > 1 ? "s" : ""} ${unread.join(", ")}.`
      : "";
    return { text, warning: [failure, skipped].filter(Boolean).join(" ") || null };
  } finally {
    await task.destroy();
  }
}

async function extractImageText(
  file: File,
  { transcribe, onProgress }: ExtractOptions
): Promise<ExtractedNotes> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Couldn't open that picture. Try saving it as a JPG or PNG.");
  }
  const scale = Math.min(
    1,
    MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height)
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // JPEG has no transparency.
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  onProgress("Reading picture...");
  const [text] = await transcribe([canvasToJpeg(canvas)], () =>
    onProgress("The AI model is busy. Trying again shortly...")
  );
  return { text: text ?? "", warning: null };
}

export const ACCEPTED_NOTE_FILES =
  ".pdf,.pptx,.docx,.jpg,.jpeg,.png,.webp,.txt,.md,.markdown,.csv,.tsv,.json,.html,.htm,.rtf,.xml,.py,.js,.ts";

export async function extractNotesFromFile(
  file: File,
  options: ExtractOptions
): Promise<ExtractedNotes> {
  const name = file.name.toLowerCase();

  if (name.endsWith(".pdf") || file.type === "application/pdf") {
    return extractPdfText(await file.arrayBuffer(), options);
  }
  if (file.type.startsWith("image/") || /\.(jpe?g|png|webp)$/.test(name)) {
    return extractImageText(file, options);
  }

  let text: string;
  if (
    name.endsWith(".pptx") ||
    file.type ===
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  ) {
    text = await extractPptxText(await file.arrayBuffer());
  } else if (
    name.endsWith(".docx") ||
    file.type ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    text = await extractDocxText(await file.arrayBuffer());
  } else {
    text = (await file.text()).trim();
  }
  return { text, warning: null };
}
