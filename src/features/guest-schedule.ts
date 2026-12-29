import { bedGuestKey } from "../util/bed-guests";
import { BEDS_SHEET, GUESTS_SHEET, PLANNER_V2_EVENTS_SHEET } from "../constants";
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

/** Preserve selected groups instead of expanding their membership for display. */
export function scheduleInvitationLabels(value: unknown, commonEvent = false, guests: { name: string; type: string }[] = []) {
  const raw = String(value || "").trim();
  let groups: string[] = [];
  let individuals: string[] = [];
  const labels = (items: unknown) => Array.isArray(items)
    ? items.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean)
    : [];
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      groups = labels(parsed.groups);
      individuals = labels(parsed.individuals);
    }
  } catch (_) {
    individuals = raw.split(/[\n,;]+/).map((name) => name.trim()).filter(Boolean);
  }
  const unique = (items: string[]) => items.filter((item, index) => items.findIndex((other) => normalized(other) === normalized(item)) === index);
  return {
    invitedGroups: unique(groups.length || individuals.length || !commonEvent ? groups : ["All wedding guests"]),
    invitedNames: unique(individuals).map((name) => {
      const person = guests.find((guest) => normalized(guest.name) === normalized(name));
      const parts = (person?.name || name).trim().split(/\s+/);
      return parts[0] + (parts.length > 1 ? ` ${Array.from(parts[parts.length - 1])[0]}.` : "");
    })
  };
}

export function getGuestSchedule(guest: { name: string; type: string }, seeAll = false, invitationGuests: { name: string; type: string }[] = []) {
  const rows = readRows(PLANNER_V2_EVENTS_SHEET).filter((row) => String(row.Title || "").trim());
  const assignments = getScheduleEventAssignees(rows.map((row) => row.AssignedUserIds));
  const events = rows
    .map((row, index) => ({ row, assignees: assignments[index], isResponsible: assignments[index].some((name) => normalized(name) === normalized(guest.name)) }))
    .filter(({ row, isResponsible }) => seeAll || isResponsible || isCommonWeddingEvent(row) || isGuestInvited(row.Invitees, guest))
    .map(({ row, assignees, isResponsible }) => ({
      isResponsible,
      ...(seeAll ? { assignees } : {}),
      ...scheduleInvitationLabels(row.Invitees, isCommonWeddingEvent(row), invitationGuests),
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
  const keys = readRows(GUESTS_SHEET).map(bedGuestKey);
  const key = keys[Number(guest.rowNumber) - 2];
  if (!key || keys.filter((item) => item === key).length !== 1) return [];
  return readRows(BEDS_SHEET).flatMap((row) => ["Wednesday", "Thursday", "Friday"].flatMap((night) => {
    let ids: unknown;
    try { ids = JSON.parse(String(row[`${night}Guests`] || "[]")); } catch (_) { return []; }
    if (!Array.isArray(ids) || !ids.includes(key)) return [];
    const rawUrl = String(row.URL || "").trim();
    return [{ night, lodging: String(row.Lodging || ""), room: String(row.Room || ""),
      bed: String(row.BedLabel || ""), url: /^https?:\/\//i.test(rawUrl) ? rawUrl : "" }];
  }));
}
