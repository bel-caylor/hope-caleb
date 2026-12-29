// Activity links appear only during the wedding's Monday–Sunday week in Central Time.
const WEDDING_WEEK_START = Date.parse("2027-01-04T00:00:00-06:00");
const WEDDING_WEEK_END = Date.parse("2027-01-11T00:00:00-06:00");
function updateWeddingWeekLinks() {
  const now = Date.now();
  const visible = now >= WEDDING_WEEK_START && now < WEDDING_WEEK_END;
  document.querySelectorAll("[data-wedding-week-link]").forEach(link => {
    link.hidden = !visible;
  });
}
updateWeddingWeekLinks();
setInterval(updateWeddingWeekLinks, 60 * 1000);
document.addEventListener("visibilitychange", updateWeddingWeekLinks);

// Keep one accordion open at each nesting level, including dynamically added ones.
document.addEventListener("toggle", (event) => {
  const opened = event.target;
  if (!opened.matches("details") || !opened.open) return;
  const parentAccordion = opened.parentElement.closest("details");
  document.querySelectorAll("details[open]").forEach((other) => {
    if (other !== opened && other.parentElement.closest("details") === parentAccordion) {
      other.open = false;
    }
  });
}, true);

// Shared guest identity fields for RSVP, schedule, travel, voting, and activities.
function guestNameFields() {
  return '<div class="rsvp-form-grid guest-name-fields"><label class="rsvp-field"><span>First name</span><input type="text" name="firstName" autocomplete="given-name" required maxlength="100"></label><label class="rsvp-field"><span>Last name</span><input type="text" name="lastName" autocomplete="family-name" required maxlength="100"></label></div>';
}
document.querySelectorAll("[data-guest-name-fields]").forEach(element => {
  element.outerHTML = guestNameFields();
});
function readGuestNameFields(form) {
  return Object.fromEntries(["firstName", "lastName"].map(part => [part, form.elements[part].value.trim().replace(/\s+/g, " ")]));
}
function useGuestNames(firstName, lastName) {
  saveRsvpLookupNames(firstName, lastName);
  const url = new URL(window.location.href);
  url.searchParams.set("firstName", firstName);
  url.searchParams.set("lastName", lastName);
  window.history.replaceState({}, "", url);
  preserveRsvpLookupInMenuLinks();
}

const HOME_EVENT = {
  weddingDateLabel: "Friday, January 8, 2027"
};

const AMAZON_REGISTRY = {
  publicUrl: "https://www.amazon.com/wedding/guest-view/2O44LISCGJTRC",
  embedUrl: ""
};

const HONEYMOON_OPTIONS = {
  zelleEmail: "Hccaylor@gmail.com",
  venmoUrl: "https://venmo.com/u/Hope-Caylor"
};

const HOME_RSVP = {
  scriptUrl: "https://script.google.com/macros/s/AKfycbyp9fMfke4MNO7BzyRoV955q74VmvQrUeqilFTyLHhl8-3Exo0j-6oNe6rEy7b8VfJf/exec",
  lookupUrl: "https://hope-caleb-wedding-planner-proxy.belinda-caylor.workers.dev/rsvp-lookup",
  submitUrl: "https://hope-caleb-wedding-planner-proxy.belinda-caylor.workers.dev/rsvp-submit",
  deadlineLabel: "Please reply by December 1, 2026."
};

document.querySelectorAll("[data-wedding-date]").forEach((element) => {
  element.textContent = HOME_EVENT.weddingDateLabel;
});

const registryLink = document.querySelector("[data-registry-link]");
const registryNote = document.querySelector("[data-registry-note]");
const zelleCopyButton = document.querySelector("[data-copy-zelle]");
const zelleFeedback = document.querySelector("[data-zelle-feedback]");
const venmoLink = document.querySelector("[data-venmo-link]");
const rsvpLookupCard = document.querySelector("[data-rsvp-lookup-card]");
const rsvpLookupForm = document.querySelector("[data-rsvp-lookup-form]");
const rsvpLookupStatus = document.querySelector("[data-rsvp-lookup-status]");
const rsvpGroupPicker = document.querySelector("[data-rsvp-group-picker]");
const rsvpGroupList = document.querySelector("[data-rsvp-group-list]");
const rsvpEditor = document.querySelector("[data-rsvp-editor]");
const rsvpResponseForm = document.querySelector("[data-rsvp-response-form]");
const rsvpMembers = document.querySelector("[data-rsvp-members]");
const rsvpWelcome = document.querySelector("[data-rsvp-welcome]");
const rsvpRehearsalSection = document.querySelector("[data-rsvp-rehearsal-section]");
const rsvpOpenHouseSection = document.querySelector("[data-rsvp-open-house-section]");
const rsvpRiverWalkSection = document.querySelector("[data-rsvp-river-walk-section]");
const rsvpOutOfTownSection = document.querySelector("[data-rsvp-out-of-town-section]");
const rsvpOutOfTownGatheringsCopy = document.querySelector("[data-rsvp-out-of-town-gatherings-copy]");
const rsvpTravelDetails = document.querySelector("[data-rsvp-travel-details]");
const rsvpLodging = document.querySelector("[data-rsvp-lodging]");
const rsvpAirportTransportation = document.querySelector("[data-rsvp-airport-transportation]");
const rsvpArrivalDetails = document.querySelector("[data-rsvp-arrival-details]");
const rsvpDepartureDetails = document.querySelector("[data-rsvp-departure-details]");
const rsvpTravelHelpNote = document.querySelector("[data-rsvp-travel-help-note]");
const rsvpGuestExtras = document.querySelector("[data-rsvp-guest-extras]");
const rsvpPlusOneSection = document.querySelector("[data-rsvp-plus-one-section]");
const rsvpChildrenSection = document.querySelector("[data-rsvp-children-section]");
const rsvpPlusOneCopy = document.querySelector("[data-rsvp-plus-one-copy]");
const rsvpPlusOneCount = document.querySelector("[data-rsvp-plus-one-count]");
const rsvpPlusOneName = document.querySelector("[data-rsvp-plus-one-name]");
const rsvpChildrenCount = document.querySelector("[data-rsvp-children-count]");
const rsvpChildrenName = document.querySelector("[data-rsvp-children-name]");
const rsvpVolunteerSection = document.querySelector("[data-rsvp-volunteer-section]");
const rsvpContactName = document.querySelector("[data-rsvp-contact-name]");
const rsvpEmail = document.querySelector("[data-rsvp-email]");
const rsvpSubmitStatus = document.querySelector("[data-rsvp-submit-status]");
const rsvpChangePartyButton = document.querySelector("[data-rsvp-change-party]");
const TRAVEL_ACCESS_STORAGE_KEY = "hopeCalebTravelAccessV1";
const ALLOWED_TRAVEL_TYPES = new Set(["oot caylor", "family montes", "family caylor", "wedding party"]);
let travelAccessGranted = hasTravelAccess();

const rsvpState = {
  lookupFirstName: "",
  lookupLastName: "",
  matches: [],
  selectedGroup: null
};

function normalizedGuestType(type) {
  return String(type || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

function hasAllowedTravelType(type) {
  return String(type || "")
    .split(",")
    .some((value) => ALLOWED_TRAVEL_TYPES.has(normalizedGuestType(value)));
}

function hasTravelAccess() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(TRAVEL_ACCESS_STORAGE_KEY) || "null");
    return Boolean(saved?.firstName && saved?.lastName && hasAllowedTravelType(saved.type));
  } catch (_) {
    return false;
  }
}

