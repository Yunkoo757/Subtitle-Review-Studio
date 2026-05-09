import type { SubtitleCue } from "../project/projectTypes";
import { formatTimestamp } from "./timing";

export type SrtVariant = "source" | "hans" | "hant";

export function serializeSrt(cues: SubtitleCue[], variant: SrtVariant = "source"): string {
  const blocks = cues
    .map((cue, index) => {
      const text = textForVariant(cue, variant).trim();
      if (!text) {
        return "";
      }
      return [
        String(index + 1),
        `${formatTimestamp(cue.startMs)} --> ${formatTimestamp(cue.endMs)}`,
        text,
      ].join("\n");
    })
    .filter(Boolean);

  return blocks.length ? `${blocks.join("\n\n")}\n` : "";
}

function textForVariant(cue: SubtitleCue, variant: SrtVariant): string {
  if (variant === "hans") {
    return cue.textHans || cue.text;
  }
  if (variant === "hant") {
    return cue.textHant || cue.text;
  }
  return cue.text;
}
