import { useRef, useState } from "react";
import type { ExtractedNotes } from "./pdf";

export type ReadNotesFile = (
  file: File,
  onProgress: (message: string) => void
) => Promise<ExtractedNotes>;

/** State and handler for a hidden file input that adds notes from a file. */
export function useNotesFile(
  readFile: ReadNotesFile,
  onText: (text: string, fileName: string) => void
) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // Lets the same file be picked again.
    if (!file) return;
    setError(null);
    setProgress("Reading file...");
    try {
      const { text, warning } = await readFile(file, setProgress);
      if (text) onText(text, file.name);
      setError(
        text ? warning : warning ?? "No text or handwriting was found in that file."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that file.");
    } finally {
      setProgress(null);
    }
  };

  return { inputRef, progress, error, setError, handleChange };
}