function storeTravelAccess(member) {
  travelAccessGranted = Boolean(member?.firstName && member?.lastName
    && hasAllowedTravelType(member.type));
  if (!travelAccessGranted) return;
  try {
    window.localStorage.setItem(TRAVEL_ACCESS_STORAGE_KEY, JSON.stringify({
      firstName: member.firstName,
      lastName: member.lastName,
      type: member.type
    }));
  } catch (_) {
    // Keep verified access for this page load if browser storage is unavailable.
  }
}

function clearTravelAccess() {
  travelAccessGranted = false;
  try { window.localStorage.removeItem(TRAVEL_ACCESS_STORAGE_KEY); } catch (_) {}
  document.querySelectorAll("[data-travel-nav-item]").forEach((item) => { item.hidden = true; });
  const travelSection = document.querySelector("#travel");
  if (travelSection) travelSection.hidden = true;
}

function revealTravelNavIfAllowed(member) {
  if (!member || !hasAllowedTravelType(member.type)) return;
  document.querySelectorAll("[data-travel-nav-item]").forEach((item) => { item.hidden = false; });
}

document.querySelectorAll("[data-travel-nav-item]").forEach((item) => {
  item.hidden = !travelAccessGranted;
});

const currentNavPage = document.body.classList.contains("page-story")
  ? "story"
  : document.body.classList.contains("page-travel") ? "travel"
  : document.body.classList.contains("page-schedule") ? "schedule"
  : document.body.classList.contains("page-seating") ? "seating"
  : document.body.classList.contains("page-challenges") ? "challenges"
  : document.body.classList.contains("page-dance") ? "dance" : "home";
document.querySelectorAll("[data-nav-page]").forEach((link) => {
  if (link.dataset.navPage === currentNavPage) {
    link.setAttribute("aria-current", "page");
  } else {
    link.removeAttribute("aria-current");
  }
});

function configureTravelPage() {
  if (!document.body.classList.contains("page-travel")) return;
  if (hasTravelAccess()) return;

  const main = document.querySelector("main");
  if (main) main.hidden = true;
  const header = document.querySelector(".site-header");
  if (header) header.hidden = true;
  const nav = document.querySelector(".section-nav");
  if (nav) nav.hidden = true;

  const gate = document.createElement("main");
  gate.className = "section travel-access-gate";
  gate.innerHTML = `
    <p class="eyebrow">Travel &amp; Stay</p>
    <h1>Guest access required</h1>
    <p>Enter your name to check whether travel information is available for your invitation.</p>
    <form data-travel-access-form>
      ${guestNameFields()}
      <button class="button" type="submit">Check access</button>
    </form>
    <p class="status" data-travel-access-status role="status" aria-live="polite"></p>
    <a href="index.html#home">Return to the wedding site</a>`;
  document.body.append(gate);

  const form = gate.querySelector("[data-travel-access-form]");
  const status = gate.querySelector("[data-travel-access-status]");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const firstName = normalizeNamePart(data.get("firstName"));
    const lastName = normalizeNamePart(data.get("lastName"));
    status.textContent = "Checking your invitation…";
    try {
      const matches = await loadRsvpLookupMatches(firstName, lastName);
      const eligible = matches.flatMap((group) => group.members)
        .find((member) => normalizeNamePart(member.firstName) === firstName
          && normalizeNamePart(member.lastName) === lastName
          && hasAllowedTravelType(member.type));
      if (!eligible) {
        clearTravelAccess();
        status.textContent = "We couldn't verify travel access for that name. Check the spelling or contact Hope, Caleb, or Belinda.";
        return;
      }
      storeTravelAccess(eligible);
      window.location.reload();
    } catch (error) {
      status.textContent = error.message || "Unable to check your invitation right now. Please try again.";
    }
  });
}

configureTravelPage();

if (!document.body.classList.contains("page-travel")) {
  const travelLinks = Array.from(document.querySelectorAll('a[href^="travel.html"]'));
  travelLinks.forEach((link) => link.addEventListener("click", (event) => {
    if (travelAccessGranted) return;
    event.preventDefault();
    document.querySelector("#rsvp")?.scrollIntoView({ behavior: "smooth" });
    const status = document.querySelector("[data-rsvp-lookup-status]");
    if (status) status.textContent = "Find your invitation below to check whether you have access to travel information.";
  }));
  const travelSection = document.querySelector("#travel");
  if (travelSection) travelSection.hidden = !travelAccessGranted;
}

function revealTravelSectionIfAllowed(member) {
  if (!member || !hasAllowedTravelType(member.type)) return;
  const section = document.querySelector("#travel");
  if (section) section.hidden = false;
  travelAccessGranted = true;
  revealTravelNavIfAllowed(member);
}

if (registryLink) {
  if (AMAZON_REGISTRY.publicUrl) {
    registryLink.href = AMAZON_REGISTRY.publicUrl;
    registryLink.removeAttribute("aria-disabled");
  } else {
    registryLink.setAttribute("aria-disabled", "true");
    registryLink.removeAttribute("href");
    registryLink.classList.add("button--ghost");
    if (registryNote) {
      registryNote.textContent = "The Amazon registry link will be added here once it is ready.";
    }
  }
}

if (zelleCopyButton) {
  zelleCopyButton.addEventListener("click", async () => {
    const copyValue = zelleCopyButton.getAttribute("data-copy-value") || HONEYMOON_OPTIONS.zelleEmail;

    try {
      await navigator.clipboard.writeText(copyValue);
      if (zelleFeedback) {
        zelleFeedback.textContent = "Zelle email copied. Paste it into your bank's Zelle recipient field.";
      }
      zelleCopyButton.textContent = "Copied";
      window.setTimeout(() => {
        zelleCopyButton.textContent = "Copy Zelle Email";
      }, 1800);
    } catch (error) {
      if (zelleFeedback) {
        zelleFeedback.textContent = "Copy failed. Please try again, or use the Venmo button instead.";
      }
    }
  });
}

if (venmoLink) {
  if (HONEYMOON_OPTIONS.venmoUrl) {
    venmoLink.href = HONEYMOON_OPTIONS.venmoUrl;
    venmoLink.removeAttribute("aria-disabled");
  } else {
    venmoLink.removeAttribute("href");
    venmoLink.classList.add("button--ghost");
    venmoLink.setAttribute("aria-disabled", "true");
  }
}

const storySliders = Array.from(document.querySelectorAll("[data-slider]"));
const sectionNav = document.querySelector(".section-nav");
const sectionMenuToggle = document.querySelector("[data-section-menu-toggle]");
const sectionMenuPanel = document.querySelector("[data-section-menu-panel]");
const submenuItems = Array.from(document.querySelectorAll(".section-nav__item--has-submenu"));
const mobileNavMedia = window.matchMedia("(max-width: 900px)");
const compactDesktopNavMedia = window.matchMedia("(min-width: 901px)");
const RSVP_LOOKUP_STORAGE_KEY = "hope-caleb-rsvp-lookup";

