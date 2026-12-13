export function readStoredJson(key: string) {
  let raw: string | null;

  try {
    raw = localStorage.getItem(key);
  } catch {
    return { kind: "blocked" } as const;
  }

  if (raw === null) {
    return { kind: "missing" } as const;
  }

  try {
    const value: unknown = JSON.parse(raw);
    return { kind: "value", value } as const;
  } catch {
    return { kind: "invalid" } as const;
  }
}

export function writeStoredJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
