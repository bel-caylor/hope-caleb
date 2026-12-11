import { COMMENT_SHEET } from "../constants";
import { listPublicChallengeTables } from "./feed";
import { ensureSheet, getSheetByName, readRows, withSpreadsheetWriteLock } from "../util/sheets";

const OWNERS = "Challenge Photo Owners";
const HEADERS = ["Photo Id", "Delete Token Hash", "Drive File Id", "Deleted At"];
const PREFIX = "Wedding Challenges / New-Friend Photo / ";
const VOTES = "Challenge Photo Votes";
const VOTE_HEADERS = ["Guest Key", "Photo Ids", "Revision"];
const PHOTOBOMBS = "Challenge Photobombs";
const TAGS = "Challenge Photo Tags";
const TAG_HEADERS = ["Photo Id", "Guest Names"];
export function getChallengePhotoTags() {
  const available = availablePhotoIds();
  const tags: Record<string, string[]> = {};
  for (const row of readRows(TAGS)) {
    const id = String(row["Photo Id"] || "");
    if (!available.has(id)) continue;
    try {
      const names = JSON.parse(String(row["Guest Names"] || "[]"));
      if (Array.isArray(names)) tags[id] = names.filter((name): name is string => typeof name === "string");
    } catch { /* Ignore malformed saved tags. */ }
  }
  return tags;
}
export function addChallengePhotoTags(input: Record<string, unknown>) {
  const id = photoId(input.photoId);
  const encoded = String(input.names || "[]");
  if (encoded.length > 20000) throw new Error("Choose fewer guests.");
  const names: unknown = JSON.parse(encoded);
  if (!Array.isArray(names) || !names.length || names.length > 150 || names.some(name => typeof name !== "string")) throw new Error("Choose guests from the guest list.");
  const directory = new Map(listPublicChallengeTables().flatMap(table => table.guests).map(name => [guestKey(name), name]));
  const selected = names.map(name => {
    const canonical = directory.get(guestKey(name));
    if (!canonical) throw new Error("Choose guests from the guest list.");
    return canonical;
  });
  return withSpreadsheetWriteLock(() => {
    if (!availablePhotoIds().has(id)) throw new Error("This content is no longer available.");
    const merged = [...new Map([...(getChallengePhotoTags()[id] || []), ...selected].map(name => [guestKey(name), name])).values()];
    const sheet = ensureSheet(TAGS, TAG_HEADERS);
    const index = readRows(TAGS).findIndex(row => row["Photo Id"] === id);
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
    const values: Record<string, string> = { "Photo Id": id, "Guest Names": JSON.stringify(merged) };
    const cells = headers.map(header => values[header] || "");
    if (index < 0) sheet.appendRow(cells);
    else sheet.getRange(index + 2, 1, 1, cells.length).setValues([cells]);
    return { ok: true, photoId: id, names: merged };
  });
}
const PHOTOBOMB_HEADERS = ["Photo Id", "Nominated By", "Submitted At"];
export function getChallengePhotobombs() {
  const available = availablePhotoIds();
  return [...new Set(readRows(PHOTOBOMBS).map(row => String(row["Photo Id"] || "")).filter(id => available.has(id)))];
}
export function nominateChallengePhotobomb(input: Record<string, unknown>) {
  const id = photoId(input.photoId);
  return withSpreadsheetWriteLock(() => {
    if (!availablePhotoIds().has(id)) throw new Error("This photo or video is no longer available. Refresh the gallery.");
    if (!getChallengePhotobombs().includes(id)) {
      const sheet = ensureSheet(PHOTOBOMBS, PHOTOBOMB_HEADERS);
      const values: Record<string, string> = { "Photo Id": id, "Nominated By": "'" + String(input.guestName || ""), "Submitted At": new Date().toISOString() };
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
      sheet.appendRow(headers.map(header => values[header] || ""));
    }
    return { ok: true, photoId: id };
  });
}
const supportedMedia = (value: unknown) => /^(image\/(jpeg|png|webp|heic|heif)|video\/(mp4|webm))$/.test(String(value || ""));
const guestKey = (value: unknown) => String(value || "").normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
function availablePhotoIds() {
  return new Set(readRows(COMMENT_SHEET).flatMap(row => {
    if (!String(row.Comment || "").startsWith(PREFIX) || !supportedMedia(row["Media Type"])) return [];
    try { return [photoId(JSON.parse(String(row.Comment).slice(PREFIX.length)).id)]; } catch { return []; }
  }));
}
function ballot(row: Record<string, unknown>, available: Set<string>): string[] {
  try {
    const ids = JSON.parse(String(row["Photo Ids"] || "[]"));
    return Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === "string" && available.has(id)))].slice(0, 3) : [];
  } catch { return []; }
}
export function getChallengePhotoVotes(name: unknown) {
  const available = availablePhotoIds();
  const rows = readRows(VOTES);
  const counts: Record<string, number> = {};
  rows.forEach(row => ballot(row, available).forEach(id => { counts[id] = (counts[id] || 0) + 1; }));
  const own = rows.find(row => row["Guest Key"] === guestKey(name));
  return { limit: 3, counts, selected: own ? ballot(own, available) : [], revision: String(own?.Revision || "") };
}
export function saveChallengePhotoVotes(input: Record<string, unknown>) {
  const key = guestKey(input.guestName);
  if (!key || key.length > 200 || /[\u0000-\u001f\u007f]/.test(key)) throw new Error("Save your guest name before voting.");
  const revision = String(input.revision || "");
  if (!/^[\w-]{10,100}$/.test(revision)) throw new Error("Please try voting again.");
  const encoded = String(input.photoIds || "[]");
  if (encoded.length > 400) throw new Error("Choose up to three photos.");
  const ids: unknown = JSON.parse(encoded);
  if (!Array.isArray(ids) || ids.length > 3 || new Set(ids).size !== ids.length) throw new Error("Choose up to three different photos.");
  ids.forEach(photoId);
  return withSpreadsheetWriteLock(() => {
    const available = availablePhotoIds();
    if (ids.some(id => !available.has(id))) throw new Error("A photo is no longer available. Refresh photos.");
    const sheet = ensureSheet(VOTES, VOTE_HEADERS);
    const rows = readRows(VOTES);
    const index = rows.findIndex(row => row["Guest Key"] === key);
    if (String(rows[index]?.Revision || "") !== String(input.previousRevision || "")) throw new Error("Your votes changed. Refresh photos before voting again.");
    const values: Record<string, string> = { "Guest Key": key, "Photo Ids": JSON.stringify(ids), Revision: revision };
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
    const cells = headers.map(header => header === "Guest Key" ? "'" + key : values[header] || "");
    if (index < 0) sheet.appendRow(cells);
    else sheet.getRange(index + 2, 1, 1, cells.length).setValues([cells]);
    return { ok: true, revision };
  });
}
function photoId(value: unknown) {
  const id = String(value || "");
  if (!/^[\w-]{10,100}$/.test(id)) throw new Error("Choose a valid shared photo.");
  return id;
}
function tokenHash(value: unknown) {
  const token = String(value || "");
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("This browser does not have permission to delete that photo.");
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token, Utilities.Charset.UTF_8)
    .map(byte => ((byte + 256) % 256).toString(16).padStart(2, "0")).join("");
}
export function prepareChallengePhotoOwner(data: Record<string, string | undefined>) {
  if (String(data.comment || "").startsWith(PREFIX) && (data.mediaData || data.deleteToken)) {
    if (!supportedMedia(data.mediaType)) throw new Error("Choose a supported photo or recorded video.");
    const maximum = (String(data.mediaType).startsWith("video/") ? 15 : 10) * 1024 * 1024;
    const encoded = data.mediaData || "";
    // Reject oversized payloads before allocating decoded media or writing a row.
    if (encoded.length > 4 * Math.ceil(maximum / 3)) throw new Error("Content exceeds the upload size limit.");
    if (encoded && (encoded.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(encoded) || encoded.slice(0, -2).includes("=") || encoded.length / 4 * 3 - (encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0) > maximum)) throw new Error("Choose valid content within the upload size limit.");
  }
  if (!data.deleteToken) return null; // Earlier upload clients remain compatible.
  if (!String(data.comment || "").startsWith(PREFIX) || !supportedMedia(data.mediaType)) throw new Error("Choose valid challenge content.");
  const metadata = JSON.parse(String(data.comment).slice(PREFIX.length));
  const id = photoId(metadata.id);
  if (readRows(OWNERS).some(row => row["Photo Id"] === id)) throw new Error("This photo upload already exists. Refresh the gallery before trying again.");
  return { id, hash: tokenHash(data.deleteToken) };
}
export function recordChallengePhotoOwner(owner: { id: string; hash: string }, mediaUrl: string) {
  const id = mediaUrl.match(/\/d\/([\w-]+)/)?.[1] || mediaUrl.match(/[?&]id=([\w-]+)/)?.[1];
  if (!id) throw new Error("The photo was not saved successfully.");
  const sheet = ensureSheet(OWNERS, HEADERS);
  const values: Record<string, string> = { "Photo Id": owner.id, "Delete Token Hash": owner.hash, "Drive File Id": id, "Deleted At": "" };
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  sheet.appendRow(headers.map(header => values[header] || ""));
}
export function challengePhotoDeletionStatus(value: unknown) {
  const id = photoId(value);
  const row = readRows(OWNERS).find(row => row["Photo Id"] === id);
  return { ok: true, photoId: id, deleted: Boolean(row?.["Deleted At"]) };
}
export function deleteChallengePhoto(input: Record<string, unknown>) {
  const id = photoId(input.photoId);
  const hash = tokenHash(input.deleteToken);
  return withSpreadsheetWriteLock(() => {
    const rows = readRows(OWNERS);
    const index = rows.findIndex(row => row["Photo Id"] === id);
    const owner = rows[index];
    if (!owner || owner["Delete Token Hash"] !== hash) throw new Error("This browser does not have permission to delete that photo.");
    if (owner["Deleted At"]) return { ok: true, photoId: id, deleted: true };
    const fileId = String(owner["Drive File Id"] || "");
    if (!/^[\w-]+$/.test(fileId)) throw new Error("The shared photo could not be found.");
    const comments = readRows(COMMENT_SHEET);
    const matching = comments.flatMap((row, position) => {
      const comment = String(row.Comment || "");
      if (!comment.startsWith(PREFIX)) return [];
      try { return JSON.parse(comment.slice(PREFIX.length)).id === id ? [position + 2] : []; }
      catch { return []; }
    });
    // Move the uploaded copy to Drive trash; the guest's phone original is untouched.
    DriveApp.getFileById(fileId).setTrashed(true);
    const sheet = getSheetByName(COMMENT_SHEET);
    matching.sort((a, b) => b - a).forEach(row => sheet?.deleteRow(row));
    const ownersSheet = ensureSheet(OWNERS, HEADERS);
    const headers = ownersSheet.getRange(1, 1, 1, ownersSheet.getLastColumn()).getValues()[0].map(String);
    ownersSheet.getRange(index + 2, headers.indexOf("Deleted At") + 1).setValue(new Date().toISOString());
    return { ok: true, photoId: id, deleted: true };
  });
}