function saveRsvpLookupNames(firstName, lastName) {
  if (!firstName || !lastName) return;
  for (const storageName of ["sessionStorage", "localStorage"]) {
    try {
      window[storageName].setItem(RSVP_LOOKUP_STORAGE_KEY, JSON.stringify({ firstName, lastName }));
    } catch (_) { /* URL identity still works when browser storage is unavailable. */ }
  }
}

function getSavedRsvpLookupNames() {
  const params = new URLSearchParams(window.location.search);
  const firstName = normalizeNamePart(params.get("firstName"));
  const lastName = normalizeNamePart(params.get("lastName"));
  // An explicit URL identity must never be combined with another saved guest.
  if (params.has("firstName") || params.has("lastName")) {
    saveRsvpLookupNames(firstName, lastName);
    return { firstName, lastName };
  }
  for (const [storageName, key] of [
    ["sessionStorage", RSVP_LOOKUP_STORAGE_KEY],
    ["localStorage", RSVP_LOOKUP_STORAGE_KEY],
    ["localStorage", TRAVEL_ACCESS_STORAGE_KEY]
  ]) {
    try {
      const saved = JSON.parse(window[storageName].getItem(key) || "{}");
      const firstName = normalizeNamePart(saved.firstName);
      const lastName = normalizeNamePart(saved.lastName);
      if (firstName && lastName) return { firstName, lastName };
    } catch (_) { /* Try the next saved context if this one is unavailable. */ }
  }
  return { firstName: "", lastName: "" };
}

function clearRsvpGuestContext() {
  try { window.sessionStorage.removeItem(RSVP_LOOKUP_STORAGE_KEY); } catch (_) {}

  try { window.localStorage.removeItem(RSVP_LOOKUP_STORAGE_KEY); } catch (_) {}
  const url = new URL(window.location.href);
  const hadGuestParams = url.searchParams.has("firstName") || url.searchParams.has("lastName");
  url.searchParams.delete("firstName");
  url.searchParams.delete("lastName");
  if (hadGuestParams) {
    window.history.replaceState({}, "", url);
  }

  document.querySelectorAll(".section-nav a[href]").forEach((link) => {
    const destination = new URL(link.getAttribute("href"), window.location.href);
    if (destination.origin !== window.location.origin) return;
    destination.searchParams.delete("firstName");
    destination.searchParams.delete("lastName");
    link.href = destination.toString();
  });
}

function preserveRsvpLookupInMenuLinks() {
  renderMenuGuestIdentity();
  const { firstName, lastName } = getSavedRsvpLookupNames();

  if (!firstName || !lastName) {
    return;
  }

  document.querySelectorAll(".section-nav a[href]").forEach((link) => {
    const destination = new URL(link.getAttribute("href"), window.location.href);
    if (destination.origin !== window.location.origin) {
      return;
    }

    destination.searchParams.set("firstName", firstName);
    destination.searchParams.set("lastName", lastName);
    link.href = destination.toString();
  });
}

function menuGuestIdentity() {
  const names = getSavedRsvpLookupNames();
  const params = new URLSearchParams(window.location.search);
  if (names.firstName && names.lastName) {
    const matches = candidate => candidate && normalizeNamePart(candidate.firstName) === names.firstName && normalizeNamePart(candidate.lastName) === names.lastName;
    const fromUrl = { firstName: params.get('firstName'), lastName: params.get('lastName') };
    if (matches(fromUrl)) return `${fromUrl.firstName} ${fromUrl.lastName}`.trim();
    for (const [storage, key] of [['sessionStorage', RSVP_LOOKUP_STORAGE_KEY], ['localStorage', RSVP_LOOKUP_STORAGE_KEY], ['localStorage', TRAVEL_ACCESS_STORAGE_KEY]]) {
      try {
        const saved = JSON.parse(window[storage].getItem(key) || 'null');
        if (matches(saved)) return `${saved.firstName} ${saved.lastName}`.trim();
      } catch (_) { /* Use the resolved identity when storage is unavailable. */ }
    }
    return `${names.firstName} ${names.lastName}`;
  }
  if (!params.has('firstName') && !params.has('lastName')) {
    try {
      const saved = JSON.parse(window.localStorage.getItem('hope-caleb-challenges-v1') || 'null');
      if (typeof saved?.name === 'string') return saved.name.trim();
    } catch (_) { /* No saved identity is available. */ }
  }
  return '';
}

function formatMenuGuestName(name) {
  return name.replace(/\p{L}[\p{L}\p{M}]*/gu, word => {
    if (word !== word.toLocaleLowerCase() && word !== word.toLocaleUpperCase()) return word;
    return word[0].toLocaleUpperCase() + word.slice(1).toLocaleLowerCase();
  });
}

function renderMenuGuestIdentity() {
  const name = formatMenuGuestName(menuGuestIdentity());
  document.querySelectorAll('[data-menu-identity]').forEach(label => { label.textContent = name ? `Signed in as ${name}` : 'No person selected'; });
  document.querySelectorAll('[data-clear-identity]').forEach(button => { button.hidden = !name; });
  document.querySelectorAll('[data-change-identity]').forEach(button => { button.textContent = 'New Person'; });
}

function clearMenuGuestIdentity() {
  clearRsvpGuestContext();
  clearTravelAccess();
  try {
    const key = 'hope-caleb-challenges-v1';
    const saved = JSON.parse(window.localStorage.getItem(key) || 'null');
    if (saved && typeof saved === 'object') {
      saved.name = '';
      window.localStorage.setItem(key, JSON.stringify(saved));
    }
  } catch (_) { /* Keep the remaining browser data intact. */ }
  renderMenuGuestIdentity();
  window.location.reload();
}

document.querySelectorAll('[data-clear-identity]').forEach(button => button.addEventListener('click', clearMenuGuestIdentity));

const menuIdentityDialog = document.querySelector('#menu-identity-dialog');
const menuIdentityForm = document.querySelector('#menu-identity-form');
document.querySelectorAll('[data-change-identity]').forEach(button => button.addEventListener('click', () => {
  const names = getSavedRsvpLookupNames();
  for (const part of ['firstName', 'lastName']) menuIdentityForm.elements[part].value = names[part] || '';
  menuIdentityDialog.showModal();
  menuIdentityForm.elements.firstName.focus();
}));
document.querySelector('[data-close-menu-identity]')?.addEventListener('click', () => menuIdentityDialog.close());
menuIdentityForm?.addEventListener('submit', event => {
  event.preventDefault();
  const names = readGuestNameFields(menuIdentityForm);
  if (!names.firstName || !names.lastName) return;
  clearRsvpGuestContext();
  clearTravelAccess();
  useGuestNames(names.firstName, names.lastName);
  window.location.reload();
});

function syncMobileMenuToggleVisibility() {
  if (!sectionNav) {
    return;
  }

  if (!mobileNavMedia.matches) {
    sectionNav.classList.remove("section-nav--show-toggle");
    return;
  }

  const shouldShowToggle = window.scrollY > 48 || sectionNav.classList.contains("is-menu-open");
  sectionNav.classList.toggle("section-nav--show-toggle", shouldShowToggle);
}

function syncDesktopCompactNav() {
  if (!sectionNav) {
    return;
  }

  if (mobileNavMedia.matches) {
    sectionNav.classList.remove("section-nav--compact");
    return;
  }

  if (!compactDesktopNavMedia.matches || sectionNav.classList.contains("is-menu-open")) {
    sectionNav.classList.remove("section-nav--compact");
    return;
  }

  const navTop = sectionNav.getBoundingClientRect().top + window.scrollY;
  const shouldCompact = window.scrollY >= navTop;
  sectionNav.classList.toggle("section-nav--compact", shouldCompact);
  sectionNav.style.marginBottom = shouldCompact ? `${sectionNav.offsetHeight}px` : "";
}

