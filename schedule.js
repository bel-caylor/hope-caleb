(() => {
  const form = document.querySelector("[data-schedule-form]");
  if (!form) return;
  const lookup = document.querySelector("[data-schedule-lookup]");
  const status = document.querySelector("[data-schedule-status]");
  const choices = document.querySelector("[data-schedule-choices]");
  const personPanel = document.querySelector("[data-schedule-person]");
  const eventsPanel = document.querySelector("[data-schedule-events]");
  const seeAll = new URL(document.URL || "https://schedule.invalid/").searchParams.get("view") === "all";
  let requestId = 0;
  let currentNames;
  // Monday through Sunday of the wedding week, in Central Standard Time.
  const weekStart = Date.parse("2027-01-04T00:00:00-06:00");
  const weekEnd = Date.parse("2027-01-11T00:00:00-06:00");
  const dateOptions = { timeZone: "America/Chicago" };
  const time = (value) => new Date(value).toLocaleTimeString("en-US", { ...dateOptions, hour: "numeric", minute: "2-digit" });
  const dateKey = (value) => new Date(value).toLocaleDateString("en-CA", dateOptions);
  const dayLabel = (value) => new Date(value).toLocaleDateString("en-US", { ...dateOptions, weekday: "long", month: "long", day: "numeric" });

  function displayName(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    return (parts[0] || "") + (parts.length > 1 ? ` ${Array.from(parts[parts.length - 1])[0]}.` : "");
  }

  function showPerson(person) {
    choices.hidden = true;
    lookup.hidden = true;
    personPanel.hidden = false;
    status.textContent = "";
    useGuestNames(currentNames.firstName, currentNames.lastName);
    document.querySelector("[data-schedule-name]").textContent = seeAll ? "Everyone’s schedule" : `${String(person.name || currentNames.firstName).trim().split(/\s+/)[0]}'s schedule`;
    const lodgingPanel = document.querySelector("[data-schedule-lodging]");
    const lodging = Array.isArray(person.lodging) ? person.lodging : [];
    const table = String(person.table || "").trim();
    lodgingPanel.hidden = seeAll;
    lodgingPanel.className = `personal-schedule-assignments${lodging.length ? " personal-schedule-assignments--onsite" : ""}`;
    lodgingPanel.innerHTML = (lodging.length ? `<article class="content-block"><h3>Your room</h3>${lodging.map((stay) => {
      const url = /^https?:\/\//i.test(String(stay.url || "")) ? stay.url : "";
      return `<p><strong>${escapeHtml(stay.night)}</strong>: ${escapeHtml(stay.lodging)} · ${escapeHtml(stay.bed)}${stay.room ? ` (${escapeHtml(stay.room)})` : ""}${url ? ` <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">View lodging</a>` : ""}</p>`;
    }).join("")}</article>` : "") + `<article class="content-block"><h3>Your dinner table</h3><p>${table ? escapeHtml(table) : "Not assigned yet"}</p></article>`;
    const scheduleEvents = seeAll ? person.allEvents : person.events;
    const events = (Array.isArray(scheduleEvents) ? scheduleEvents : [])
      .filter((event) => {
        const start = Date.parse(event.startsAt);
        return start >= weekStart && start < weekEnd;
      })
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    if (!events.length) {
      eventsPanel.innerHTML = '<article class="content-block"><h3>No events listed for wedding week</h3><p>No events are currently listed in this view for January 4–10. Please check back.</p></article>';
      return;
    }
    const canViewTodos = person.canViewTasks === true || person.canCompleteTasks === true;
    let lastDay = "";
    const renderTasks = (event, heading = "To-dos") => Array.isArray(event.tasks) && event.tasks.length ? `<section class="personal-schedule-todos" aria-label="Event to-dos"><h4>${escapeHtml(heading)}</h4><ul>${event.tasks.map((task) => `<li>${person.canCompleteTasks && task.id ? `<input type="checkbox" data-schedule-task="${escapeHtml(task.id)}" aria-label="Mark ${escapeHtml(task.title)} complete" ${task.status === "Done" ? "checked" : ""}> ` : ""}<strong>${escapeHtml(task.title)}</strong>${Array.isArray(task.assignees) && task.assignees.filter((name) => String(name || "").trim()).length ? ` — ${task.assignees.filter((name) => String(name || "").trim()).map(displayName).map(escapeHtml).join(", ")}` : ""}${!seeAll && Array.isArray(task.photos) && task.photos.length ? ` <button type="button" class="schedule-photo-button" data-schedule-photos="${escapeHtml(JSON.stringify(task.photos))}" aria-label="View photos for ${escapeHtml(task.title)}" title="View photos"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 6h4l2-3h6l2 3h4v15H3z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="13" r="4" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>` : ""}${task.status === "Done" ? '<span class="meta" data-task-completed>Completed</span>' : ""}${task.eventContext ? `<p class="meta">${escapeHtml(task.eventContext)}</p>` : ""}</li>`).join("")}</ul></section>` : "";
    const normalizeName = name => String(name || "").trim().replace(/\s+/g, " ").toLowerCase();
    const personName = normalizeName(person.name || `${currentNames.firstName} ${currentNames.lastName}`);
    const renderTodos = items => {
      const tasks = items.flatMap(event => event.tasks.map(task => ({ ...task,
        eventContext: `${event.title} / ${dayLabel(event.startsAt)} / ${time(event.startsAt)}`
      })));
      const isAssigned = task => Array.isArray(task.assignees) && task.assignees.some(name => normalizeName(name) === personName);
      const assigned = tasks.filter(isAssigned);
      const other = tasks.filter(task => !isAssigned(task));
      return `<article class="content-block personal-schedule-event"><h3>Your to-dos</h3>${assigned.length ? renderTasks({ tasks: assigned }, "Assigned to you") : '<p class="meta">No to-dos are assigned to you.</p>'}</article>`
        + (other.length ? `<details class="content-block personal-schedule-event"><summary>Other to-dos (${other.length})</summary>${renderTasks({ tasks: other }, "Other to-dos")}</details>` : "");
    };
    const renderEvents = (items) => items.map((event) => {
      const day = dateKey(event.startsAt);
      const heading = day !== lastDay ? `<h3 class="personal-schedule-day">${escapeHtml(dayLabel(event.startsAt))}</h3>` : "";
      lastDay = day;
      const location = String(event.location || "").trim();
      const notes = String(event.notes || "").trim();
      const assignees = Array.isArray(event.assignees) ? event.assignees.filter((name) => String(name || "").trim()) : [];
      const invitedNames = Array.isArray(event.invitedNames) ? event.invitedNames.filter(Boolean) : [];
      const invitedGroups = Array.isArray(event.invitedGroups) ? event.invitedGroups.filter(Boolean) : [];
      const invitationLabels = [...invitedGroups, ...invitedNames.map(displayName)];
      const hasDetails = Boolean(invitationLabels.length || seeAll || location || notes);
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
          ${seeAll ? `<p><strong>Assigned to:</strong> ${assignees.length ? assignees.map(displayName).map(escapeHtml).join(", ") : "Not assigned yet"}</p>` : ""}
          ${location ? `<p>${escapeHtml(location)}</p>` : ""}
          ${notes ? `<p class="personal-schedule-notes">${escapeHtml(notes)}</p>` : ""}
          <section class="personal-schedule-todos" aria-label="Event invitees"><h4>Who&#8217;s invited</h4><p>${invitationLabels.length ? invitationLabels.map(escapeHtml).join(", ") : "Invitation list not available yet"}</p></section>

        </div>
      </details>`;
    }).join("");
    let tabs = [
      { key: "thursday", label: "Thursday", events: events.filter(event => dateKey(event.startsAt) === "2027-01-07") },
      { key: "friday", label: "Friday", events: events.filter(event => dateKey(event.startsAt) === "2027-01-08") }
    ];
    if (canViewTodos) tabs.unshift({ key: "todos", label: "To-dos", events: events.filter(event => Array.isArray(event.tasks) && event.tasks.length) });
    tabs = tabs.filter(tab => tab.events.length);
    if (!tabs.length) {
      eventsPanel.innerHTML = '<p class="meta">No events or to-dos listed for this view.</p>';
      return;
    }
    eventsPanel.innerHTML = `<div class="schedule-tabs" role="tablist" aria-label="Wedding week">${tabs.map((tab, index) => `<button type="button" role="tab" id="schedule-tab-${tab.key}" aria-controls="schedule-panel-${tab.key}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}" data-schedule-tab="${tab.key}">${tab.label}</button>`).join("")}</div>` + tabs.map((tab, index) => {
      lastDay = "";
      return `<section role="tabpanel" id="schedule-panel-${tab.key}" aria-labelledby="schedule-tab-${tab.key}" tabindex="0" ${index ? "hidden" : ""}>${(tab.key === "todos" ? renderTodos(tab.events) : renderEvents(tab.events)) || '<p class="meta">Nothing listed here yet.</p>'}</section>`;
    }).join("");
  }


  function selectTab(button) {
    eventsPanel.querySelectorAll("[data-schedule-tab]").forEach(tab => {
      const selected = tab === button;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      eventsPanel.querySelector(`#schedule-panel-${tab.dataset.scheduleTab}`).hidden = !selected;
    });
  }
  eventsPanel.addEventListener("click", event => {
    const tab = event.target.closest("[data-schedule-tab]");
    if (tab) selectTab(tab);
  });
  eventsPanel.addEventListener("keydown", event => {
    const tab = event.target.closest("[data-schedule-tab]");
    if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const tabs = [...eventsPanel.querySelectorAll("[data-schedule-tab]")];
    const index = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (tabs.indexOf(tab) + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    event.preventDefault();
    selectTab(tabs[index]);
    tabs[index].focus();
  });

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
          button.textContent = `${displayName(person.name)} — Invitation ${people.indexOf(person) + 1}`;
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

  eventsPanel.addEventListener("change", async (event) => {
    const checkbox = event.target.closest("[data-schedule-task]");
    if (!checkbox || !currentNames) return;
    const completed = checkbox.checked;
    checkbox.disabled = true;
    const row = checkbox.closest("li");
    let feedback = row.querySelector("[data-task-feedback]");
    if (!feedback) {
      feedback = document.createElement("span");
      feedback.dataset.taskFeedback = "";
      feedback.setAttribute("role", "status");
      row.append(feedback);
    }
    feedback.textContent = " Saving…";
    try {
      const response = await fetch(new URL("schedule-task", HOME_RSVP.lookupUrl), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ formType: "schedule-task", ...currentNames, taskId: checkbox.dataset.scheduleTask, completed: String(completed) })
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Unable to save task. Please try again.");
      row.querySelector("[data-task-completed]")?.remove();
      feedback.textContent = completed ? " Completed" : " Saved";
    } catch (error) {
      checkbox.checked = !completed;
      feedback.textContent = ` ${error.message || "Unable to save task. Please try again."}`;
    } finally {
      checkbox.disabled = false;
    }
  });

  let photoDialog;
  let photoOpener;
  let photoRequest = 0;
  eventsPanel.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-schedule-photos]");
    if (!button || !currentNames) return;
    const photos = JSON.parse(button.getAttribute("data-schedule-photos"));
    photoOpener = button;
    if (!photoDialog) {
      photoDialog = document.createElement("dialog");
      photoDialog.className = "schedule-photo-dialog";
      photoDialog.setAttribute("aria-label", "To-do photos");
      photoDialog.innerHTML = '<form method="dialog"><button class="button button--light" autofocus>Close photos</button></form><div data-photo-content></div>';
      document.body.append(photoDialog);
      photoDialog.addEventListener("close", () => { ++photoRequest; photoOpener?.focus(); });
      photoDialog.addEventListener("click", (click) => { if (click.target === photoDialog) photoDialog.close(); });
    }
    const id = ++photoRequest;
    const names = { ...currentNames };
    const content = photoDialog.querySelector("[data-photo-content]");
    content.replaceChildren();
    photoDialog.showModal();
    for (const photo of photos) {
      const frame = document.createElement("figure");
      const message = document.createElement("p");
      message.setAttribute("role", "status");
      message.textContent = "Loading photo…";
      frame.append(message);
      content.append(frame);
      try {
        const url = new URL("guest-schedule", HOME_RSVP.lookupUrl);
        url.searchParams.set("firstName", names.firstName);
        url.searchParams.set("lastName", names.lastName);
        url.searchParams.set("photoId", photo.id);
        const response = await fetch(url, { cache: "no-store" });
        const payload = await response.json();
        if (id !== photoRequest) return;
        if (!response.ok || !/^data:image\/(jpeg|png|webp|gif);base64,/.test(payload.dataUrl || "")) throw new Error("Photo unavailable");
        const img = document.createElement("img");
        img.alt = photo.title || "To-do photo";
        img.src = payload.dataUrl;
        img.addEventListener("error", () => { message.textContent = "This photo could not be displayed."; });
        img.addEventListener("load", () => { message.textContent = ""; });
        frame.append(img);
      } catch (_) {
        if (id === photoRequest) message.textContent = "This photo could not be loaded. Close and try again.";
      }
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const names = readGuestNameFields(form);
    void load(names.firstName, names.lastName);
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
