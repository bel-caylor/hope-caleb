import { ensureSheet, readRows, withSpreadsheetWriteLock } from "../util/sheets";
import { listPublicChallengeTables } from "./feed";

export const NAME_CATEGORIES = ["pastors", "cuba", "iowa", "high-school", "utsa", "engineers"];
const SHEET = "Challenge Names";
const HEADERS = ["Guest Key", "Guest Name", "Lists", "Revision", "Updated At"];
const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");

export function validateNameLists(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Please send your name lists.");
  const source = value as Record<string, unknown>;
  const result: Record<string, string[]> = {};
  for (const category of NAME_CATEGORIES) {
    const names = source[category] ?? [];
    if (!Array.isArray(names) || names.length > 150) throw new Error("Each category can contain up to 150 names.");
    const seen = new Set<string>();
    result[category] = [];
    for (const value of names) {
      if (typeof value !== "string" || value.length > 120 || /[\u0000-\u001f\u007f]/.test(value)) throw new Error("Please use a name of up to 120 characters.");
      const name = value.trim().replace(/\s+/g, " ");
      if (!name || seen.has(normalize(name))) continue;
      seen.add(normalize(name)); result[category].push(name);
    }
  }
  return result;
}

export function saveChallengeNames(input: Record<string, unknown>) {
  const guestName = String(input.guestName || "").trim().replace(/\s+/g, " ");
  const revision = String(input.revision || "");
  if (!guestName || guestName.length > 200 || /[\u0000-\u001f\u007f]/.test(guestName)) throw new Error("Please choose your guest name first.");
  if (!/^[\w-]{10,80}$/.test(revision)) throw new Error("Please try saving your lists again.");
  const encoded = String(input.lists || "");
  if (encoded.length > 45000) throw new Error("Your lists are too large. Please shorten them before saving.");
  const lists = validateNameLists(JSON.parse(encoded));
  return withSpreadsheetWriteLock(() => {
    const sheet = ensureSheet(SHEET, HEADERS);
    const key = "guest:" + normalize(guestName);
    const rows = readRows(SHEET);
    const index = rows.findIndex(row => row["Guest Key"] === key);
    const values: Record<string, string> = { "Guest Key": key, "Guest Name": guestName, Lists: JSON.stringify(lists), Revision: revision, "Updated At": new Date().toISOString() };
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
    // Force names to literal sheet text so guest input cannot become a formula.
    const cells = headers.map(header => header === "Guest Name" ? "'" + guestName : values[header] || "");
    if (index < 0) sheet.appendRow(cells);
    else sheet.getRange(index + 2, 1, 1, cells.length).setValues([cells]);
    return { ok: true, revision };
  });
}

export function getChallengeNamesState(guestName: string, includeTables = false) {
  const rows = readRows(SHEET);
  const participants = rows.flatMap(row => {
    try {
      const lists = validateNameLists(JSON.parse(String(row.Lists || "{}")));
      return [{ name: String(row["Guest Name"] || ""), key: String(row["Guest Key"] || ""), revision: String(row.Revision || ""), lists, total: Object.values(lists).reduce((n, names) => n + names.length, 0) }];
    } catch { return []; }
  });
  const leader = (category?: string) => {
    const count = (person: typeof participants[number]) => category ? person.lists[category].length : person.total;
    const total = Math.max(0, ...participants.map(count));
    return { total, names: total ? participants.filter(person => count(person) === total).map(person => person.name) : [] };
  };
  const own = participants.find(person => person.key === "guest:" + normalize(guestName));
  return { ok: true, own: own ? { lists: own.lists, revision: own.revision } : null, leader: leader(), categories: Object.fromEntries(NAME_CATEGORIES.map(category => [category, leader(category)])), ...(includeTables ? { tables: listPublicChallengeTables() } : {}) };
}