function setSectionMenuOpen(isOpen) {
  if (!sectionNav || !sectionMenuToggle) {
    return;
  }

  sectionNav.classList.toggle("is-menu-open", isOpen);
  document.body.classList.toggle("is-nav-open", isOpen);
  sectionMenuToggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
  sectionMenuToggle.setAttribute("aria-label", isOpen ? "Close navigation menu" : "Open navigation menu");
  syncMobileMenuToggleVisibility();
  syncDesktopCompactNav();
}

function closeAllSubmenus() {
  submenuItems.forEach((item) => {
    item.classList.remove("is-open");
    const toggle = item.querySelector("[data-section-submenu-toggle]");
    if (toggle) {
      toggle.setAttribute("aria-expanded", "false");
    }
  });
}

if (sectionMenuToggle && sectionMenuPanel) {
  sectionMenuToggle.addEventListener("click", () => {
    const nextOpen = !sectionNav?.classList.contains("is-menu-open");
    setSectionMenuOpen(Boolean(nextOpen));

    if (!nextOpen) {
      closeAllSubmenus();
    }
  });

  sectionMenuPanel.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      setSectionMenuOpen(false);
      closeAllSubmenus();
    });
  });

  mobileNavMedia.addEventListener("change", (event) => {
    if (!event.matches) {
      setSectionMenuOpen(false);
      closeAllSubmenus();
    }

    syncMobileMenuToggleVisibility();
  });

  compactDesktopNavMedia.addEventListener("change", () => {
    syncDesktopCompactNav();
  });
}

submenuItems.forEach((item) => {
  const toggle = item.querySelector("[data-section-submenu-toggle]");
  if (!toggle) {
    return;
  }

  const setOpen = (isOpen) => {
    item.classList.toggle("is-open", isOpen);
    toggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
  };

  toggle.addEventListener("click", (event) => {
    event.preventDefault();
    const nextOpen = !item.classList.contains("is-open");

    submenuItems.forEach((otherItem) => {
      if (otherItem !== item) {
        otherItem.classList.remove("is-open");
        const otherToggle = otherItem.querySelector("[data-section-submenu-toggle]");
        if (otherToggle) {
          otherToggle.setAttribute("aria-expanded", "false");
        }
      }
    });

    setOpen(nextOpen);
  });

  toggle.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && item.classList.contains("is-open")) {
      setOpen(false);
      toggle.focus();
    }
  });
});

