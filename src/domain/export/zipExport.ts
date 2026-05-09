import JSZip from "jszip";
import { serializeSrt } from "../srt/serializeSrt";
import type { ExportFilePlan } from "./exportPlan";

export async function buildSrtZip(files: ExportFilePlan[]): Promise<Blob> {
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.fileName, serializeSrt(file.track.cues, file.variant));
  }
  return zip.generateAsync({ type: "blob" });
}

export function defaultZipName(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `字幕导出_${yyyy}-${mm}-${dd}.zip`;
}
