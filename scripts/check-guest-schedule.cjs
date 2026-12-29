const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const esbuild = require("esbuild");

async function bundle(file, globals = {}) {
  const result = await esbuild.build({ entryPoints: [file], bundle: true, platform: "node", format: "cjs", write: false });
  const module = { exports: {} };
  vm.runInNewContext(result.outputFiles[0].text, { module, exports: module.exports, ...globals });
  return module.exports;
}

(async () => {
  const rows = [
    ["Id", "Title", "StartsAt", "EndsAt", "Location", "Notes", "Invitees", "AssignedUserIds"],
    ["late", "Rehearsal", "2027-01-08T00:00:00Z", "", "Venue", "Arrive early", '{"groups":["Wedding Party"],"individuals":["Jane Doe"]}', "private-user"],
    ["early", "Photos", "2027-01-07T21:00:00Z", "", "Garden", "", '{"individuals":["Jane Doe"]}', ""],
    ["private", "Private planning", "2027-01-06T00:00:00Z", "", "", "Secret", "", "John Doe"],
    ["other", "Other guest", "2027-01-06T00:00:00Z", "", "", "", '{"individuals":["John Doe"]}', ""],
    ["tbd", "Time pending", "invalid", "", "", "", '{"groups":["Wedding Party"]}', ""]
  ];
  rows[4][7] = "guest:guest-john";
  const taskRows = [
    ["Title", "EventId", "AssignedUserId", "Status", "SortOrder", "CompletionToken", "Notes"],
    ["Place flowers", "early", "guest:guest-jane;user-john;guest-type:Wedding Party", "Done", 1, "secret-token", "private note"],
    ["Private task", "private", "guest:guest-jane", "Not Started", 0, "private-token", ""],
    ["Unassigned task", "early", "", "Not Started", 2, "", ""]
  ];
  taskRows[0].push("Id");
  taskRows[1].push("task-flowers");
  taskRows[2].push("task-private");
  taskRows[3].push("task-chairs");
  const guestRows = [["Guest Id", "Name", "Type"], ["guest-jane", "Jane Doe", "Wedding Party"], ["guest-john", "John Doe", "Wedding Party"]];
  const userRows = [["Id", "GuestId"], ["user-john", "guest-john"]];
  const mockSheet = values => ({
    getLastRow: () => values.length, getLastColumn: () => values[0].length,
    getDataRange: () => ({ getValues: () => values.map(row => [...row]) }),
    getRange: () => ({ getDisplayValues: () => [[...values[0]]] })
  });
  const sheet = { getLastRow: () => rows.length, getDataRange: () => ({ getValues: () => rows.map(row => [...row]) }) };
  const api = await bundle("src/features/guest-schedule.ts", {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => "" }) },
    SpreadsheetApp: { getActive: () => ({ getSheetByName: name => {
      if (name === "Planner V2 Events") return sheet;
      if (name === "Planner V2 Tasks") return mockSheet(taskRows);
      if (name === "Planner V2 Assets") return mockSheet([
        ["Id", "TaskId", "Title", "AssetUrl"],
        ["photo-flowers", "task-flowers", "Flowers", "https://drive.google.com/file/d/flowers/view"],
        ["photo-private", "task-private", "Private photo", "https://drive.google.com/file/d/private/view"],
        ["photo-invalid", "task-flowers", "Invalid", "javascript:bad()"]
      ]);
      if (name === "Beds") return mockSheet([
        ["Lodging", "Room", "BedLabel", "ThursdayGuests", "FridayGuests", "URL", "Notes"],
        ["Cabin #3", "Bedroom", "Queen Bed", '["guest:guest-jane"]', '["guest:guest-john"]', "https://example.com/cabin", "Private note"],
        ["House", "Guest room", "Bunk Bed", "invalid", '["guest:guest-jane"]', "javascript:bad()", "Other guests"]
      ]);
      if (name === "Guests") return mockSheet(guestRows);
      if (name === "Planner Users") return mockSheet(userRows);
      return null;
    } }) }
  });
  const stays = api.getGuestLodging({ rowNumber: "2" });
  assert.equal(stays.length, 2);
  assert.equal(stays[0].night, "Thursday");
  assert.equal(stays[0].lodging, "Cabin #3");
  assert.equal(stays[1].url, "");
  assert.equal(api.getGuestLodging({ rowNumber: "99" }).length, 0);
  guestRows.splice(1, 2, guestRows[2], guestRows[1]);
  assert.equal(api.getGuestLodging({ rowNumber: "2" })[0].night, "Friday");
  assert.equal(api.getGuestLodging({ rowNumber: "3" })[0].night, "Thursday");
  guestRows.splice(1, 2, guestRows[2], guestRows[1]);
  assert(!JSON.stringify(stays).includes("Private note"));
  console.log("PASS: lodging night linkage, guest isolation, malformed links, unsafe URL and private fields excluded");
  const jane = { name: "Jane Doe", type: "Family Caylor, Wedding Party" };
  assert(api.isGuestInvited('{"groups":[" wedding party "]}', jane));
  assert(api.isGuestInvited('{"individuals":["JANE DOE"]}', jane));
  assert(api.isGuestInvited("John Doe; Jane Doe", jane));
  for (const invitations of ["", "null", "[]", '{"groups":"Wedding Party"}', '{"individuals":["John Doe"]}', '{"groups":["Family"]}']) {
    assert.equal(api.isGuestInvited(invitations, jane), false, invitations);
  }
  const events = api.getGuestSchedule(jane, false, [{ name: "Jane Doe", type: "Wedding Party" }, { name: "John Doe", type: "Wedding Party" }]);
  assert.deepEqual(Array.from(events[0].invitedNames), ["Jane D."]);
  assert.deepEqual(Array.from(events[1].invitedNames), ["Jane D."]);
  assert.deepEqual(Array.from(events[1].invitedGroups), ["Wedding Party"]);
  const sharedLabels = api.scheduleInvitationLabels("", true);
  assert.deepEqual(Array.from(sharedLabels.invitedGroups), ["All wedding guests"]);
  assert.equal(sharedLabels.invitedNames.length, 0);
  const groupOnly = api.scheduleInvitationLabels('{"groups":["Wedding Party"," wedding party "],"individuals":[]}');
  assert.deepEqual(Array.from(groupOnly.invitedGroups), ["Wedding Party"]);
  assert.equal(groupOnly.invitedNames.length, 0);
  assert.deepEqual(Array.from(api.scheduleInvitationLabels("Jane Doe; John Doe").invitedNames), ["Jane D.", "John D."]);
  rows.push(["assigned-only", "Assigned only", "2027-01-08T18:00:00Z", "", "", "", "", "guest:guest-jane"],
    ["group-only", "Team duty", "2027-01-08T19:00:00Z", "", "", "", "", "guest-type:Wedding Party"],
    ["legacy-only", "Legacy duty", "2027-01-08T20:00:00Z", "", "", "", "", "user-john"]);
  const responsible = api.getGuestSchedule(jane);
  assert(responsible.find(event => event.id === "assigned-only").isResponsible);
  assert(responsible.find(event => event.id === "group-only").isResponsible);
  assert(!responsible.some(event => event.id === "legacy-only"));
  assert(!responsible.find(event => event.id === "early").isResponsible);
  assert(api.getGuestSchedule({ name: "John Doe", type: "Wedding Party" }).find(event => event.id === "legacy-only").isResponsible);
  rows.splice(-3);
  const allEvents = api.getGuestSchedule(jane, true);
  assert(allEvents.some((event) => event.id === "other"));
  assert(events.every(event => Array.isArray(event.assignees)));
  assert.deepEqual(Array.from(allEvents.find((event) => event.id === "other").assignees), ["John Doe"]);
  assert(!JSON.stringify(allEvents).includes("guest:guest-john"));

  assert.deepEqual(Array.from(events, e => e.id), ["early", "late", "tbd"]);
  assert.equal(events[2].startsAt, "");
  assert(!Object.hasOwn(events[0], "invitees"));
  assert(!Object.hasOwn(events[0], "assignedUserIds"));
  assert.equal(events[0].tasks.length, 2);
  assert.equal(events[0].tasks[0].title, "Place flowers");
  assert.equal(events[0].tasks[0].photos.length, 1);
  assert.equal(events[0].tasks[0].photos[0].id, "photo-flowers");
  assert(!JSON.stringify(events).includes("photo-private"));
  assert(!JSON.stringify(events).includes("AssetUrl"));
  assert.deepEqual(Array.from(events[0].tasks[0].assignees), ["Jane Doe", "John Doe"]);
  assert.equal(events[0].tasks[0].status, "Done");
  assert.equal(events[0].tasks[1].assignees.length, 0);
  assert.equal(events[1].tasks.length, 0);
  const serialized = JSON.stringify(events);
  for (const hidden of ["secret-token", "private-token", "private note", "Private task", "CompletionToken"]) assert(!serialized.includes(hidden));
  console.log("PASS: event task linkage, guest/user/type assignees, duplicate names removed, unassigned tasks, private task fields excluded");
  console.log("PASS: individual/type matching, household isolation, deduplication, sorting, invalid dates, public field allowlist");

  const commonRows = [
    ["workspace_event_ef247a6a", "Ceremony", "2027-01-08T22:00:00Z"],
    ["workspace_event_mtd7rsy4_nsi7jb", "Cocktails", "2027-01-08T23:00:00Z"],
    ["workspace_event_mtd7sjrh_o6tbp0", "Dinner", "2027-01-09T00:05:00Z"]
  ];
  rows.push(...commonRows,
    ["rehearsal-dinner", "Rehearsal Dinner", "2027-01-08T00:00:00Z"],
    ["setup", "Set Up Dinner", "2027-01-07T19:00:00Z"],
    ["vows", "Private Vows", "2027-01-08T12:00:00Z"]);
  const uninvited = api.getGuestSchedule({ name: "Uninvited guest", type: "" });
  assert.deepEqual(Array.from(uninvited, e => e.id), commonRows.map(row => row[0]));
  const invited = api.getGuestSchedule(jane);
  assert.equal(invited.filter(e => e.id === commonRows[0][0]).length, 1);
  rows.splice(-6);
  console.log("PASS: verified shared records appear for every guest; private vows, rehearsal and setup remain invitation-specific");

  const worker = (await bundle("wedding-planner-proxy/src/index.ts", { URL, Response, Request, fetch: async (input) => {
    const url = new URL(input);
    assert.equal(url.searchParams.get("lookup"), "schedule");
    assert.equal(url.searchParams.get("firstName"), "Jane");
    return new Response(JSON.stringify({ people: [{ name: "Jane Doe", events: [] }] }));
  } })).default;
  const env = { APPS_SCRIPT_BASE: "https://script.google.com/macros/s/test", PLANNER_ORIGIN: "https://hope-caleb.site" };
  const request = (query) => new Request(`https://proxy.test/guest-schedule${query}`, { headers: { Origin: "https://hope-caleb.site" } });
  const response = await worker.fetch(request("?firstName=Jane&lastName=Doe"), env, {});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal((await response.json()).people[0].name, "Jane Doe");
  assert.equal((await worker.fetch(request(""), env, {})).status, 400);
  console.log("PASS: public Worker routing without Google sign-in, upstream parameters, no-store, missing-name validation");

  const elements = new Map();
  function element() { return { dataset: {}, setAttribute() {}, hidden: false, innerHTML: "", textContent: "", listeners: {}, children: [],
    addEventListener(type, fn) { this.listeners[type] = fn; },
    replaceChildren() { this.children = []; this.innerHTML = ""; }, append(child) { this.children.push(child); }, focus() {} }; }
  const selectors = ["form", "lookup", "status", "choices", "person", "events", "lodging", "name", "refresh", "switch"];
  selectors.forEach(key => elements.set(`[data-schedule-${key}]`, element()));
  const form = elements.get("[data-schedule-form]");
  form.elements = { firstName: { value: "Jane" }, lastName: { value: "Doe" } };
  form.elements.firstName.focus = () => {};
  form.reset = () => {};
  const submit = element();
  form.querySelector = () => submit;
  let saved, cleared = false;
  let payload = { people: [{ name: "Jane Doe", canViewTasks: true, lodging: [{ night: "Thursday", lodging: "Cabin <3>", bed: "Queen Bed", room: "Bedroom", url: "javascript:bad()" }], events: [{ title: "Photos <script>", startsAt: "2027-01-08T00:00:00Z", location: "Garden", notes: "Bring shoes", assignees: ["Jane Doe"], invitedGroups: ["Wedding Party", "Family <Caylor>"], invitedNames: ["Jane D.", "John D."], tasks: [{ title: "Place <flowers>", photos: [{ id: "photo-flowers", title: "Flowers" }], assignees: ["Jane Doe", "John Doe"], status: "Done" }, { title: "Check chairs", assignees: [] }] }] }] };
  payload.people[0].events.push(
    { title: "Before wedding week", startsAt: "2027-01-04T05:59:59Z" },
    { title: "Monday boundary", startsAt: "2027-01-04T06:00:00Z", location: "  ", notes: "  ", tasks: [] },
    { title: "Sunday boundary", startsAt: "2027-01-11T05:59:59Z" },
    { title: "After wedding week", startsAt: "2027-01-11T06:00:00Z" },
    { title: "Undated event", startsAt: "" }
  );
  const context = {
    document: { querySelector: s => elements.get(s), createElement: element }, URL,
    HOME_RSVP: { lookupUrl: "https://proxy.test/rsvp-lookup" },
    getSavedRsvpLookupNames: () => ({ firstName: "Jane", lastName: "Doe" }),
    readGuestNameFields: () => ({ firstName: "Jane", lastName: "Doe" }),
    useGuestNames: (firstName, lastName) => { saved = { firstName, lastName }; },
    clearRsvpGuestContext: () => { cleared = true; }, clearTravelAccess: () => {},
    escapeHtml: value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;"),
    fetch: async (url) => { assert.equal(url.pathname, "/guest-schedule"); return { ok: true, json: async () => payload }; }
  };
  vm.runInNewContext(fs.readFileSync("schedule.js", "utf8"), context);
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await settle();
  assert.equal(saved.firstName, "Jane");
  assert.equal(elements.get("[data-schedule-name]").textContent, "Jane's schedule");
  const lodgingHtml = elements.get("[data-schedule-lodging]").innerHTML;
  assert(lodgingHtml.includes("Cabin &lt;3&gt;"));
  assert(lodgingHtml.includes("Queen Bed"));
  assert(!lodgingHtml.includes("javascript:"));
  assert(elements.get("[data-schedule-lodging]").className.includes("--onsite"));
  assert(lodgingHtml.includes("Your dinner table"));
  payload.people[0].table = "Table <7>";
  await elements.get("[data-schedule-refresh]").listeners.click(); await settle();
  assert(elements.get("[data-schedule-lodging]").innerHTML.includes("Table &lt;7&gt;"));
  payload.people[0].lodging = [];
  await elements.get("[data-schedule-refresh]").listeners.click(); await settle();
  assert(!elements.get("[data-schedule-lodging]").className.includes("--onsite"));
  assert(!elements.get("[data-schedule-lodging]").innerHTML.includes("Your room"));
  assert(elements.get("[data-schedule-lodging]").innerHTML.includes("Table &lt;7&gt;"));
  const html = elements.get("[data-schedule-events]").innerHTML;
  assert(html.includes("Thursday, January 7"));
  assert(html.includes("6:00 PM"));
  assert(html.includes("Photos &lt;script&gt;"));
  assert(!html.includes("View map"));
  assert(!html.includes("google.com/maps"));
  assert(html.includes("<p>Garden</p>"));
  assert.equal((html.match(/6:00 PM/g) || []).length, 1);
  assert(!html.includes("Central Time"));
  assert(html.includes("Place &lt;flowers&gt;"));
  assert(!html.includes('data-schedule-tab="todos"'));
  assert(html.includes('id="schedule-tab-thursday" aria-controls="schedule-panel-thursday" aria-selected="true"'));
  assert(!html.includes(" — Jane Doe"));
  assert(html.includes("Wedding Party, Family &lt;Caylor&gt;, Jane D., John D."));
  assert(!html.includes("Wedding P."));
  assert(!html.includes("Assigned to:"));
  assert(html.indexOf("Who&#8217;s responsible") < html.indexOf("Who&#8217;s invited"));
  assert(html.indexOf("Who&#8217;s invited") < html.indexOf('<h4>Tasks</h4>'));
  assert(html.includes('<h4>Details</h4>'));
  assert(html.includes("Bring shoes"));
  assert(!html.includes("Location to be confirmed"));
  assert(html.includes("<li>Check chairs</li>"));
  assert(html.includes("<li>Place &lt;flowers&gt;</li>"));
  assert(!html.includes("<span>Done</span>"));
  assert(!html.includes("Not assigned yet"));
  assert(!html.includes("Completed"));
  assert(!html.includes("data-schedule-photos="));
  assert(!html.includes("View photos for Place &lt;flowers&gt;"));
  assert(!html.includes("Monday boundary"));
  assert(!html.includes("Sunday boundary"));
  assert(!html.includes("Before wedding week"));
  assert(!html.includes("After wedding week"));
  assert(!html.includes("Undated event"));
  assert(html.includes('<details class="content-block personal-schedule-event personal-schedule-event--invited"'));
  assert(html.includes('<summary class="personal-schedule-event-summary">'));
  assert.equal((html.match(/personal-schedule-event--plain/g) || []).length, 0);
  const plainEvents = [...html.matchAll(/<article class="content-block personal-schedule-event personal-schedule-event--plain">([\s\S]*?)<\/article>/g)];

  assert(plainEvents.every((match) => !match[1].includes("<summary") && !match[1].includes("personal-schedule-event-details")));

  assert(!html.includes(" open"));
  assert(!elements.get("[data-schedule-person]").hidden);
  assert(!html.includes("data-schedule-task="));
  assert(html.includes('data-schedule-tab="thursday"'));
  assert(!html.includes('data-schedule-tab="friday"'));
  assert(!html.includes('data-schedule-tab="todos"'));
  payload.people[0].canViewTasks = false;
  await elements.get("[data-schedule-refresh]").listeners.click(); await settle();
  const guestHtml = elements.get("[data-schedule-events]").innerHTML;
  assert(!guestHtml.includes('data-schedule-tab="todos"'));
  assert(guestHtml.includes("Place &lt;flowers&gt;"));
  payload.people[0].events[0].isResponsible = true;
  await elements.get("[data-schedule-refresh]").listeners.click(); await settle();
  const responsibilityHtml = elements.get("[data-schedule-events]").innerHTML;
  assert(responsibilityHtml.includes("personal-schedule-event--responsible"));
  assert(!responsibilityHtml.includes("Your responsibility"));
  assert(!responsibilityHtml.includes("personal-schedule-event--invited"));
  payload.people[0].canCompleteTasks = true;
  payload.people[0].events[0].tasks[0].id = "task-flowers";
  await elements.get("[data-schedule-refresh]").listeners.click(); await settle();
  assert(!elements.get("[data-schedule-events]").innerHTML.includes('data-schedule-task="task-flowers"'));
  let feedback;
  const row = { querySelector: () => null, append: value => { feedback = value; } };
  const checkbox = { checked: true, dataset: { scheduleTask: "task-flowers" }, closest: () => row };
  const lookupFetch = context.fetch;
  context.fetch = async (url, options) => {
    assert.equal(url.pathname, "/schedule-task");
    assert.equal(JSON.parse(options.body).completed, "true");
    return { ok: true, json: async () => ({ ok: true }) };
  };
  await elements.get("[data-schedule-events]").listeners.change({ target: { closest: () => checkbox } });
  assert.equal(feedback.textContent, " Completed");
  assert.equal(checkbox.disabled, false);
  checkbox.checked = false;
  context.fetch = async () => { throw new Error("Offline"); };
  await elements.get("[data-schedule-events]").listeners.change({ target: { closest: () => checkbox } });
  assert.equal(checkbox.checked, true);
  assert(feedback.textContent.includes("Offline"));
  context.fetch = lookupFetch;
  console.log("PASS: coordinator-only controls, completion save, failed save rollback");
  payload = { people: [] };
  await elements.get("[data-schedule-refresh]").listeners.click(); await settle();
  assert(elements.get("[data-schedule-status]").textContent.includes("couldn't find"));
  payload = { people: [{ name: "Jane", group: "A", events: [] }, { name: "Jane", group: "B", events: [] }] };
  form.listeners.submit({ preventDefault() {} }); await settle();
  assert.equal(elements.get("[data-schedule-choices]").children.length, 2);
  elements.get("[data-schedule-choices]").children[0].listeners.click();
  assert(elements.get("[data-schedule-events]").innerHTML.includes("No events listed for wedding week"));
  elements.get("[data-schedule-switch]").listeners.click();
  assert(cleared);
  assert(elements.get("[data-schedule-person]").hidden);
  assert.equal(elements.get("[data-schedule-events]").innerHTML, "");
  context.document.URL = "https://example.com/schedule.html?view=all";
  payload = { people: [{ name: "Jane", events: [{ id: "invited" }, { id: "responsible" }], allEvents: [
    { id: "extra", title: "Everyone event", startsAt: "2027-01-08T00:00:00Z", assignees: ["John <Doe>"], tasks: [] },
    { id: "invited", title: "Unassigned event", startsAt: "2027-01-08T01:00:00Z", assignees: [], tasks: [] },
    { id: "responsible", title: "Assigned event", startsAt: "2027-01-08T02:00:00Z", isResponsible: true, tasks: [] }
  ] }] };
  vm.runInNewContext(fs.readFileSync("schedule.js", "utf8"), context);
  await settle();
  const allHtml = elements.get("[data-schedule-events]").innerHTML;
  assert(allHtml.includes("Everyone event"));
  const cards = [...allHtml.matchAll(/<details class="([^"]+)"[^>]*>([\s\S]*?)<\/details>/g)];
  assert(cards.find(card => card[2].includes("Everyone event"))[1].includes("personal-schedule-event--extra"));
  assert(cards.find(card => card[2].includes("Unassigned event"))[1].includes("personal-schedule-event--invited"));
  assert(cards.find(card => card[2].includes("Assigned event"))[1].includes("personal-schedule-event--responsible"));
  assert(allHtml.includes("John &lt;."));
  assert(!allHtml.includes("Not assigned yet"));
  assert(!allHtml.includes("Invitation list not available yet"));
  assert(!allHtml.includes('aria-label="Event invitees"'));
  assert.equal((allHtml.match(/aria-label="Event responsibilities"/g) || []).length, 1);
  assert.equal(elements.get("[data-schedule-name]").textContent, "Everyone’s schedule");
  assert(!allHtml.includes("personal-schedule-event--plain"));
  assert(elements.get("[data-schedule-lodging]").hidden);
  console.log("PASS: see-all view, event assignment names, unassigned events, escaped names, personal lodging hidden");
  console.log("PASS: wedding week boundaries, collapsed event details, returning guest, Central Time date boundary, escaped content, maps, missing name, duplicate names, empty schedule, switch person");
})().catch(error => { console.error(error); process.exitCode = 1; });
