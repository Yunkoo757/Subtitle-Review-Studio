const TIMESTAMP_RE = /^(?<h>\d{2,}):(?<m>\d{2}):(?<s>\d{2}),(?<ms>\d{3})$/;

export function parseTimestamp(value: string): number {
  const match = TIMESTAMP_RE.exec(value.trim());
  if (!match?.groups) {
    throw new Error(`Invalid SRT timestamp: ${value}`);
  }
  const hours = Number(match.groups.h);
  const minutes = Number(match.groups.m);
  const seconds = Number(match.groups.s);
  const millis = Number(match.groups.ms);
  if (minutes > 59 || seconds > 59) {
    throw new Error(`Invalid SRT timestamp range: ${value}`);
  }
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + millis;
}

export function formatTimestamp(ms: number): string {
  const totalMs = Math.max(0, Math.round(ms));
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const seconds = Math.floor((totalMs % 60_000) / 1000);
  const millis = totalMs % 1000;
  return [
    hours.toString().padStart(2, "0"),
    minutes.toString().padStart(2, "0"),
    seconds.toString().padStart(2, "0"),
  ].join(":") + `,${millis.toString().padStart(3, "0")}`;
}
