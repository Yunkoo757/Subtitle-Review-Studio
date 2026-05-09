import * as OpenCC from "opencc-js";
import type { SubtitleCue } from "../project/projectTypes";

const toHans = OpenCC.Converter({ from: "tw", to: "cn" });
const toHant = OpenCC.Converter({ from: "cn", to: "tw" });

export function convertTextToHans(text: string): string {
  return toHans(text);
}

export function convertTextToHant(text: string): string {
  return toHant(text);
}

export function withScriptVariants(cues: SubtitleCue[]): SubtitleCue[] {
  return cues.map((cue) => ({
    ...cue,
    textHans: convertTextToHans(cue.text),
    textHant: convertTextToHant(cue.text),
  }));
}
