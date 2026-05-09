const RESERVED_WINDOWS_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function safeFileName(value: string, fallback = "untitled", maxLength = 120): string {
  const normalized = value
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/[\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "");

  const safe = normalized || fallback;
  const withoutReserved = RESERVED_WINDOWS_NAMES.test(safe) ? `${safe}_` : safe;
  return withoutReserved.slice(0, maxLength).replace(/[. ]+$/g, "") || fallback;
}

export function uniqueFileName(baseName: string, used: Set<string>): string {
  if (!used.has(baseName)) {
    used.add(baseName);
    return baseName;
  }

  const dotIndex = baseName.lastIndexOf(".");
  const stem = dotIndex > 0 ? baseName.slice(0, dotIndex) : baseName;
  const extension = dotIndex > 0 ? baseName.slice(dotIndex) : "";
  let counter = 2;
  let candidate = `${stem} (${counter})${extension}`;
  while (used.has(candidate)) {
    counter += 1;
    candidate = `${stem} (${counter})${extension}`;
  }
  used.add(candidate);
  return candidate;
}