document.addEventListener("click", (event) => {
  const clickedMenuControl = sectionMenuToggle?.contains(event.target)
    || sectionMenuPanel?.contains(event.target);

  if (sectionNav?.classList.contains("is-menu-open") && !clickedMenuControl) {
    setSectionMenuOpen(false);
    closeAllSubmenus();
    return;
  }

  submenuItems.forEach((item) => {
    const toggle = item.querySelector("[data-section-submenu-toggle]");
    const clickedToggle = toggle?.contains(event.target);
    if (!item.contains(event.target) && !clickedToggle) {
      item.classList.remove("is-open");
      if (toggle) {
        toggle.setAttribute("aria-expanded", "false");
      }
    }
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") {
    return;
  }

  setSectionMenuOpen(false);
  closeAllSubmenus();
});

window.addEventListener("scroll", syncDesktopCompactNav, { passive: true });
window.addEventListener("scroll", syncMobileMenuToggleVisibility, { passive: true });
window.addEventListener("resize", syncDesktopCompactNav);
window.addEventListener("resize", syncMobileMenuToggleVisibility);
syncMobileMenuToggleVisibility();
syncDesktopCompactNav();

storySliders.forEach((slider) => {
  const viewport = slider.querySelector(".story-slider__viewport");
  const slides = Array.from(slider.querySelectorAll(".story-slider__image"));
  const dots = Array.from(slider.querySelectorAll(".story-slider__dot"));
  let previousButton = slider.querySelector('[data-slider-direction="previous"]');
  let nextButton = slider.querySelector('[data-slider-direction="next"]');
  const intervalMs = Number(slider.dataset.interval) || 2800;

  if (!viewport || slides.length <= 1) {
    return;
  }

  if (!previousButton || !nextButton) {
    const controls = document.createElement("div");
    controls.className = "story-slider__arrows";
    controls.setAttribute("aria-label", "Photo slider navigation");
    controls.innerHTML = `
      <button class="story-slider__arrow story-slider__arrow--previous" type="button" data-slider-direction="previous" aria-label="Previous photo">
        <span aria-hidden="true">‹</span>
      </button>
      <button class="story-slider__arrow story-slider__arrow--next" type="button" data-slider-direction="next" aria-label="Next photo">
        <span aria-hidden="true">›</span>
      </button>
    `;
    slider.append(controls);
    previousButton = controls.querySelector('[data-slider-direction="previous"]');
    nextButton = controls.querySelector('[data-slider-direction="next"]');
  }

  let activeIndex = slides.findIndex((slide) => slide.classList.contains("is-active"));
  let paused = false;
  let scrollTimer;

  if (activeIndex < 0) {
    activeIndex = 0;
  }

  const updateDots = (index) => {
    dots.forEach((dot, dotIndex) => {
      dot.classList.toggle("is-active", dotIndex === index);
    });
  };

  const showSlide = (index, behavior = "smooth") => {
    const nextIndex = (index + slides.length) % slides.length;
    activeIndex = nextIndex;
    updateDots(activeIndex);
    viewport.scrollTo({
      left: viewport.clientWidth * activeIndex,
      behavior
    });
  };

  dots.forEach((dot, index) => {
    dot.addEventListener("click", () => {
      showSlide(index);
    });
  });

  previousButton?.addEventListener("click", () => {
    paused = true;
    showSlide(activeIndex - 1);
  });

  nextButton?.addEventListener("click", () => {
    paused = true;
    showSlide(activeIndex + 1);
  });

  slider.addEventListener("mouseenter", () => {
    paused = true;
  });

  slider.addEventListener("mouseleave", () => {
    paused = false;
  });

  slider.addEventListener("focusin", () => {
    paused = true;
  });

  slider.addEventListener("focusout", () => {
    paused = false;
  });

  slider.addEventListener("touchstart", () => {
    paused = true;
  }, { passive: true });

  slider.addEventListener("touchend", () => {
    paused = false;
  }, { passive: true });

  viewport.addEventListener("scroll", () => {
    window.clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(() => {
      const nextIndex = Math.round(viewport.scrollLeft / Math.max(viewport.clientWidth, 1));
      activeIndex = Math.min(Math.max(nextIndex, 0), slides.length - 1);
      updateDots(activeIndex);
    }, 80);
  }, { passive: true });

  window.addEventListener("resize", () => {
    showSlide(activeIndex, "auto");
  });

  showSlide(activeIndex, "auto");

  window.setInterval(() => {
    if (!paused) {
      showSlide(activeIndex + 1);
    }
  }, intervalMs);
});

if (rsvpLookupForm && rsvpResponseForm) {
  rsvpLookupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(rsvpLookupForm);
    const firstName = normalizeNamePart(formData.get("firstName"));
    const lastName = normalizeNamePart(formData.get("lastName"));

    await runRsvpLookup(firstName, lastName, { updateUrl: true });
  });

  rsvpResponseForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!HOME_RSVP.submitUrl) {
      setRsvpStatus(rsvpSubmitStatus, "The RSVP service is not configured yet. Please try again later.", "error");
      return;
    }

    const selectedGroup = rsvpState.selectedGroup;
    if (!selectedGroup) {
      setRsvpStatus(rsvpSubmitStatus, "Choose your invitation first.", "error");
      return;
    }

    if (isRsvpExpired(selectedGroup)) {
      setRsvpStatus(rsvpSubmitStatus, RSVP_EXPIRED_MESSAGE, "error");
      return;
    }

    const memberInputs = Array.from(rsvpResponseForm.querySelectorAll("[data-rsvp-member-select]"));
    const weddingSelections = memberInputs.reduce((acc, input) => {
      const guestName = input.getAttribute("data-guest-name") || "";
      if (guestName && input.checked) {
        acc[guestName] = input.value;
      }
      return acc;
    }, {});

    if (!Object.keys(weddingSelections).length) {
      setRsvpStatus(rsvpSubmitStatus, "We couldn't find the wedding guest list for this party.", "error");
      return;
    }

    const unansweredWeddingGuest = Object.entries(weddingSelections).find(([, value]) => !value);
    if (unansweredWeddingGuest) {
      setRsvpStatus(rsvpSubmitStatus, `Please choose a wedding response for ${unansweredWeddingGuest[0]}.`, "error");
      return;
    }

    const rehearsalSelect = rsvpResponseForm.elements.namedItem("rehearsalRsvp");
    if (!rsvpRehearsalSection.hidden && !rehearsalSelect.value) {
      setRsvpStatus(rsvpSubmitStatus, "Please choose a rehearsal dinner response.", "error");
      return;
    }

    const openHouseSelect = rsvpResponseForm.elements.namedItem("openHouseRsvp");
    if (!rsvpOpenHouseSection.hidden && !openHouseSelect.value) {
      setRsvpStatus(rsvpSubmitStatus, "Please choose an open house response.", "error");
      return;
    }

    const mobileInput = rsvpResponseForm.elements.namedItem("mobile");
    const smsOptInInput = rsvpResponseForm.elements.namedItem("smsOptIn");
    if (smsOptInInput.checked && !String(mobileInput.value || "").trim()) {
      setRsvpStatus(rsvpSubmitStatus, "Enter a mobile number to receive text-message updates.", "error");
      mobileInput.focus();
      return;
    }

    const submitButton = rsvpResponseForm.querySelector("button[type='submit']");
    submitButton.disabled = true;
    submitButton.textContent = "Sending...";
    setRsvpStatus(rsvpSubmitStatus, "Sending your RSVP...", "pending");

    try {
      const payload = new FormData(rsvpResponseForm);
      payload.set("submittedAt", new Date().toISOString());
      payload.set("formType", "group-rsvp");
      payload.set("lookupFirstName", rsvpState.lookupFirstName);
      payload.set("lookupLastName", rsvpState.lookupLastName);
      payload.set("weddingSelections", JSON.stringify(weddingSelections));
      // Dinner counts and names are read-only, so disabled fields must be
      // restored explicitly when saving other invitation details.
      payload.set("plusOneCount", String(selectedGroup.savedPlusOneCount || 0));
      payload.set("plusOneName", selectedGroup.savedPlusOneName || "");
      payload.set("childrenCount", String(selectedGroup.savedChildrenCount || 0));
      payload.set("childrenNote", selectedGroup.savedChildrenNote || "");
      payload.set("volunteerRoles", JSON.stringify(Array.from(rsvpResponseForm.querySelectorAll("[data-rsvp-volunteer-help]:checked"))
        .map((input) => String(input.value || "").trim())
        .filter(Boolean)));

      const response = await fetch(HOME_RSVP.submitUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(payload.entries()))
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        throw new Error(result?.error || "Your RSVP could not be saved.");
      }

      setRsvpStatus(rsvpSubmitStatus, "Thank you. Your RSVP has been sent.", "success");
      submitButton.textContent = "Sent";
      window.setTimeout(() => {
        submitButton.textContent = "Send RSVP";
        submitButton.disabled = false;
      }, 1800);
    } catch (error) {
      submitButton.textContent = "Send RSVP";
      submitButton.disabled = false;
      setRsvpStatus(rsvpSubmitStatus, error.message || "Something went wrong sending the RSVP. Please try again.", "error");
    }
  });

  rsvpChangePartyButton?.addEventListener("click", () => {
    clearRsvpGuestContext();
    clearTravelAccess();
    rsvpState.lookupFirstName = "";
    rsvpState.lookupLastName = "";
    rsvpState.matches = [];
    rsvpState.selectedGroup = null;
    if (rsvpLookupForm) rsvpLookupForm.reset();
    showRsvpLookupCard();
    hideRsvpEditor();
    hideGroupPicker();
  });

  hydrateRsvpLookupFromUrl();
}

async function runRsvpLookup(firstName, lastName, options = {}) {
  const { updateUrl = false, allowSwapFallback = false } = options;

  if (!firstName || !lastName) {
    setRsvpStatus(rsvpLookupStatus, "Enter both a first name and a last name.", "error");
    return;
  }

  setRsvpStatus(rsvpLookupStatus, "Looking up your invitation...", "pending");

  try {
    let resolvedFirstName = firstName;
    let resolvedLastName = lastName;
    let matches = await loadRsvpLookupMatches(resolvedFirstName, resolvedLastName);

    if (!matches.length && allowSwapFallback) {
      const swappedMatches = await loadRsvpLookupMatches(lastName, firstName);
      if (swappedMatches.length) {
        resolvedFirstName = lastName;
        resolvedLastName = firstName;
        matches = swappedMatches;
        syncRsvpLookupInputs(resolvedFirstName, resolvedLastName);
      }
    }

    rsvpState.lookupFirstName = resolvedFirstName;
    rsvpState.lookupLastName = resolvedLastName;
    rsvpState.matches = matches;
    rsvpState.selectedGroup = null;

    syncRsvpLookupUrl(resolvedFirstName, resolvedLastName, updateUrl);
    hideRsvpEditor();

    if (!matches.length) {
      showRsvpLookupCard();
      hideGroupPicker();
      setRsvpStatus(rsvpLookupStatus, "We couldn't find a matching invitation. Double-check the spelling and try again. If it still doesn't work, please contact Hope, Caleb, or Belinda with a screenshot of this message.", "error");
      return;
    }

    if (matches.length === 1) {
      setRsvpStatus(rsvpLookupStatus, "Invitation found.", "success");
      selectRsvpGroup(matches[0]);
      return;
    }

    renderGroupPicker(matches);
    setRsvpStatus(rsvpLookupStatus, "We found more than one possible invitation. Choose your party below.", "success");
  } catch (error) {
    const lookupError = error.message || "Unable to load the RSVP lookup right now.";
    setRsvpStatus(rsvpLookupStatus, `${lookupError} Please contact Hope, Caleb, or Belinda with a screenshot of this message.`, "error");
  }
}

