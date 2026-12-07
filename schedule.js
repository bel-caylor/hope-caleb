(() => {
  const form = document.querySelector("[data-schedule-form]");
  if (!form) return;
  const lookup = document.querySelector("[data-schedule-lookup]");
  const status = document.querySelector("[data-schedule-status]");
  const choices = document.querySelector("[data-schedule-choices]");
  const personPanel = document.querySelector("[data-schedule-person]");
  const eventsPanel = document.querySelector("[data-schedule-events]");
  let requestId = 0;
  let currentNames;
  // Monday through Sunday of the wedding week, in Central Standard Time.
  const weekStart = Date.parse("2027-01-04T00:00:00-06:00");
  const weekEnd = Date.parse("2027-01-11T00:00:00-06:00");
  const dateOptions = { timeZone: "America/Chicago" };
  const time = (value) => new Date(value).toLocaleTimeString("en-US", { ...dateOptions, hour: "numeric", minute: "2-digit" });
  const dateKey = (value) => new Date(value).toLocaleDateString("en-CA", dateOptions);
  const dayLabel = (value) => new Date(value).toLocaleDateString("en-US", { ...dateOptions, weekday: "long", month: "long", day: "numeric" });

  function showPerson(person) {
    choices.hidden = true;
    lookup.hidden = true;
    personPanel.hidden = false;
    status.textContent = "";
    saveRsvpLookupNames(currentNames.firstName, currentNames.lastName);
    document.querySelector("[data-schedule-name]").textContent = `${String(person.name || currentNames.firstName).trim().split(/\s+/)[0]}'s schedule`;
    const events = (Array.isArray(person.events) ? person.events : [])
      .filter((event) => {
        const start = Date.parse(event.startsAt);
        return start >= weekStart && start < weekEnd;
      })
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    if (!events.length) {
      eventsPanel.innerHTML = '<article class="content-block"><h3>No events listed for wedding week</h3><p>Your invitation was found. No events are currently listed for you for January 4–10. Please check back.</p></article>';
      return;
    }
    let lastDay = "";
    eventsPanel.innerHTML = events.map((event) => {
      const day = dateKey(event.startsAt);
      const heading = day !== lastDay ? `<h3 class="personal-schedule-day">${escapeHtml(dayLabel(event.startsAt))}</h3>` : "";
      lastDay = day;
      const location = String(event.location || "").trim();
      const notes = String(event.notes || "").trim();
      const hasDetails = Boolean(location || notes || (Array.isArray(event.tasks) && event.tasks.length));
      if (!hasDetails) {
        return `${heading}<article class="content-block personal-schedule-event personal-schedule-event--plain">
          <div class="personal-schedule-event-summary">
            <span class="personal-schedule-event-time">${escapeHtml(time(event.startsAt))}</span>
            <span class="personal-schedule-event-title">${escapeHtml(event.title)}</span>
          </div>
        </article>`;
      }
      return `${heading}<details class="content-block personal-schedule-event" name="wedding-events">
        <summary class="personal-schedule-event-summary">
          <span class="personal-schedule-event-time">${escapeHtml(time(event.startsAt))}</span>
          <span class="personal-schedule-event-title">${escapeHtml(event.title)}</span>
        </summary>
        <div class="personal-schedule-event-details">
          ${location ? `<p>${escapeHtml(location)}</p>` : ""}
          ${notes ? `<p class="personal-schedule-notes">${escapeHtml(notes)}</p>` : ""}
          ${Array.isArray(event.tasks) && event.tasks.length ? `<section class="personal-schedule-todos" aria-label="Event to-dos"><h4>To-dos</h4><ul>${event.tasks.map((task) => `<li><strong>${escapeHtml(task.title)}</strong>${Array.isArray(task.assignees) && task.assignees.filter((name) => String(name || "").trim()).length ? ` — ${task.assignees.filter((name) => String(name || "").trim()).map(escapeHtml).join(", ")}` : ""}${task.status === "Done" ? '<span class="meta">Completed</span>' : ""}</li>`).join("")}</ul></section>` : ""}
        </div>
      </details>`;
    }).join("");
  }

  async function load(firstName, lastName) {
    const id = ++requestId;
    currentNames = { firstName, lastName };
    personPanel.hidden = true;
    choices.hidden = true;
    lookup.hidden = false;
    eventsPanel.replaceChildren();
    document.querySelector("[data-schedule-name]").textContent = "Find your schedule";
    status.className = "rsvp-status schedule-status--loading";
    status.textContent = "Finding your schedule…";
    const submit = form.querySelector("button");
    submit.disabled = true;
    try {
      const url = new URL("guest-schedule", HOME_RSVP.lookupUrl);
      url.searchParams.set("firstName", firstName);
      url.searchParams.set("lastName", lastName);
      const response = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" } });
      const payload = await response.json();
      if (id !== requestId) return;
      if (!response.ok || !Array.isArray(payload.people)) throw new Error(payload.error || "Your schedule could not be loaded. Please try again.");
      const people = payload.people;
      if (!people.length) {
        status.textContent = "We couldn't find that name. Enter your own name exactly as it appears on your invitation, or contact Hope, Caleb, or Belinda.";
      } else if (people.length === 1) {
        showPerson(people[0]);
      } else {
        status.textContent = "Choose your invitation to see your schedule.";
        choices.replaceChildren();
        people.forEach((person) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "rsvp-group-button";
          button.textContent = `${person.name} — ${person.group || "Invitation"}`;
          button.addEventListener("click", () => showPerson(person));
          choices.append(button);
        });
        choices.hidden = false;
      }
    } catch (error) {
      if (id === requestId) status.textContent = error.message || "Your schedule could not be loaded. Check your connection and try again.";
    } finally {
      if (id === requestId) {
        status.className = "rsvp-status";
        submit.disabled = false;
      }
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void load(form.elements.firstName.value.trim(), form.elements.lastName.value.trim());
  });
  document.querySelector("[data-schedule-refresh]").addEventListener("click", () => {
    if (currentNames) void load(currentNames.firstName, currentNames.lastName);
  });
  document.querySelector("[data-schedule-switch]").addEventListener("click", () => {
    ++requestId;
    status.className = "rsvp-status";
    clearRsvpGuestContext();
    clearTravelAccess();
    currentNames = null;
    lookup.hidden = false;
    personPanel.hidden = true;
    choices.hidden = true;
    eventsPanel.replaceChildren();
    status.textContent = "";
    document.querySelector("[data-schedule-name]").textContent = "Find your schedule";
    form.reset();
    form.elements.firstName.focus();
  });
  const saved = getSavedRsvpLookupNames();
  if (saved.firstName && saved.lastName) {
    form.elements.firstName.value = saved.firstName;
    form.elements.lastName.value = saved.lastName;
    void load(saved.firstName, saved.lastName);
  }
})();
