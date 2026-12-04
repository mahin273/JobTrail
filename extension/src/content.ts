import { extractJobFromDocument, type ExtractedJob } from "./adapters/extract.js";

const selection = typeof window !== "undefined" ? (window.getSelection()?.toString() ?? "") : "";
const extracted = extractJobFromDocument(document, window.location.href, selection);

(globalThis as unknown as { __jobtrailCaptureResult?: ExtractedJob }).__jobtrailCaptureResult =
  extracted;
