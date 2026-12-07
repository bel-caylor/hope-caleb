import { PLANNER_V2_EVENTS_SHEET } from "../constants";
import { getGuestScheduleTasksForEvents } from "./planner-v2";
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

export function getGuestSchedule(guest: { name: string; type: string }) {
  const events = readRows(PLANNER_V2_EVENTS_SHEET)
    .filter((row) => String(row.Title || "").trim() && isGuestInvited(row.Invitees, guest))
    .map((row) => ({
      id: String(row.Id || ""), title: String(row.Title || "").trim(),
      startsAt: eventDate(row.StartsAt), endsAt: eventDate(row.EndsAt),
      location: String(row.Location || "").trim(), notes: String(row.Notes || "").trim()
    }))
    .sort((a, b) => (a.startsAt || "9999").localeCompare(b.startsAt || "9999"));
  const tasks = getGuestScheduleTasksForEvents(events.map((event) => event.id));
  return events.map((event) => ({
    ...event,
    tasks: tasks.filter((task) => task.eventId === event.id).map(({ title, status, assignees }) => ({ title, status, assignees }))
  }));
}
