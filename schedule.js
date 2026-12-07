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
  const dateOptions = { timeZone: "America/Chicago" };
  const time = (value) => new Date(value).toLocaleTimeString("en-US", { ...dateOptions, hour: "numeric", minute: "2-digit" });
  const dateKey = (value) => new Date(value).toLocaleDateString("en-CA", dateOptions);
  const dayLabel = (value) => new Date(value).toLocaleDateString("en-US", { ...dateOptions, weekday: "long", month: "long", day: "numeric" });
  const validDate = (value) => Boolean(value && Number.isFinite(new Date(value).getTime()));

  function showPerson(person) {
    choices.hidden = true;
    lookup.hidden = true;
    personPanel.hidden = false;
    status.textContent = "";
    saveRsvpLookupNames(currentNames.firstName, currentNames.lastName);
    document.querySelector("[data-schedule-name]").textContent = `${person.name}'s schedule`;
    const events = (Array.isArray(person.events) ? person.events : []).slice().sort((a, b) =>
      (validDate(a.startsAt) ? a.startsAt : "9999").localeCompare(validDate(b.startsAt) ? b.startsAt : "9999"));
    if (!events.length) {
      eventsPanel.innerHTML = '<article class="content-block"><h3>No events listed yet</h3><p>Your invitation was found. Detailed events have not been added for you yet. Please check back.</p></article>';
      return;
    }
    let lastDay = "";
    eventsPanel.innerHTML = events.map((event) => {
      const scheduled = validDate(event.startsAt);
      const day = scheduled ? dateKey(event.startsAt) : "unscheduled";
      const heading = day !== lastDay ? `<h3 class="personal-schedule-day">${scheduled ? escapeHtml(dayLabel(event.startsAt)) : "Time to be confirmed"}</h3>` : "";
      lastDay = day;
      const end = validDate(event.endsAt) ? ` – ${dateKey(event.endsAt) !== day ? escapeHtml(dayLabel(event.endsAt)) + ", " : ""}${escapeHtml(time(event.endsAt))}` : "";
      const location = String(event.location || "");
      return `${heading}<article class="content-block personal-schedule-event">
        <p class="eyebrow">${scheduled ? escapeHtml(time(event.startsAt)) + end : "Time to be confirmed"}</p>
        <h4>${escapeHtml(event.title)}</h4>
        ${location ? `<p>${escapeHtml(location)}</p><a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(location)}">View map</a>` : ""}
        ${event.notes ? `<p class="personal-schedule-notes">${escapeHtml(event.notes)}</p>` : ""}
      </article>`;
    }).join("");
  }

  async function load(firstName, lastName) {
    const id = ++requestId;
    currentNames = { firstName, lastName };
    personPanel.hidden = true;
    choices.hidden = true;
    lookup.hidden = false;
    eventsPanel.replaceChildren();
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
      if (id === requestId) submit.disabled = false;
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
    clearRsvpGuestContext();
    clearTravelAccess();
    currentNames = null;
    lookup.hidden = false;
    personPanel.hidden = true;
    choices.hidden = true;
    eventsPanel.replaceChildren();
    status.textContent = "";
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
