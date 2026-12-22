import { BEDS_SHEET, PLANNER_V2_EVENTS_SHEET } from "../constants";
import { getGuestScheduleTasksForEvents, getScheduleEventAssignees } from "./planner-v2";
import { readRows } from "../util/sheets";

const normalized = (value: unknown) => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");

/** Match calendar invitations for this person, never another household member. */
export function isGuestInvited(invitees: unknown, guest: { name: string; type: string }) {
  const raw = String(invitees || "").trim();
  let groups: string[] = [];
  let individuals: string[] = [];
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
    groups = Array.isArray(parsed.groups) ? parsed.groups.map(normalized) : [];
    individuals = Array.isArray(parsed.individuals) ? parsed.individuals.map(normalized) : [];
  } catch (_) {
    individuals = raw.split(/[\n,;]+/).map(normalized);
  }
  const name = normalized(guest.name);
  return Boolean(name && individuals.includes(name)) || guest.type.split(",").some((type) =>
    Boolean(normalized(type)) && groups.includes(normalized(type))
  );
}

function eventDate(value: unknown) {
  if (!value) return "";
  const date = new Date(value instanceof Date ? value.getTime() : String(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : "";
}

/** Confirmed shared wedding-day records; never match rehearsal/setup by substring. */
export function isCommonWeddingEvent(row: Record<string, unknown>) {
  return [
    "workspace_event_ef247a6a", // Ceremony
    "workspace_event_mtd7rsy4_nsi7jb", // Cocktails
    "workspace_event_mtd7sjrh_o6tbp0" // Dinner (no separate Reception record exists)
  ].includes(String(row.Id || ""));
}

export function getGuestSchedule(guest: { name: string; type: string }, seeAll = false, invitationGuests: { name: string; type: string }[] = []) {
  const rows = readRows(PLANNER_V2_EVENTS_SHEET)
    .filter((row) => String(row.Title || "").trim() && (seeAll || isCommonWeddingEvent(row) || isGuestInvited(row.Invitees, guest)));
  const assignments = seeAll ? getScheduleEventAssignees(rows.map((row) => row.AssignedUserIds)) : [];
  const events = rows
    .map((row, index) => ({
      ...(seeAll ? { assignees: assignments[index] } : {}),
      invitedNames: [...new Set(invitationGuests.filter((person) => isCommonWeddingEvent(row) || isGuestInvited(row.Invitees, person)).map((person) => {
        const parts = person.name.trim().split(/\s+/);
        return parts[0] + (parts.length > 1 ? ` ${Array.from(parts[parts.length - 1])[0]}.` : "");
      }).filter(Boolean))],
      id: String(row.Id || ""), title: String(row.Title || "").trim(),
      startsAt: eventDate(row.StartsAt), endsAt: eventDate(row.EndsAt),
      location: String(row.Location || "").trim(), notes: String(row.Notes || "").trim()
    }))
    .sort((a, b) => (a.startsAt || "9999").localeCompare(b.startsAt || "9999"));
  const tasks = getGuestScheduleTasksForEvents(events.map((event) => event.id));
  return events.map((event) => ({
    ...event,
    tasks: tasks.filter((task) => task.eventId === event.id).map(({ id, title, status, assignees, photos }) => ({ id, title, status, assignees, photos }))
  }));
}

/** Only explicit guest links are public; free-text notes and other occupants stay private. */
export function getGuestLodging(guest: { rowNumber: string }) {
  return readRows(BEDS_SHEET).flatMap((row) => ["Wednesday", "Thursday", "Friday"].flatMap((night) => {
    let ids: unknown;
    try { ids = JSON.parse(String(row[`${night}Guests`] || "[]")); } catch (_) { return []; }
    if (!Array.isArray(ids) || !ids.includes(guest.rowNumber)) return [];
    const rawUrl = String(row.URL || "").trim();
    return [{ night, lodging: String(row.Lodging || ""), room: String(row.Room || ""),
      bed: String(row.BedLabel || ""), url: /^https?:\/\//i.test(rawUrl) ? rawUrl : "" }];
  }));
}