function hydrateRsvpLookupFromUrl() {
  if (!rsvpLookupForm) {
    return;
  }

  const { firstName, lastName } = getSavedRsvpLookupNames();

  if (!firstName || !lastName) {
    return;
  }

  syncRsvpLookupInputs(firstName, lastName);
  void runRsvpLookup(firstName, lastName, { allowSwapFallback: true });
}

function syncRsvpLookupUrl(firstName, lastName, shouldPushState) {
  const url = new URL(window.location.href);
  url.searchParams.set("firstName", firstName);
  url.searchParams.set("lastName", lastName);
  saveRsvpLookupNames(firstName, lastName);

  if (shouldPushState) {
    window.history.pushState({}, "", url);
  } else {
    window.history.replaceState({}, "", url);
  }

  preserveRsvpLookupInMenuLinks();
}

function syncRsvpLookupInputs(firstName, lastName) {
  if (!rsvpLookupForm) {
    return;
  }

  const firstNameInput = rsvpLookupForm.elements.namedItem("firstName");
  const lastNameInput = rsvpLookupForm.elements.namedItem("lastName");

  if (firstNameInput instanceof HTMLInputElement) {
    firstNameInput.value = firstName;
  }

  if (lastNameInput instanceof HTMLInputElement) {
    lastNameInput.value = lastName;
  }
}

preserveRsvpLookupInMenuLinks();

async function loadRsvpLookupMatches(firstName, lastName) {
  if (!HOME_RSVP.scriptUrl) {
    throw new Error("Add your Apps Script URL in site.js before publishing the RSVP form.");
  }

  // Use the same-origin-approved Worker proxy so privacy filters on tablets do
  // not have to permit a direct cross-site script load from Google.
  let payload;
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      payload = await loadRsvpLookupViaProxy(firstName, lastName);
      break;
    } catch (error) {
      lastError = error;
      if (attempt === 0) {
        await new Promise((resolve) => window.setTimeout(resolve, 350));
      }
    }
  }

  if (!payload) {
    throw lastError || new Error("Unable to load the RSVP lookup right now.");
  }

  return Array.isArray(payload?.matches) ? payload.matches.map(normalizeLookupMatch) : [];
}

async function loadRsvpLookupViaProxy(firstName, lastName) {
  const url = new URL(HOME_RSVP.lookupUrl);
  url.searchParams.set("firstName", firstName);
  url.searchParams.set("lastName", lastName);
  url.searchParams.set("request", String(Date.now()));

  let response;
  try {
    response = await fetch(url.toString(), { headers: { "Accept": "application/json" } });
  } catch (_) {
    throw new Error("We could not connect to the RSVP service. Check your connection, then try again. (Code: RSVP-PROXY-CONNECTION)");
  }

  let payload;
  try {
    payload = await response.json();
  } catch (_) {
    throw new Error("The RSVP service returned an unreadable response. Try again in a moment. (Code: RSVP-PROXY-RESPONSE)");
  }

  if (!response.ok || payload?.ok === false) {
    throw new Error(payload?.error || `The RSVP service is temporarily unavailable. (Code: RSVP-PROXY-${response.status || "ERROR"})`);
  }

  return payload;
}

