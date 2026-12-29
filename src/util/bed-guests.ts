/** Stable bed references never use a guest's movable spreadsheet row. */
export function bedGuestKey(row: Record<string, unknown>): string {
  const value = (patterns: RegExp[]) => {
    for (const pattern of patterns) {
      const match = Object.entries(row).find(([header, value]) => pattern.test(header) && String(value || "").trim());
      if (match) return String(match[1]).trim();
    }
    return "";
  };
  const id = value([/^guest\s*id$/i]);
  const name = value([/^wedding\s*guest$/i, /^guest$/i, /^name$/i, /guest\s*name/i, /full\s*name/i]);
  // Older sheets without IDs use exact names; duplicates are rejected by callers.
  return id ? `guest:${id}` : name ? `name:${name}` : "";
}