function loadRsvpLookupJsonp(firstName, lastName) {
  return new Promise((resolve, reject) => {
    const callbackName = `homeRsvpLookup${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
    const script = document.createElement("script");
    const timeoutMs = 15000;
    const url = new URL(HOME_RSVP.scriptUrl);
    url.searchParams.set("lookup", "rsvp");
    url.searchParams.set("firstName", firstName);
    url.searchParams.set("lastName", lastName);
    url.searchParams.set("callback", callbackName);
    url.searchParams.set("request", String(Date.now()));

    window[callbackName] = (data) => {
      cleanup();
      resolve(data || {});
    };

    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Google's invitation service did not respond within 15 seconds. Try again in a moment. (Code: RSVP-SCRIPT-TIMEOUT)"));
    }, timeoutMs);

    const cleanup = () => {
      window.clearTimeout(timeout);
      delete window[callbackName];
      script.remove();
    };

    script.onerror = () => {
      cleanup();
      if (navigator.onLine === false) {
        reject(new Error("This device appears to be offline. Connect to Wi-Fi or cellular data, then try again. (Code: RSVP-OFFLINE)"));
        return;
      }
      reject(new Error("We could not load the invitation service from Google. A network filter, content blocker, or a temporary Google connection may be blocking it. Try another network or disable a blocker, then try again. (Code: RSVP-SCRIPT-LOAD)"));
    };

    script.src = url.toString();
    document.body.appendChild(script);
  });
}

function normalizeLookupGuest(item) {
  const fullName = String(item?.name || "").trim();
  return {
    rowNumber: Number(item?.rowNumber || 0),
    name: fullName,
    firstName: normalizeNamePart(item?.firstName || extractFirstName(fullName)),
    lastName: normalizeNamePart(item?.lastName || extractLastName(fullName)),
    email: String(item?.email || "").trim(),
    phone: String(item?.phone || "").trim(),
    group: String(item?.group || "").trim(),
    type: String(item?.type || "").trim(),
    plusOnesAllowed: normalizeWholeNumber(item?.plusOnesAllowed),
    childrenAllowed: normalizeWholeNumber(item?.childrenAllowed),
    rsvp: String(item?.rsvp || "").trim(),
    plusOneRsvp: String(item?.plusOneRsvp || "").trim()
  };
}

function normalizeLookupGroup(item) {
  const savedWeddingResponse = String(item?.weddingRsvp || item?.savedWeddingRsvp || "").trim();

  return {
    rowNumber: Number(item?.rowNumber || 0),
    group: String(item?.group || "").trim(),
    displayName: String(item?.displayName || item?.group || "").trim(),
    primaryContact: String(item?.primaryContact || "").trim(),
    email: String(item?.email || "").trim(),
    phone: String(item?.phone || "").trim(),
    invitedRehearsal: isTruthyInvitationValue(item?.invitedRehearsal),
    invitedOpenHouse: isTruthyInvitationValue(item?.invitedOpenHouse),
    childrenCount: normalizeWholeNumber(item?.childrenCount),
    maxPlusOnes: normalizeWholeNumber(item?.maxPlusOnes),
    weddingRsvp: normalizeLookupAnswer(savedWeddingResponse),
    hasRecordedWeddingResponse: Boolean(savedWeddingResponse),
    rehearsalRsvp: normalizeLookupAnswer(item?.rehearsalRsvp || item?.savedRehearsalRsvp),
    openHouseRsvp: normalizeLookupAnswer(item?.openHouseRsvp || item?.savedOpenHouseRsvp),
    lookupContact: {
      name: String(item?.lookupContact?.name || "").trim(),
      email: String(item?.lookupContact?.email || "").trim(),
      phone: String(item?.lookupContact?.phone || "").trim()
    },
    savedRiverWalkInterest: String(item?.savedRiverWalkInterest || "").trim(),
    savedRiverWalkCount: normalizeWholeNumber(item?.savedRiverWalkCount),
    savedLodging: String(item?.savedLodging || "").trim(),
    savedAirportTransportation: String(item?.savedAirportTransportation || "").trim(),
    savedArrivalDetails: String(item?.savedArrivalDetails || "").trim(),
    savedDepartureDetails: String(item?.savedDepartureDetails || "").trim(),
    savedTravelHelpNote: String(item?.savedTravelHelpNote || "").trim(),
    savedEmail: String(item?.savedEmail || item?.email || "").trim(),
    savedMobile: String(item?.savedMobile || "").trim(),
    savedSmsOptedIn: isTruthyInvitationValue(item?.savedSmsOptedIn),
    savedComment: String(item?.savedComment || "").trim(),
    savedPlusOneCount: normalizeWholeNumber(item?.savedPlusOneCount),
    savedPlusOneName: String(item?.savedPlusOneName || "").trim(),
    savedChildrenCount: normalizeWholeNumber(item?.savedChildrenCount),
    savedChildrenNote: String(item?.savedChildrenNote || "").trim(),
    notes: String(item?.notes || "").trim(),
    lookupCode: String(item?.lookupCode || "").trim()
  };
}

function normalizeLookupMatch(item) {
  return {
    ...normalizeLookupGroup(item),
    members: Array.isArray(item?.members) ? item.members.map(normalizeLookupGuest) : []
  };
}

function renderGroupPicker(matches) {
  if (!rsvpGroupPicker || !rsvpGroupList) {
    return;
  }

  rsvpGroupList.innerHTML = matches.map((group) => `
    <button class="rsvp-group-button" type="button" data-rsvp-group="${escapeHtml(group.group)}">
      <strong>${escapeHtml(group.displayName || group.group)}</strong>
      <span>${escapeHtml(group.members.map((member) => member.name).join(", "))}</span>
    </button>
  `).join("");

  rsvpGroupList.querySelectorAll("[data-rsvp-group]").forEach((button) => {
    button.addEventListener("click", () => {
      const nextGroup = matches.find((group) => group.group === button.getAttribute("data-rsvp-group"));
      if (nextGroup) {
        selectRsvpGroup(nextGroup);
      }
    });
  });

  rsvpGroupPicker.hidden = false;
}

function hideGroupPicker() {
  if (rsvpGroupPicker) {
    rsvpGroupPicker.hidden = true;
  }
}

function selectRsvpGroup(group) {
  rsvpState.selectedGroup = group;
  const verifiedMember = group.members.find((member) =>
    member.firstName === rsvpState.lookupFirstName && member.lastName === rsvpState.lookupLastName
  );
  if (verifiedMember && hasAllowedTravelType(verifiedMember.type)) {
    storeTravelAccess(verifiedMember);
    revealTravelSectionIfAllowed(verifiedMember);
  }
  hideRsvpLookupCard();
  hideGroupPicker();
  renderRsvpEditor(group);
}

const RSVP_EXPIRED_MESSAGE = "The RSVP deadline has passed. If you'd like to discuss your attendance, please reach out to Hope, Caleb, or Belinda. We'd be happy to hear from you.";

function isRsvpExpired(group) {
  const member = group.members?.find((guest) =>
    guest.firstName === rsvpState.lookupFirstName && guest.lastName === rsvpState.lookupLastName
  );
  return normalizeLookupAnswer(member ? member.rsvp : group.weddingRsvp) !== "attending";
}

function renderRsvpEditor(group) {
  if (!rsvpEditor || !rsvpResponseForm || !rsvpMembers) {
    return;
  }

  const members = group.members || [];
  const maxPlusOnes = Number(group.maxPlusOnes || 0);
  const childAllowance = Number(group.childrenCount || 0);

  rsvpResponseForm.reset();
  rsvpResponseForm.elements.namedItem("group").value = group.group;
  rsvpResponseForm.elements.namedItem("lookupFirstName").value = rsvpState.lookupFirstName;
  rsvpResponseForm.elements.namedItem("lookupLastName").value = rsvpState.lookupLastName;
  const lookupMember = members.find((member) => (
    member.firstName === rsvpState.lookupFirstName
    && member.lastName === rsvpState.lookupLastName
  ));
  const lookupContact = group.lookupContact || lookupMember || {};
  if (rsvpWelcome) {
    const name = lookupContact.name || group.primaryContact || members[0]?.name || "there";
    rsvpWelcome.textContent = `Welcome, ${name}!`;
    rsvpWelcome.hidden = false;
  }
  if (rsvpContactName) {
    rsvpContactName.value = lookupContact.name || group.primaryContact || members[0]?.name || "";
  }
  if (rsvpEmail) {
    rsvpEmail.value = lookupContact.email || group.savedEmail || group.email || "";
  }
  const mobileField = rsvpResponseForm.elements.namedItem("mobile");
  if (mobileField instanceof HTMLInputElement) {
    mobileField.value = lookupContact.phone || group.savedMobile || group.phone || "";
  }
  const smsOptInField = rsvpResponseForm.elements.namedItem("smsOptIn");
  if (smsOptInField instanceof HTMLInputElement) {
    smsOptInField.checked = group.savedSmsOptedIn;
  }
  const commentField = rsvpResponseForm.elements.namedItem("comment");
  if (commentField instanceof HTMLTextAreaElement) {
    commentField.value = group.savedComment || "";
  }

  rsvpMembers.innerHTML = members.map((member) => `
    <article class="rsvp-member-card">
      <div class="rsvp-member-card__head">
        <strong>${escapeHtml(member.name)}</strong>
        <div class="rsvp-choice-pills">
          <label>
            <input type="radio" name="member-${escapeForId(member.name)}" value="attending" data-rsvp-member-select data-guest-name="${escapeHtml(member.name)}">
            <span>Attending dinner</span>
          </label>
          <label>
            <input type="radio" name="member-${escapeForId(member.name)}" value="not-attending" data-rsvp-member-select data-guest-name="${escapeHtml(member.name)}">
            <span>Not attending</span>
          </label>
        </div>
      </div>
    </article>
  `).join("");

  // Guest-sheet rows can contain a planning default before this invitation has
  // submitted an RSVP. Only restore member choices after the group has a
  // recorded wedding response; otherwise every guest must start unselected.
  const hasRecordedWeddingResponse = group.hasRecordedWeddingResponse;
  members.forEach((member) => {
    if (!hasRecordedWeddingResponse) {
      return;
    }

    const selectedValue = normalizeLookupAnswer(member.rsvp);
    if (!selectedValue) {
      return;
    }

    const selectedInput = rsvpResponseForm.querySelector(
      `[name="member-${escapeForId(member.name)}"][value="${selectedValue}"]`
    );
    if (selectedInput instanceof HTMLInputElement) {
      selectedInput.checked = true;
    }
  });

  if (group.invitedRehearsal) {
    rsvpRehearsalSection.hidden = false;
    rsvpResponseForm.elements.namedItem("rehearsalRsvp").value = group.rehearsalRsvp || "";
  } else {
    rsvpRehearsalSection.hidden = true;
    rsvpResponseForm.elements.namedItem("rehearsalRsvp").value = "";
  }

  if (group.invitedOpenHouse) {
    rsvpOpenHouseSection.hidden = false;
    rsvpResponseForm.elements.namedItem("openHouseRsvp").value = group.openHouseRsvp || "";
  } else {
    rsvpOpenHouseSection.hidden = true;
    rsvpResponseForm.elements.namedItem("openHouseRsvp").value = "";
  }

  if (rsvpOutOfTownSection) {
    // Show travel questions to groups that include an out-of-town invitee.
    const hasOutOfTownInvitee = members.some((member) => isOutOfTownGuest(member));
    const isWeddingPartyGroup = members.some((member) => isWeddingPartyGuest(member));
    const shouldShowTravelDetails = hasOutOfTownInvitee && !isWeddingPartyGroup;
    const hasAdditionalEventInvitation = group.invitedRehearsal || group.invitedOpenHouse;
    rsvpRiverWalkSection.hidden = !shouldShowTravelDetails;
    rsvpTravelDetails.hidden = !shouldShowTravelDetails;
    rsvpOutOfTownSection.hidden = !shouldShowTravelDetails && !hasAdditionalEventInvitation;
    if (rsvpOutOfTownGatheringsCopy) {
      rsvpOutOfTownGatheringsCopy.hidden = rsvpRehearsalSection.hidden && rsvpOpenHouseSection.hidden;
    }
    if (hasOutOfTownInvitee) {
      rsvpLodging.value = group.savedLodging || "";
      rsvpAirportTransportation.value = group.savedAirportTransportation || "";
      rsvpArrivalDetails.value = group.savedArrivalDetails || "";
      rsvpDepartureDetails.value = group.savedDepartureDetails || "";
      rsvpTravelHelpNote.value = group.savedTravelHelpNote || "";
    } else {
      rsvpLodging.value = "";
      rsvpAirportTransportation.value = "";
      rsvpArrivalDetails.value = "";
      rsvpDepartureDetails.value = "";
      rsvpTravelHelpNote.value = "";
    }
  }

  if (maxPlusOnes > 0) {
    rsvpPlusOneSection.hidden = false;
    rsvpPlusOneCopy.textContent = `Your invitation includes up to ${maxPlusOnes} plus-one${maxPlusOnes === 1 ? "" : "s"}.`;
    fillCountSelect(rsvpPlusOneCount, maxPlusOnes);
    rsvpPlusOneName.placeholder = maxPlusOnes === 1 ? "Optional" : "Optional names";
    rsvpPlusOneCount.value = String(Math.min(group.savedPlusOneCount || 0, maxPlusOnes));
    rsvpPlusOneName.value = group.savedPlusOneName || "";
  } else {
    rsvpPlusOneSection.hidden = true;
    fillCountSelect(rsvpPlusOneCount, 0);
    rsvpPlusOneName.value = "";
  }

  if (childAllowance > 0) {
    rsvpChildrenSection.hidden = false;
    fillCountSelect(rsvpChildrenCount, childAllowance);
    rsvpChildrenCount.value = String(Math.min(group.savedChildrenCount || 0, childAllowance));
    rsvpChildrenName.value = group.savedChildrenNote || "";
  } else {
    rsvpChildrenSection.hidden = true;
    fillCountSelect(rsvpChildrenCount, 0);
    rsvpChildrenName.value = "";
  }

  if (rsvpVolunteerSection) {
    rsvpVolunteerSection.hidden = !members.some((member) => isChurchMember(member));
  }

  const expired = isRsvpExpired(group);
  rsvpMembers.hidden = false;
  if (expired && rsvpVolunteerSection) rsvpVolunteerSection.hidden = true;
  const contactSection = rsvpEditor.querySelector(".rsvp-contact-section");
  if (contactSection) contactSection.hidden = expired;
  syncRsvpGuestExtrasLayout();

  const dinnerMessage = rsvpEditor.querySelector("[data-rsvp-dinner-message]");
  if (dinnerMessage) dinnerMessage.hidden = expired;
  const deadlineNotice = rsvpEditor.querySelector("[data-rsvp-deadline-notice]");
  if (deadlineNotice) {
    deadlineNotice.textContent = "If you’re unable to attend, please contact Hope, Caleb, or Belinda as soon as possible.";
    deadlineNotice.hidden = false;
  }
  rsvpResponseForm.querySelectorAll("input, select, textarea, button").forEach((control) => {
    if (control !== rsvpChangePartyButton) control.disabled = expired;
  });

  rsvpResponseForm.querySelectorAll("[data-rsvp-member-select], [data-rsvp-plus-one-section] input, [data-rsvp-plus-one-section] select, [data-rsvp-children-section] input, [data-rsvp-children-section] select").forEach((control) => {
    control.disabled = true;
  });

  setRsvpStatus(rsvpSubmitStatus, "", "");
  rsvpEditor.hidden = false;
  rsvpEditor.scrollIntoView({ behavior: "smooth", block: "start" });
}

function isChurchMember(member) {
  return String(member?.type || "")
    .split(/[,|/]/)
    .some((type) => type.trim().toLowerCase() === "church");
}

function isOutOfTownGuest(member) {
  return String(member?.type || "")
    .split(/[,|/]/)
    .some((type) => type.trim().toLowerCase() === "oot caylor");
}

function isWeddingPartyGuest(member) {
  return String(member?.type || "")
    .split(/[,|/]/)
    .some((type) => /wedding\s*party/.test(type.trim().toLowerCase()));
}

function hideRsvpEditor() {
  if (rsvpEditor) {
    rsvpEditor.hidden = true;
  }
}

function hideRsvpLookupCard() {
  if (rsvpLookupCard) {
    rsvpLookupCard.hidden = true;
  }
}

function showRsvpLookupCard() {
  if (rsvpLookupCard) {
    rsvpLookupCard.hidden = false;
  }
}

function syncRsvpGuestExtrasLayout() {
  if (!rsvpGuestExtras || !rsvpPlusOneSection || !rsvpChildrenSection) {
    return;
  }

  const showChildrenFullWidth = rsvpPlusOneSection.hidden && !rsvpChildrenSection.hidden;
  const showPlusOneFullWidth = !rsvpPlusOneSection.hidden && rsvpChildrenSection.hidden;
  rsvpGuestExtras.classList.toggle("rsvp-form-grid--children-full", showChildrenFullWidth);
  rsvpGuestExtras.classList.toggle("rsvp-form-grid--plus-one-full", showPlusOneFullWidth);
}

function fillCountSelect(select, maxCount) {
  if (!select) {
    return;
  }

  const safeMax = Math.max(0, Number(maxCount || 0));
  select.innerHTML = Array.from({ length: safeMax + 1 }, (_, index) => (
    `<option value="${index}">${index}</option>`
  )).join("");
}

function setRsvpStatus(element, message, tone = "success") {
  if (!element) {
    return;
  }

  element.textContent = message;
  if (tone) {
    element.dataset.tone = tone;
  } else {
    delete element.dataset.tone;
  }
}

function normalizeLookupAnswer(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) {
    return "";
  }

  if (["yes", "y", "attending", "accept", "accepted"].includes(normalized)) {
    return "attending";
  }

  if (["no", "n", "not attending", "declined", "decline"].includes(normalized)) {
    return "not-attending";
  }

  if (normalized === "partial") {
    return "";
  }

  return normalized;
}

function normalizeNamePart(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9'-]+/g, " ");
}

function extractFirstName(fullName) {
  return String(fullName || "").trim().split(/\s+/).filter(Boolean)[0] || "";
}

function extractLastName(fullName) {
  const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : "";
}

function normalizeWholeNumber(value) {
  const nextValue = Number(String(value || "").replace(/[^\d.-]/g, ""));
  if (!Number.isFinite(nextValue) || nextValue <= 0) {
    return 0;
  }

  return Math.floor(nextValue);
}

function isTruthyInvitationValue(value) {
  return ["yes", "true", "1", "attending"].includes(String(value || "").trim().toLowerCase());
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeForId(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
}
