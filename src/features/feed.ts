import {
  COMMENT_HEADERS,
  COMMENT_SHEET,
  GROUP_HEADERS,
  GROUPS_SHEET,
  GUESTS_SHEET,
  MEDIA_FOLDER_NAME,
  RSVP_HEADERS,
  RSVP_NOTIFICATION_EMAILS_PROPERTY_KEY,
  RSVP_SHEET,
  RSVP_TAB_SHEET,
  PLANNER_V2_TASKS_SHEET,
  PLANNER_V2_TASK_HEADERS,
  TABLE_NUMBER_SHEET
} from "../constants";
import { TABLES_SHEET } from "../constants";
import { prepareChallengePhotoOwner, recordChallengePhotoOwner } from "./challenge-photos";
import { getGuestSchedulePhoto } from "./planner-v2";
import { getGuestLodging, getGuestSchedule } from "./guest-schedule";
import { requirePlannerAccess, requireScriptEditorAccess } from "../auth";
import { ensureSheet, getCachedPublicRsvpLookupData, getSheetByName, invalidatePublicRsvpLookupCache, readDisplayRows, readRows, upsertRow, withSpreadsheetWriteLock } from "../util/sheets";

type PublicSubmissionParams = Record<string, string | undefined>;

function toStringRecord(source: Record<string, unknown> | undefined): PublicSubmissionParams {
  return Object.entries(source || {}).reduce((acc, [key, value]) => {
    acc[key] = value == null ? "" : String(value);
    return acc;
  }, {} as PublicSubmissionParams);
}

/**
 * The original RSVP sheet had six columns.  The group RSVP form later added
 * structured fields, but `ensureSheet` appends missing headers rather than
 * reordering old ones.  That made the new positional writes appear under the
 * old headers (for example, an attendee count showed as a comment).  Normalize
 * the header row once, retaining and repairing every existing response.
 */
function ensureRsvpSheet() {
  const sheet = ensureSheet(RSVP_SHEET, RSVP_HEADERS);
  const width = Math.max(sheet.getLastColumn(), RSVP_HEADERS.length);
  const headers = sheet.getRange(1, 1, 1, width).getValues()[0]
    .map((value) => String(value || "").trim());
  const hasLegacyOrder = headers.slice(0, 6).join("\u0000") === [
    "Submitted At", "Name", "Email", "Attending", "Guests", "Comment"
  ].join("\u0000");

  if (!hasLegacyOrder) {
    repairRsvpRowsForMovedHeaders(sheet, headers);
    return sheet;
  }

  const rows = sheet.getLastRow() > 1
    ? sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getValues()
    : [];
  const migratedRows = rows.map((row) => {
    // Structured group submissions were already written in the new field
    // order; only the header row was stale.  Legacy one-person RSVPs need a
    // blank Form Type inserted before their original Name field.
    if (String(row[1] || "").trim().toLowerCase() === "group-rsvp") {
      return row.slice(0, RSVP_HEADERS.length);
    }

    return [
      row[0] || "",
      "rsvp",
      row[1] || "",
      row[2] || "",
      row[3] || "",
      row[4] || "",
      row[5] || "",
      ...Array(Math.max(RSVP_HEADERS.length - 7, 0)).fill("")
    ];
  });

  sheet.getRange(1, 1, 1, RSVP_HEADERS.length).setValues([RSVP_HEADERS]);
  if (migratedRows.length) {
    sheet.getRange(2, 1, migratedRows.length, RSVP_HEADERS.length).setValues(migratedRows);
  }

  return sheet;
}

/**
 * RSVP fields are named, so organizers may rearrange columns. Earlier
 * versions appended a fixed array; repair only rows that clearly have that
 * old fixed order (timestamp, form type) after a header move.
 */
function repairRsvpRowsForMovedHeaders(sheet: GoogleAppsScript.Spreadsheet.Sheet, headers: string[]) {
  const submittedAtColumn = headers.indexOf("Submitted At");
  if (submittedAtColumn < 0 || submittedAtColumn === 0 || sheet.getLastRow() < 2) {
    return;
  }

  const width = headers.length;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getValues();
  let changed = false;
  const repaired = rows.map((row) => {
    const wasWrittenInFixedOrder = isRsvpTimestamp(row[0])
      && ["rsvp", "group-rsvp"].includes(String(row[1] || "").trim().toLowerCase())
      && !isRsvpTimestamp(row[submittedAtColumn]);
    if (!wasWrittenInFixedOrder) return row;

    changed = true;
    const fixedOrderValues = new Map(RSVP_HEADERS.map((header, index) => [header, row[index] || ""]));
    return headers.map((header, index) => fixedOrderValues.has(header) ? fixedOrderValues.get(header) : row[index] || "");
  });

  if (changed) {
    sheet.getRange(2, 1, repaired.length, width).setValues(repaired);
  }
}

function isRsvpTimestamp(value: unknown) {
  return /^\d{4}-\d{2}-\d{2}T/.test(String(value || "").trim());
}

function appendRsvpRecord(values: Record<string, string>) {
  const sheet = ensureRsvpSheet();
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map((header) => String(header || "").trim());
  sheet.appendRow(headers.map((header) => (
    header === "Arrival Details" || header === "Departure Details"
      ? asLiteralSheetText(values[header])
      : values[header] || ""
  )));
}

// Sheets otherwise recognizes entries such as "Jan 6" as dates. These RSVP
// fields are free-form travel notes, so keep the guest's entry as literal text.
function asLiteralSheetText(value: string | undefined) {
  const text = String(value || "").trim();
  return text ? `'${text}` : "";
}

export function listPublicFeed() {
  ensureRsvpSheet();
  ensureSheet(COMMENT_SHEET, COMMENT_HEADERS);

  const responses = readDisplayRows(RSVP_SHEET)
    .filter((row) => String(row.Name || row.Attending || row.Comment || "").trim())
    .map((row) => ({
      submittedAt: String(row["Submitted At"] || ""),
      name: String(row.Name || ""),
      attending: String(row.Attending || ""),
      guests: String(row.Guests || ""),
      comment: String(row.Comment || "")
    }))
    .reverse();

  const notes = readRows(COMMENT_SHEET)
    .filter((row) => String(row.Name || row.Comment || row["Media Url"] || "").trim())
    .map((row) => ({
      name: String(row.Name || ""),
      comment: String(row.Comment || ""),
      mediaUrl: String(row["Media Url"] || ""),
      mediaType: String(row["Media Type"] || ""),
      mediaName: String(row["Media Name"] || "")
    }))
    .reverse();

  return {
    responses,
    notes
  };
}

/** Full planner views use authenticated RPC, never the public JSONP feed. */
export function listPlannerDashboardFeed() {
  requirePlannerAccess();
  ensureRsvpSheet();

  return {
    responses: readDisplayRows(RSVP_SHEET)
      .filter((row) => String(row.Name || row.Attending || row.Comment || "").trim())
      .map((row) => ({
        submittedAt: String(row["Submitted At"] || ""),
        formType: String(row["Form Type"] || ""),
        name: String(row.Name || ""),
        email: String(row.Email || ""),
        attending: String(row.Attending || ""),
        guests: String(row.Guests || ""),
        comment: String(row.Comment || ""),
        group: String(row.Group || ""),
        groupMembers: String(row["Group Members"] || ""),
        weddingRsvpSummary: String(row["Wedding RSVP Summary"] || ""),
        rehearsalRsvp: String(row["Rehearsal RSVP"] || ""),
        openHouseRsvp: String(row["Open House RSVP"] || ""),
        plusOneCount: String(row["Plus One Count"] || ""),
        plusOneName: String(row["Plus One Name"] || ""),
        childrenCount: String(row["Children Count"] || ""),
        childrenNote: String(row["Children Note"] || ""),
        mobile: String(row.Mobile || ""),
        smsOptedIn: String(row["SMS Opted In"] || ""),
        smsConsentRecordedAt: String(row["SMS Consent Recorded At"] || ""),
        lodging: String(row.Lodging || ""),
        airportTransportation: String(row["Airport Transportation"] || ""),
        arrivalDetails: String(row["Arrival Details"] || ""),
        departureDetails: String(row["Departure Details"] || ""),
        travelHelpNote: String(row["Travel Help Note"] || ""),
        volunteerRoles: String(row["Volunteer Roles"] || ""),
        riverWalkInterest: String(row["River Walk Interest"] || ""),
        riverWalkCount: String(row["River Walk Count"] || "")
      }))
      .reverse(),
    guests: readPlannerGuestRows()
  };
}

/** Records an administrator's RSVP correction as a new history entry. */
export function savePlannerRsvpCorrection(rawParams: Record<string, unknown> | undefined) {
  requirePlannerAccess();
  const data = toStringRecord(rawParams);
  return saveGroupRsvpSubmission({
    ...data,
    formType: "group-rsvp",
    submittedAt: new Date().toISOString()
  }, { sendNotification: false });
}

export function lookupPublicRsvpGroups(firstNameRaw: string | undefined, lastNameRaw: string | undefined) {
  const firstName = normalizeLookupNamePart(firstNameRaw || "");
  const lastName = normalizeLookupNamePart(lastNameRaw || "");

  if (!firstName || !lastName) {
    return { matches: [] };
  }

  const guests = readPublicGuestLookupRows().map((guest) => ({
    ...guest,
    firstName: normalizeLookupNamePart(guest.firstName || extractFirstName(guest.name || "")),
    lastName: normalizeLookupNamePart(guest.lastName || extractLastName(guest.name || ""))
  }));
  const groups = readPublicGroupLookupRows();
  const matches = buildLookupMatchesForName(firstName, lastName, guests, groups);

  return { matches };
}

/** Exact individual lookup only: household/name fallbacks must not grant event access. */
export function lookupPublicGuestSchedule(firstNameRaw?: string, lastNameRaw?: string) {
  const firstName = normalizeLookupNamePart(firstNameRaw || "");
  const lastName = normalizeLookupNamePart(lastNameRaw || "");
  if (!firstName || !lastName) return { people: [] };
  const guests = readPublicGuestLookupRows().filter((guest) =>
    normalizeLookupNamePart(guest.firstName || extractFirstName(guest.name)) === firstName
    && normalizeLookupNamePart(guest.lastName || extractLastName(guest.name)) === lastName
  );
  // Read seating only for the matched person; keep it out of the RSVP snapshot.
  const seating = guests.length ? readPlannerGuestRows() : [];
  return { people: guests.map((guest) => ({
    name: guest.name,
    canViewTasks: guest.type.split(",").some((type) => /^(wedding party|bridesmaids|groomsmen|coordinators?|parents|family(?:\s+.*)?)$/i.test(type.trim())),
    canCompleteTasks: guest.type.split(",").some((type) => type.trim().toLowerCase() === "coordinator"),
    group: guest.group,
    lodging: getGuestLodging(guest),
    table: seating.find((row) => row.__rowNumber === guest.rowNumber)?.["Table Number"] || "",
    allEvents: getGuestSchedule(guest, true, readPublicGuestLookupRows()),
    events: getGuestSchedule(guest, false, readPublicGuestLookupRows())
  })) };
}

/** Authenticated snapshot consumed only by the Cloudflare Worker. */
export function getPublicRsvpLookupSnapshot(tokenRaw: string | undefined) {
  const expectedToken = PropertiesService.getScriptProperties().getProperty("PUBLIC_RSVP_LOOKUP_SYNC_TOKEN") || "";
  if (!expectedToken || !tokenRaw || tokenRaw !== expectedToken) {
    throw new Error("Not authorized to read the RSVP lookup snapshot.");
  }
  // Match the same normalized guest fields used by the live lookup path. The
  // snapshot matcher compares these fields directly against normalized names.
  const guests = readPublicGuestLookupRows().map((guest) => ({
    ...guest,
    firstName: normalizeLookupNamePart(guest.firstName || extractFirstName(guest.name || "")),
    lastName: normalizeLookupNamePart(guest.lastName || extractLastName(guest.name || ""))
  }));
  const groups = readPublicGroupLookupRows();
  const byName: Record<string, unknown[]> = {};
  const byLastName: Record<string, unknown[]> = {};
  const guestNames = new Set<string>();
  const lastNames = new Set<string>();
  guests.forEach((guest) => {
    const firstName = normalizeLookupNamePart(guest.firstName || extractFirstName(guest.name || ""));
    const lastName = normalizeLookupNamePart(guest.lastName || extractLastName(guest.name || "")).trim();
    if (!guest.group || !lastName) return;
    lastNames.add(lastName);
    if (firstName) guestNames.add(`${firstName.trim()}|${lastName}`);
  });
  guestNames.forEach((key) => {
    const [firstName, lastName] = key.split("|");
    byName[key] = buildLookupMatchesForName(firstName, lastName, guests, groups);
  });
  lastNames.forEach((lastName) => {
    byLastName[lastName] = buildLookupMatchesForName("__fallback__", lastName, guests, groups);
  });
  return { ok: true, byName, byLastName };
}

export function savePublicSubmission(rawParams: Record<string, unknown> | undefined) {
  // A public RSVP can update Guests, Groups, and the history sheet. Keep that
  // whole sequence together so simultaneous submissions cannot interleave.
  return withSpreadsheetWriteLock(() => savePublicSubmissionLocked(rawParams));
}

function savePublicSubmissionLocked(rawParams: Record<string, unknown> | undefined) {
  const data = toStringRecord(rawParams);

  if (isGroupRsvpSubmission(data)) {
    return saveGroupRsvpSubmission(data);
  }

  if (isCommentSubmission(data)) {
    if (String(data.comment || "").startsWith("Wedding Challenges / New-Friend Photo / ")) {
      data.name = requireChallengeUploadGuest(data.name).name;
    }
    const photoOwner = prepareChallengePhotoOwner(data);
    const sheet = ensureSheet(COMMENT_SHEET, COMMENT_HEADERS);
    sheet.appendRow([
      data.submittedAt || new Date().toISOString(),
      data.name || "",
      data.comment || "",
      "",
      data.mediaType || "",
      data.mediaName || "",
      ""
    ]);

    const row = sheet.getLastRow();
    SpreadsheetApp.flush();

    const media = saveMediaFile(data);
    if (photoOwner) {
      if (!media.url) throw new Error(media.error || "The photo could not be saved.");
      recordChallengePhotoOwner(photoOwner, media.url);
    }
    sheet.getRange(row, 4, 1, 4).setValues([[
      media.url || "",
      media.type || data.mediaType || "",
      media.name || data.mediaName || "",
      media.error || ""
    ]]);
  } else {
    const submittedAt = data.submittedAt || new Date().toISOString();
    appendRsvpRecord({
      "Submitted At": submittedAt,
      "Form Type": data.formType || "rsvp",
      Name: data.name || "",
      Email: data.email || "",
      Attending: data.attending || "",
      Guests: data.guests || "",
      Comment: data.comment || ""
    });

    sendRsvpNotification({
      submittedAt,
      name: data.name || "",
      email: data.email || "",
      attending: data.attending || "",
      guests: data.guests || "",
      comment: data.comment || ""
    });
  }

  return { ok: true };
}

export function syncGuestSummarySheets() {
  requirePlannerAccess();
  const guestsSheet = getSheetByName(GUESTS_SHEET);

  if (!guestsSheet || guestsSheet.getLastRow() < 2) {
    ensureSheet(RSVP_TAB_SHEET, ["Name", "RSVP", "Plus 1 RSVP"]);
    ensureSheet(TABLE_NUMBER_SHEET, ["Name", "Table Number"]);

    return {
      ok: true,
      guestRowCount: 0,
      rsvpRowCount: 0,
      tableNumberRowCount: 0,
      matchedHeaders: {}
    };
  }

  const values = guestsSheet.getDataRange().getDisplayValues();
  const headers = values[0].map((header) => String(header || "").trim());
  const rows = values
    .slice(1)
    .filter((row) => row.some((value) => String(value || "").trim()));

  const nameIndex = findHeaderIndex(headers, [
    /^name$/i,
    /guest\s*name/i,
    /full\s*name/i
  ]);
  const rsvpIndex = findHeaderIndex(headers, [
    /^rsvp$/i,
    /^attending$/i,
    /attendance/i,
    /response/i
  ], ["plus 1"]);
  const plusOneIndex = findHeaderIndex(headers, [
    /plus\s*1.*rsvp/i,
    /rsvp.*plus\s*1/i,
    /plus\s*one.*rsvp/i,
    /^plus\s*1$/i
  ]);
  const tableNumberIndex = findHeaderIndex(headers, [
    /^table\s*number$/i,
    /^table\s*#$/i,
    /^table$/i,
    /table\s*(assignment|assigned)/i
  ]);

  const rsvpRows = rows
    .map((row) => ([
      getCell(row, nameIndex),
      getCell(row, rsvpIndex),
      getCell(row, plusOneIndex)
    ]))
    .filter((row) => row.some((value) => value));

  const tableRows = rows
    .map((row) => ([
      getCell(row, nameIndex),
      getCell(row, tableNumberIndex)
    ]))
    .filter((row) => row.some((value) => value));

  overwriteSheet(RSVP_TAB_SHEET, ["Name", "RSVP", "Plus 1 RSVP"], rsvpRows);
  overwriteSheet(TABLE_NUMBER_SHEET, ["Name", "Table Number"], tableRows);

  return {
    ok: true,
    guestRowCount: rows.length,
    rsvpRowCount: rsvpRows.length,
    tableNumberRowCount: tableRows.length,
    matchedHeaders: {
      name: headers[nameIndex] || "",
      rsvp: headers[rsvpIndex] || "",
      plusOneRsvp: headers[plusOneIndex] || "",
      tableNumber: headers[tableNumberIndex] || ""
    }
  };
}

export function syncGroupsSheet() {
  requirePlannerAccess();
  return syncGroupsSheetInternal();
}

export function syncGroupsSheetForEditor() {
  requireScriptEditorAccess();
  return syncGroupsSheetInternal();
}

function syncGroupsSheetInternal() {
  const guestsSheet = getSheetByName(GUESTS_SHEET);

  if (!guestsSheet || guestsSheet.getLastRow() < 2) {
    ensureSheet(GROUPS_SHEET, GROUP_HEADERS);
    overwriteSheet(GROUPS_SHEET, GROUP_HEADERS, []);
    invalidatePublicRsvpLookupCache();
    return {
      ok: true,
      guestRowCount: 0,
      groupRowCount: 0
    };
  }

  const values = guestsSheet.getDataRange().getDisplayValues();
  const headers = values[0].map((header) => String(header || "").trim());
  const rows = values
    .slice(1)
    .filter((row) => row.some((value) => String(value || "").trim()));

  const groupIndex = findHeaderIndex(headers, [/^group$/i, /group\s*(name|id)/i]);
  if (groupIndex < 0) {
    throw new Error("Guests sheet is missing the Group column.");
  }

  const nameIndex = findHeaderIndex(headers, [/^wedding\s*guest$/i, /^name$/i, /guest\s*name/i, /full\s*name/i]);
  const emailIndex = findHeaderIndex(headers, [/^email$/i, /e-?mail/i]);
  const phoneIndex = findHeaderIndex(headers, [/^phone/i, /cell/i, /mobile/i]);
  const typeIndex = findHeaderIndex(headers, [/^type$/i, /guest\s*type/i]);
  const plusOneIndex = findHeaderIndex(headers, [/^#\s*of\s*plu/i, /plus\s*one/i], ["rsvp"]);
  const childrenIndex = findHeaderIndex(headers, [/^#\s*children$/i, /^#\s*o$/i, /^#\s*of\s*(chi|kid)/i, /children/i], ["policy"]);

  const groups = new Map<string, {
    groupName: string;
    displayName: string;
    primaryContact: string;
    email: string;
    phone: string;
    invitedRehearsal: boolean;
    invitedOpenHouse: boolean;
    childrenCount: number;
    maxPlusOnes: number;
  }>();

  rows.forEach((row) => {
    const rawGroup = getCell(row, groupIndex);
    if (!rawGroup) {
      return;
    }

    const name = getCell(row, nameIndex);
    const email = getCell(row, emailIndex);
    const phone = getCell(row, phoneIndex);
    const type = getCell(row, typeIndex);
    const plusOneCount = normalizeWholeNumber(getCell(row, plusOneIndex));
    const childrenCount = normalizeWholeNumber(getCell(row, childrenIndex));
    const existing = groups.get(rawGroup);

    if (!existing) {
      groups.set(rawGroup, {
        groupName: rawGroup,
        displayName: buildDisplayName(rawGroup, name),
        primaryContact: name,
        email,
        phone,
        invitedRehearsal: isSpecialEventInviteType(type),
        invitedOpenHouse: isSpecialEventInviteType(type),
        childrenCount,
        maxPlusOnes: plusOneCount
      });
      return;
    }

    if (!existing.primaryContact && name) {
      existing.primaryContact = name;
    }
    if (!existing.email && email) {
      existing.email = email;
    }
    if (!existing.phone && phone) {
      existing.phone = phone;
    }
    if ((!existing.displayName || existing.displayName === existing.groupName) && name) {
      existing.displayName = buildDisplayName(rawGroup, name);
    }

    existing.invitedRehearsal = existing.invitedRehearsal || isSpecialEventInviteType(type);
    existing.invitedOpenHouse = existing.invitedOpenHouse || isSpecialEventInviteType(type);
    existing.childrenCount += childrenCount;
    existing.maxPlusOnes += plusOneCount;
  });

  const now = new Date().toISOString();
  const groupRows = Array.from(groups.values())
    .sort((a, b) => a.groupName.localeCompare(b.groupName))
    .map((group) => ([
      group.groupName,
      group.displayName,
      group.primaryContact,
      group.email,
      group.phone,
      group.invitedRehearsal ? "Yes" : "No",
      group.invitedOpenHouse ? "Yes" : "No",
      String(group.childrenCount),
      String(group.maxPlusOnes),
      buildLookupCode(group.groupName),
      "Pending",
      group.invitedRehearsal ? "Pending" : "",
      group.invitedOpenHouse ? "Pending" : "",
      "",
      now
    ]));

  overwriteSheet(GROUPS_SHEET, GROUP_HEADERS, groupRows);
  invalidatePublicRsvpLookupCache();

  return {
    ok: true,
    guestRowCount: rows.length,
    groupRowCount: groupRows.length
  };
}

type ParsedGroupRsvpSubmission = {
  submittedAt: string;
  groupName: string;
  lookupGuestFirstName: string;
  lookupGuestLastName: string;
  contactName: string;
  email: string;
  weddingSelections: Record<string, string>;
  weddingAttendingCount: number;
  plusOneCount: number;
  plusOneName: string;
  childrenCount: number;
  childrenNote: string;
  mobile: string;
  smsOptedIn: boolean;
  smsConsentRecordedAt: string;
  lodging: string;
  airportTransportation: string;
  arrivalDetails: string;
  departureDetails: string;
  travelHelpNote: string;
  volunteerRoles: string[];
  riverWalkInterest: string;
  riverWalkCount: number;
  rehearsalRsvp: string;
  openHouseRsvp: string;
  comment: string;
};

function isGroupRsvpSubmission(data: PublicSubmissionParams) {
  return String(data.formType || "").trim().toLowerCase() === "group-rsvp";
}

function saveGroupRsvpSubmission(data: PublicSubmissionParams, options: { sendNotification?: boolean } = {}) {
  const submission = parseGroupRsvpSubmission(data);
  const guestsSheet = getSheetByName(GUESTS_SHEET);
  const groupsSheet = ensureSheet(GROUPS_SHEET, GROUP_HEADERS);

  if (!guestsSheet || guestsSheet.getLastRow() < 2) {
    throw new Error("Guests sheet not found.");
  }

  if (!groupsSheet || groupsSheet.getLastRow() < 2) {
    throw new Error("Groups sheet not found.");
  }

  validateGroupRsvpSubmission(groupsSheet, submission);
  const guestResult = updateGuestRowsForGroupRsvp(guestsSheet, submission);
  // The person who found this invitation is the RSVP contact. Preserve the
  // canonical guest-sheet name rather than a typed approximation.
  submission.contactName = guestResult.lookupGuestName || submission.contactName;
  const groupResult = updateGroupRowForRsvp(groupsSheet, submission, guestResult);
  appendStructuredRsvpRow(submission, guestResult);
  invalidatePublicRsvpLookupCache();
  if (options.sendNotification !== false) {
    sendRsvpNotification({
      submittedAt: submission.submittedAt,
      name: submission.contactName || submission.groupName,
      email: submission.email,
      attending: groupResult.weddingRsvpSummary,
      guests: String(guestResult.weddingAttendingCount + submission.plusOneCount + submission.childrenCount),
      comment: buildGroupRsvpNotificationComment(submission, guestResult),
      group: submission.groupName,
      rehearsalRsvp: submission.rehearsalRsvp,
      openHouseRsvp: submission.openHouseRsvp
    });
  }

  return {
    ok: true,
    group: submission.groupName,
    weddingAttendingCount: guestResult.weddingAttendingCount,
    plusOneCount: submission.plusOneCount,
    childrenCount: submission.childrenCount
  };
}

function validateGroupRsvpSubmission(
  groupsSheet: GoogleAppsScript.Spreadsheet.Sheet,
  submission: ParsedGroupRsvpSubmission
) {
  const values = groupsSheet.getDataRange().getDisplayValues();
  const headers = values[0].map((header) => String(header || "").trim());
  const groupIndex = findHeaderIndex(headers, [/^group$/i, /group\s*(name|id)/i]);
  const childrenIndex = findHeaderIndex(headers, [/^#\s*(of\s*)?(children|child|kids?)$/i, /^children$/i, /children\s*count/i]);
  const rehearsalInviteIndex = findHeaderIndex(headers, [/^invited\s*rehearsal$/i]);
  const openHouseInviteIndex = findHeaderIndex(headers, [/^invited\s*open\s*house$/i]);
  const targetRow = values.find((row, index) => index > 0 && getCell(row, groupIndex) === submission.groupName);

  if (groupIndex < 0 || !targetRow) {
    throw new Error("Could not find that invitation group.");
  }

  const childrenAllowed = normalizeWholeNumber(getCell(targetRow, childrenIndex));
  if (submission.childrenCount > childrenAllowed) {
    throw new Error("The children count exceeds this invitation's allowance.");
  }

  if (submission.rehearsalRsvp && !isAffirmative(getCell(targetRow, rehearsalInviteIndex))) {
    throw new Error("This invitation does not include the rehearsal dinner.");
  }

  if (submission.openHouseRsvp && !isAffirmative(getCell(targetRow, openHouseInviteIndex))) {
    throw new Error("This invitation does not include the open house.");
  }
}

function isAffirmative(value: string) {
  return ["yes", "y", "true", "1", "invited"].includes(String(value || "").trim().toLowerCase());
}

function parseGroupRsvpSubmission(data: PublicSubmissionParams): ParsedGroupRsvpSubmission {
  const groupName = String(data.group || "").trim();
  if (!groupName) {
    throw new Error("Missing group name.");
  }

  const weddingSelections = parseJsonRecord(data.weddingSelections);
  if (!Object.keys(weddingSelections).length) {
    throw new Error("Please choose a wedding response for each guest.");
  }

  if (Object.values(weddingSelections).some((value) => !["attending", "not-attending"].includes(normalizeRsvpAnswer(value)))) {
    throw new Error("Wedding responses must be attending or not attending.");
  }

  const weddingAttendingCount = Object.values(weddingSelections).filter((value) => normalizeRsvpAnswer(value) === "attending").length;
  const mobile = String(data.mobile || "").trim();
  const smsOptedIn = String(data.smsOptIn || "").trim().toLowerCase() === "yes";

  if (smsOptedIn && !mobile) {
    throw new Error("A mobile number is required when text-message updates are selected.");
  }

  return {
    submittedAt: String(data.submittedAt || new Date().toISOString()).trim(),
    groupName,
    lookupGuestFirstName: String(data.lookupFirstName || "").trim(),
    lookupGuestLastName: String(data.lookupLastName || "").trim(),
    contactName: String(data.contactName || "").trim(),
    email: String(data.email || "").trim(),
    weddingSelections,
    weddingAttendingCount,
    plusOneCount: normalizeWholeNumber(String(data.plusOneCount || "")),
    plusOneName: String(data.plusOneName || "").trim(),
    childrenCount: normalizeWholeNumber(String(data.childrenCount || "")),
    childrenNote: String(data.childrenNote || "").trim(),
    mobile,
    smsOptedIn,
    smsConsentRecordedAt: smsOptedIn
      ? String(data.submittedAt || new Date().toISOString()).trim()
      : "",
    lodging: String(data.lodging || "").trim(),
    airportTransportation: String(data.airportTransportation || "").trim(),
    arrivalDetails: String(data.arrivalDetails || "").trim(),
    departureDetails: String(data.departureDetails || "").trim(),
    travelHelpNote: String(data.travelHelpNote || "").trim(),
    volunteerRoles: parseVolunteerRoles(data.volunteerRoles),
    riverWalkInterest: normalizeRiverWalkInterest(data.riverWalkInterest),
    riverWalkCount: normalizeWholeNumber(String(data.riverWalkCount || "")),
    rehearsalRsvp: normalizeRsvpAnswer(String(data.rehearsalRsvp || "")),
    openHouseRsvp: normalizeRsvpAnswer(String(data.openHouseRsvp || "")),
    comment: String(data.comment || "").trim()
  };
}

function parseJsonRecord(rawValue: string | undefined) {
  const raw = String(rawValue || "").trim();
  if (!raw) {
    return {} as Record<string, string>;
  }

  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.entries(parsed).reduce((acc, [key, value]) => {
      const normalizedKey = String(key || "").trim();
      if (!normalizedKey) {
        return acc;
      }

      acc[normalizedKey] = String(value || "").trim();
      return acc;
    }, {} as Record<string, string>);
  } catch (_) {
    throw new Error("Wedding selections could not be read.");
  }
}

function parseVolunteerRoles(rawValue: string | undefined) {
  const raw = String(rawValue || "").trim();
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(new Set(parsed.map((value) => String(value || "").trim()).filter(Boolean)));
  } catch (_) {
    // This also supports simple values added through a spreadsheet import.
    return Array.from(new Set(raw.split("|").map((value) => value.trim()).filter(Boolean)));
  }
}

function updateGuestRowsForGroupRsvp(
  guestsSheet: GoogleAppsScript.Spreadsheet.Sheet,
  submission: ParsedGroupRsvpSubmission
) {
  const contactColumns = ensureGuestRsvpContactColumns(guestsSheet);
  const values = guestsSheet.getDataRange().getDisplayValues();
  const headers = values[0].map((header) => String(header || "").trim());
  const rows = values.slice(1);

  const groupIndex = findHeaderIndex(headers, [/^group$/i, /group\s*(name|id)/i]);
  const nameIndex = findHeaderIndex(headers, [/^wedding\s*guest$/i, /^name$/i, /guest\s*name/i, /full\s*name/i]);
  const lastNameIndex = findHeaderIndex(headers, [/^last\s*name$/i]);
  const rsvpIndex = findHeaderIndex(headers, [/^rsvp$/i, /^attending$/i, /attendance/i, /response/i], ["plus 1"]);
  const plusAllowedIndex = findHeaderIndex(headers, [/^#\s*of\s*plu/i, /plus\s*one/i], ["rsvp"]);
  const plusRsvpIndex = findHeaderIndex(headers, [/plus\s*1.*rsvp/i, /rsvp.*plus\s*1/i, /plus\s*one.*rsvp/i, /^plus\s*1$/i]);

  if (groupIndex < 0 || nameIndex < 0 || rsvpIndex < 0) {
    throw new Error("Guests sheet is missing Group, Wedding Guest, or RSVP columns.");
  }

  const groupRows = rows.filter((row) => getCell(row, groupIndex) === submission.groupName);
  const guestNames = groupRows.map((row) => getCell(row, nameIndex)).filter(Boolean);
  const submittedGuestNames = Object.keys(submission.weddingSelections);
  const unknownGuest = submittedGuestNames.find((name) => !guestNames.includes(name));
  if (unknownGuest || submittedGuestNames.length !== guestNames.length) {
    throw new Error("The RSVP does not match the guests on this invitation.");
  }

  const maxPlusOnes = groupRows.reduce((total, row) => total + normalizeWholeNumber(getCell(row, plusAllowedIndex)), 0);
  if (submission.plusOneCount > maxPlusOnes) {
    throw new Error("The plus-one count exceeds this invitation's allowance.");
  }

  let remainingPlusOnes = submission.plusOneCount;
  let weddingAttendingCount = 0;
  let matchedGuestCount = 0;
  let lookupGuestName = "";

  rows.forEach((row, rowIndex) => {
    if (getCell(row, groupIndex) !== submission.groupName) {
      return;
    }

    const rowNumber = rowIndex + 2;
    const guestName = getCell(row, nameIndex);
    matchedGuestCount += 1;
    const selectedAnswer = normalizeRsvpAnswer(submission.weddingSelections[guestName] || "");
    const guestRsvpValue = selectedAnswer === "attending"
      ? "Attending"
      : selectedAnswer === "not-attending"
        ? "Not Attending"
        : "Pending";

    guestsSheet.getRange(rowNumber, rsvpIndex + 1).setValue(guestRsvpValue);

    const guestFirstName = normalizeLookupNamePart(extractFirstName(guestName));
    const guestLastName = normalizeLookupNamePart(getCell(row, lastNameIndex) || extractLastName(guestName));
    const isLookupGuest = guestFirstName === normalizeLookupNamePart(submission.lookupGuestFirstName)
      && guestLastName === normalizeLookupNamePart(submission.lookupGuestLastName);
    if (isLookupGuest) {
      lookupGuestName = guestName;
      if (submission.email) {
        guestsSheet.getRange(rowNumber, contactColumns.email + 1).setValue(submission.email);
      }
      if (submission.mobile) {
        guestsSheet.getRange(rowNumber, contactColumns.phone + 1).setValue(submission.mobile);
      }
      guestsSheet.getRange(rowNumber, contactColumns.smsOptedIn + 1).setValue(submission.smsOptedIn ? "TRUE" : "FALSE");
      guestsSheet.getRange(rowNumber, contactColumns.smsConsentRecordedAt + 1).setValue(
        submission.smsOptedIn ? submission.smsConsentRecordedAt : ""
      );
    }

    if (selectedAnswer === "attending") {
      weddingAttendingCount += 1;
    }

    if (plusRsvpIndex >= 0 && plusAllowedIndex >= 0) {
      const allowedPlusOnes = normalizeWholeNumber(getCell(row, plusAllowedIndex));
      if (allowedPlusOnes > 0) {
        const assignedPlusOnes = Math.min(remainingPlusOnes, allowedPlusOnes);
        const plusRsvpValue = assignedPlusOnes > 0 ? "Attending" : "No Plus 1";
        guestsSheet.getRange(rowNumber, plusRsvpIndex + 1).setValue(plusRsvpValue);
        remainingPlusOnes -= assignedPlusOnes;
      } else {
        guestsSheet.getRange(rowNumber, plusRsvpIndex + 1).setValue("No Plus 1");
      }
    }
  });

  if (!matchedGuestCount) {
    throw new Error("Could not find that group in the Guests sheet.");
  }

  if (!lookupGuestName) {
    throw new Error("Could not find the guest who looked up this invitation.");
  }

  return {
    weddingAttendingCount,
    matchedGuestCount,
    lookupGuestName
  };
}

function ensureGuestRsvpContactColumns(sheet: GoogleAppsScript.Spreadsheet.Sheet) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0]
    .map((value) => String(value || "").trim());
  const requiredHeaders = ["Email", "Phone Number", "SMS Opted In", "SMS Consent Recorded At"];

  requiredHeaders.forEach((header) => {
    if (headers.some((existing) => existing.toLowerCase() === header.toLowerCase())) {
      return;
    }
    const column = sheet.getLastColumn() + 1;
    sheet.getRange(1, column).setValue(header);
    headers.push(header);
  });

  const index = (header: string) => headers.findIndex((existing) => existing.toLowerCase() === header.toLowerCase());
  return {
    email: index("Email"),
    phone: index("Phone Number"),
    smsOptedIn: index("SMS Opted In"),
    smsConsentRecordedAt: index("SMS Consent Recorded At")
  };
}

function updateGroupRowForRsvp(
  groupsSheet: GoogleAppsScript.Spreadsheet.Sheet,
  submission: ParsedGroupRsvpSubmission,
  guestResult: { weddingAttendingCount: number; matchedGuestCount: number }
) {
  const values = groupsSheet.getDataRange().getDisplayValues();
  const headers = values[0].map((header) => String(header || "").trim());
  const groupIndex = findHeaderIndex(headers, [/^group$/i, /group\s*(name|id)/i]);
  const weddingRsvpIndex = findHeaderIndex(headers, [/^wedding\s*rsvp$/i, /^rsvp$/i]);
  const rehearsalRsvpIndex = findHeaderIndex(headers, [/^rehearsal\s*rsvp$/i]);
  const openHouseRsvpIndex = findHeaderIndex(headers, [/^open\s*house\s*rsvp$/i]);
  const notesIndex = findHeaderIndex(headers, [/^notes$/i, /comment/i]);
  const updatedIndex = findHeaderIndex(headers, [/^last\s*updated$/i, /^updated/i]);
  const emailIndex = findHeaderIndex(headers, [/^email$/i, /e-?mail/i]);

  if (groupIndex < 0 || weddingRsvpIndex < 0) {
    throw new Error("Groups sheet is missing Group or Wedding RSVP columns.");
  }

  const targetRowIndex = values.findIndex((row, index) => index > 0 && getCell(row, groupIndex) === submission.groupName);
  if (targetRowIndex < 0) {
    throw new Error("Could not find that group in the Groups sheet.");
  }

  const rowNumber = targetRowIndex + 1;
  const weddingRsvpSummary = guestResult.weddingAttendingCount === 0
    ? "Not Attending"
    : guestResult.weddingAttendingCount === guestResult.matchedGuestCount
      ? "Attending"
      : "Partial";

  groupsSheet.getRange(rowNumber, weddingRsvpIndex + 1).setValue(weddingRsvpSummary);

  if (rehearsalRsvpIndex >= 0 && submission.rehearsalRsvp) {
    groupsSheet.getRange(rowNumber, rehearsalRsvpIndex + 1).setValue(formatRsvpLabel(submission.rehearsalRsvp));
  }

  if (openHouseRsvpIndex >= 0 && submission.openHouseRsvp) {
    groupsSheet.getRange(rowNumber, openHouseRsvpIndex + 1).setValue(formatRsvpLabel(submission.openHouseRsvp));
  }

  if (notesIndex >= 0) {
    groupsSheet.getRange(rowNumber, notesIndex + 1).setValue(buildGroupNotesSummary(submission, guestResult));
  }

  if (updatedIndex >= 0) {
    groupsSheet.getRange(rowNumber, updatedIndex + 1).setValue(submission.submittedAt);
  }

  if (emailIndex >= 0 && submission.email) {
    groupsSheet.getRange(rowNumber, emailIndex + 1).setValue(submission.email);
  }

  return {
    weddingRsvpSummary
  };
}

function appendStructuredRsvpRow(
  submission: ParsedGroupRsvpSubmission,
  guestResult: { weddingAttendingCount: number; matchedGuestCount: number }
) {
  appendRsvpRecord({
    "Submitted At": submission.submittedAt,
    "Form Type": "group-rsvp",
    Name: submission.contactName || submission.groupName,
    Email: submission.email,
    Attending: guestResult.weddingAttendingCount > 0 ? "Yes" : "No",
    Guests: String(guestResult.weddingAttendingCount + submission.plusOneCount + submission.childrenCount),
    Comment: submission.comment,
    Group: submission.groupName,
    "Group Members": Object.keys(submission.weddingSelections)
      .map((guestName) => `${guestName}: ${formatRsvpLabel(submission.weddingSelections[guestName])}`)
      .join(" | "),
    "Wedding RSVP Summary": guestResult.weddingAttendingCount === 0
      ? "Not Attending"
      : guestResult.weddingAttendingCount === guestResult.matchedGuestCount
        ? "Attending"
        : "Partial",
    "Rehearsal RSVP": formatRsvpLabel(submission.rehearsalRsvp),
    "Open House RSVP": formatRsvpLabel(submission.openHouseRsvp),
    "Plus One Count": String(submission.plusOneCount),
    "Plus One Name": submission.plusOneName,
    "Children Count": String(submission.childrenCount),
    "Children Note": submission.childrenNote,
    Mobile: submission.mobile,
    "SMS Opted In": submission.smsOptedIn ? "TRUE" : "FALSE",
    "SMS Consent Recorded At": submission.smsConsentRecordedAt,
    Lodging: submission.lodging,
    "Airport Transportation": submission.airportTransportation,
    "Arrival Details": submission.arrivalDetails,
    "Departure Details": submission.departureDetails,
    "Travel Help Note": submission.travelHelpNote,
    "Volunteer Roles": JSON.stringify(submission.volunteerRoles),
    "River Walk Interest": submission.riverWalkInterest,
    "River Walk Count": String(submission.riverWalkCount)
  });
}

function buildGroupNotesSummary(
  submission: ParsedGroupRsvpSubmission,
  guestResult: { weddingAttendingCount: number; matchedGuestCount: number }
) {
  const parts = [
    `Lookup: ${[submission.lookupGuestFirstName, submission.lookupGuestLastName].filter(Boolean).join(" ").trim() || submission.groupName}`,
    `Wedding attending: ${guestResult.weddingAttendingCount}/${guestResult.matchedGuestCount}`
  ];

  if (submission.plusOneCount > 0) {
    parts.push(`Plus one count: ${submission.plusOneCount}${submission.plusOneName ? ` (${submission.plusOneName})` : ""}`);
  }

  if (submission.childrenCount > 0) {
    parts.push(`Children attending: ${submission.childrenCount}${submission.childrenNote ? ` (${submission.childrenNote})` : ""}`);
  }

  if (submission.rehearsalRsvp) {
    parts.push(`Rehearsal: ${formatRsvpLabel(submission.rehearsalRsvp)}`);
  }

  if (submission.openHouseRsvp) {
    parts.push(`Open house: ${formatRsvpLabel(submission.openHouseRsvp)}`);
  }

  if (submission.lodging) {
    parts.push(`Lodging: ${submission.lodging}`);
  }

  if (submission.airportTransportation) {
    parts.push(`Airport transportation: ${formatAirportTransportation(submission.airportTransportation)}`);
  }

  if (submission.arrivalDetails) {
    parts.push(`Arrival: ${submission.arrivalDetails}`);
  }

  if (submission.departureDetails) {
    parts.push(`Departure: ${submission.departureDetails}`);
  }

  if (submission.travelHelpNote) {
    parts.push(`Travel help: ${submission.travelHelpNote}`);
  }

  if (submission.volunteerRoles.length) {
    parts.push(`Volunteer: ${submission.volunteerRoles.join(", ")}`);
  }

  if (submission.riverWalkInterest) {
    parts.push(`River Walk cruise: ${submission.riverWalkInterest === "interested" ? "Interested" : "Not interested"}${submission.riverWalkInterest === "interested" ? ` (${submission.riverWalkCount} may attend)` : ""}`);
  }

  if (submission.comment) {
    parts.push(`Note: ${submission.comment}`);
  }

  return parts.join(" | ");
}

function formatAirportTransportation(value: string) {
  const labels: Record<string, string> = {
    "no-help-needed": "Transportation covered",
    "airport-ride-needed": "May need an airport ride",
    "coordination-help-needed": "Would like transportation coordination"
  };
  return labels[value] || value;
}

function normalizeRiverWalkInterest(value: string | undefined) {
  const normalized = String(value || "").trim().toLowerCase();
  return ["interested", "not-interested"].includes(normalized) ? normalized : "";
}

function buildGroupRsvpNotificationComment(
  submission: ParsedGroupRsvpSubmission,
  guestResult: { weddingAttendingCount: number; matchedGuestCount: number }
) {
  return buildGroupNotesSummary(submission, guestResult);
}

function isCommentSubmission(data: PublicSubmissionParams) {
  if (data.formType === "note" || data.formType === "comment") {
    return true;
  }

  if (data.mediaData || data.mediaType || data.mediaName) {
    return true;
  }

  return Boolean(data.comment) && !data.attending && !data.guests;
}

function saveMediaFile(data: PublicSubmissionParams) {
  if (!data.mediaData || !data.mediaType) {
    return {};
  }

  try {
    const bytes = Utilities.base64Decode(data.mediaData);
    const name = data.mediaName || "note-upload";
    const blob = Utilities.newBlob(bytes, data.mediaType, name);
    const file = getMediaFolder().createFile(blob);

    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    return {
      url: file.getUrl(),
      type: data.mediaType,
      name
    };
  } catch (error) {
    return {
      type: data.mediaType || "",
      name: data.mediaName || "",
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

function getMediaFolder() {
  const folders = DriveApp.getFoldersByName(MEDIA_FOLDER_NAME);

  if (folders.hasNext()) {
    return folders.next();
  }

  return DriveApp.createFolder(MEDIA_FOLDER_NAME);
}

function sendRsvpNotification(rsvp: PublicSubmissionParams) {
  const recipients = getNotificationRecipients();

  if (!recipients.length) {
    return;
  }

  MailApp.sendEmail({
    to: recipients.join(","),
    subject: "New RSVP received",
    body: [
      "A new RSVP was submitted.",
      "",
      `Name: ${rsvp.name || "Guest"}`,
      `Email: ${rsvp.email || "Not provided"}`,
      `Attending: ${rsvp.attending || "Not provided"}`,
      `Guests: ${rsvp.guests || "Not provided"}`,
      `Comment: ${rsvp.comment || "None"}`,
      `Submitted At: ${rsvp.submittedAt || new Date().toISOString()}`
    ].join("\n")
  });
}

function getNotificationRecipients() {
  const value = PropertiesService.getScriptProperties().getProperty(RSVP_NOTIFICATION_EMAILS_PROPERTY_KEY) || "";

  return value
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);
}

export function listPublicChallengeGuests() {
  const guests = readPublicGuestLookupRows().map(guest => {
    const rawName = String(guest.name || "").trim().replace(/\s+/g, " ");
    const lastName = String(guest.lastName || extractLastName(rawName)).trim();
    const hasLastName = rawName.toLocaleLowerCase().endsWith(lastName.toLocaleLowerCase());
    const firstName = (hasLastName && lastName ? rawName.slice(0, -lastName.length) : rawName).trim();
    return { name: `${firstName} ${lastName}`.trim(), firstName, lastName };
  }).filter(guest => guest.firstName && guest.lastName);
  return [...new Map(guests.map(guest => [guest.name.normalize("NFKC").toLocaleLowerCase(), guest])).values()];
}

export function requireChallengeUploadGuest(value: unknown) {
  const normalize = (name: unknown) => String(name || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
  const name = normalize(value);
  if (!name || name.length > 200) throw new Error("Identify yourself using a name from the guest list before sharing.");
  const guest = listPublicChallengeGuests().find(guest => normalize(guest.name) === name);
  if (!guest) throw new Error("We could not match your name. Identify yourself and confirm a guest-list name before sharing.");
  return guest;
}

function readPublicGuestLookupRows() {
  return getCachedPublicRsvpLookupData("public-rsvp-lookup-guests-v1", () => readSheetObjects(GUESTS_SHEET).map((row) => {
    const name = firstNonEmptyValue(row, [
      /^wedding\s*guest$/i,
      /^guest$/i,
      /^name$/i,
      /guest\s*name/i,
      /full\s*name/i
    ]);

    return {
      rowNumber: String(row.__rowNumber || ""),
      name,
      firstName: extractFirstName(name),
      lastName: firstNonEmptyValue(row, [/^last\s*name$/i]),
      email: firstNonEmptyValue(row, [/^email$/i, /e-?mail/i]),
      phone: firstNonEmptyValue(row, [/^phone/i, /mobile/i, /cell/i]),
      group: firstNonEmptyValue(row, [/^group$/i, /group\s*(name|id)/i]),
      type: firstNonEmptyValue(row, [/^type$/i, /guest\s*type/i]),
      rsvp: firstNonEmptyValue(row, [/^rsvp$/i, /^attending$/i, /attendance/i, /response/i], ["plus 1"]),
      plusOneRsvp: firstNonEmptyValue(row, [/plus\s*1.*rsvp/i, /rsvp.*plus\s*1/i, /plus\s*one.*rsvp/i, /^plus\s*1$/i]),
      plusOnesAllowed: firstNonEmptyValue(row, [/^#\s*of\s*plu/i, /plus\s*one/i], ["rsvp"]),
      childrenAllowed: firstNonEmptyValue(row, [/^#\s*o$/i, /^#\s*of\s*(chi|kid)/i, /children/i], ["policy"])
    };
  }));
}

/** Public challenge directory: table labels and names only, by organizer request. */
export function listPublicChallengeTables() {
  // This guest-facing directory intentionally includes names and table labels only.
  const tables = new Map<string, string[]>();
  for (const row of readRows(TABLES_SHEET)) {
    const name = String(row["Table Name"] || "").trim();
    if (name) tables.set(name, []);
  }
  for (const row of readPlannerGuestRows()) {
    const table = String(row["Table Number"] || "").trim();
    if (!table || !row.name || /^(no|not attending|declined)$/i.test(row.rsvp.trim())) continue;
    if (!tables.has(table)) tables.set(table, []);
    tables.get(table)!.push(row.name);
  }
  return [...tables].map(([name, guests]) => ({ name, guests: [...new Set(guests)].sort((a, b) => a.localeCompare(b)) })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Full guest rows remain internal to the planner and narrowly scoped guest views. */
function readPlannerGuestRows() {
  return readSheetObjects(GUESTS_SHEET).map((row) => {
    const name = firstNonEmptyValue(row, [
      /^wedding\s*guest$/i,
      /^guest$/i,
      /^name$/i,
      /guest\s*name/i,
      /full\s*name/i
    ]);

    return {
      // The dashboard uses this internal key to identify a source-sheet row
      // for display and guest/table updates.
      __rowNumber: String(row.__rowNumber || ""),
      guestId: firstNonEmptyValue(row, [/^guest\s*id$/i]),
      name,
      type: firstNonEmptyValue(row, [/^type$/i, /guest\s*type/i]),
      phone: firstNonEmptyValue(row, [/^phone/i, /mobile/i, /cell/i]),
      smsOptedIn: firstNonEmptyValue(row, [/^sms\s*opted\s*in$/i, /^text\s*consent$/i, /^sms\s*consent$/i]),
      rsvp: firstNonEmptyValue(row, [/^rsvp$/i, /^attending$/i, /attendance/i, /response/i], ["plus 1"]),
      plusOneRsvp: firstNonEmptyValue(row, [/plus\s*1.*rsvp/i, /rsvp.*plus\s*1/i, /plus\s*one.*rsvp/i, /^plus\s*1$/i]),
      "Table Number": firstNonEmptyValue(row, [/^table\s*(number|#)?$/i, /table\s*(assignment|assigned)/i]),
      "Table Order": firstNonEmptyValue(row, [/^table\s*order$/i])
    };
  });
}

function readPublicGroupLookupRows() {
  return getCachedPublicRsvpLookupData("public-rsvp-lookup-groups-v1", () => {
    const rows = readSheetObjects(GROUPS_SHEET);
    const latestGroupRsvps = readLatestGroupRsvpMap();
    return rows.map((row) => ({
      ...latestGroupRsvps.get(firstNonEmptyValue(row, [/^group$/i, /group\s*(name|id)/i])) || {},
      rowNumber: String(row.__rowNumber || ""),
      group: firstNonEmptyValue(row, [/^group$/i, /group\s*(name|id)/i]),
      displayName: firstNonEmptyValue(row, [/^display\s*name$/i, /invitation/i]),
      primaryContact: firstNonEmptyValue(row, [/^primary\s*contact$/i, /^contact$/i]),
      email: firstNonEmptyValue(row, [/^email$/i, /e-?mail/i]),
      phone: firstNonEmptyValue(row, [/^phone/i, /mobile/i, /cell/i]),
      invitedRehearsal: firstNonEmptyValue(row, [/^invited\s*rehearsal$/i]),
      invitedOpenHouse: firstNonEmptyValue(row, [/^invited\s*open\s*house$/i]),
      childrenCount: firstNonEmptyValue(row, [/^(invited\s*)?#\s*(of\s*)?(children|child|kids?)$/i, /^children$/i, /children\s*count/i, /invited.*children/i]),
      maxPlusOnes: firstNonEmptyValue(row, [/^max\s*plus\s*ones$/i, /plus\s*ones/i]),
      weddingRsvp: firstNonEmptyValue(row, [/^wedding\s*rsvp$/i, /^rsvp$/i]),
      rehearsalRsvp: firstNonEmptyValue(row, [/^rehearsal\s*rsvp$/i]),
      openHouseRsvp: firstNonEmptyValue(row, [/^open\s*house\s*rsvp$/i]),
      notes: firstNonEmptyValue(row, [/^notes$/i, /comment/i]),
      lookupCode: firstNonEmptyValue(row, [/^lookup\s*code$/i])
    }));
  });
}

function buildLookupMatchesForName(
  firstName: string,
  lastName: string,
  guests: Array<Record<string, string>>,
  groups: Array<Record<string, string>>
) {
  const exactGuests = guests.filter((guest) => (
    String(guest.group || "").trim()
    && String(guest.lastName || "").trim() === lastName
    && String(guest.firstName || "").trim() === firstName
  ));

  const fallbackGuests = exactGuests.length
    ? []
    : guests.filter((guest) => String(guest.group || "").trim() && String(guest.lastName || "").trim() === lastName);

  const sourceGuests = exactGuests.length ? exactGuests : fallbackGuests;
  const uniqueGroups = new Map<string, Record<string, unknown>>();

  sourceGuests.forEach((guest) => {
    const groupName = String(guest.group || "").trim();
    if (!groupName || uniqueGroups.has(groupName)) {
      return;
    }

    const groupRecord = getPublicLookupGroupRecord(groupName, guests, groups, guest);
    if (!groupRecord) {
      return;
    }

    uniqueGroups.set(groupName, groupRecord);
  });

  return Array.from(uniqueGroups.values());
}

function getPublicLookupGroupRecord(
  groupName: string,
  guests: Array<Record<string, string>>,
  groups: Array<Record<string, string>>,
  lookupGuest?: Record<string, string>
) {
  const members = guests
    .filter((guest) => String(guest.group || "").trim() === groupName)
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));

  if (!members.length) {
    return null;
  }

  const matchingGroups = groups.filter((group) => String(group.group || "").trim() === groupName);
  const fromSheet = matchingGroups[0];
  if (fromSheet) {
    return {
      // Preserve the latest saved group RSVP fields that were merged into the
      // public group record. The RSVP editor uses these to prefill optional
      // travel, River Walk, and contact details on a subsequent lookup.
      ...fromSheet,
      rowNumber: fromSheet.rowNumber,
      group: fromSheet.group,
      displayName: fromSheet.displayName,
      primaryContact: fromSheet.primaryContact,
      invitedRehearsal: fromSheet.invitedRehearsal,
      invitedOpenHouse: fromSheet.invitedOpenHouse,
      childrenCount: fromSheet.childrenCount,
      // Duplicate household rows describe the same invitation. Keep the largest
      // explicit household allowance, independent of spreadsheet row order;
      // summing would incorrectly multiply that invitation's allowance.
      maxPlusOnes: String(Math.max(...matchingGroups.map((group) => normalizeWholeNumber(group.maxPlusOnes)))),
      weddingRsvp: fromSheet.weddingRsvp,
      rehearsalRsvp: fromSheet.rehearsalRsvp,
      openHouseRsvp: fromSheet.openHouseRsvp,
      lookupContact: lookupGuest ? {
        name: lookupGuest.name,
        email: lookupGuest.email,
        phone: lookupGuest.phone
      } : {},
      members: members.map((member) => ({
        rowNumber: member.rowNumber,
        name: member.name,
        firstName: member.firstName,
        lastName: member.lastName,
        email: member.email,
        phone: member.phone,
        group: member.group,
        type: member.type,
        plusOnesAllowed: member.plusOnesAllowed,
        childrenAllowed: member.childrenAllowed,
        rsvp: member.rsvp,
        plusOneRsvp: member.plusOneRsvp
      }))
    };
  }

  return {
    group: groupName,
    displayName: String(groupName || "").replace(/[_-]+/g, " "),
    primaryContact: String(members[0]?.name || "").trim(),
    invitedRehearsal: "No",
    invitedOpenHouse: "No",
    childrenCount: String(members.reduce((sum, member) => sum + normalizeWholeNumber(String(member.childrenAllowed || "")), 0)),
    maxPlusOnes: String(members.reduce((sum, member) => sum + normalizeWholeNumber(String(member.plusOnesAllowed || "")), 0)),
    weddingRsvp: "",
    rehearsalRsvp: "",
    openHouseRsvp: "",
    lookupContact: lookupGuest ? {
      name: lookupGuest.name,
      email: lookupGuest.email,
      phone: lookupGuest.phone
    } : {},
    members
  };
}

function readLatestGroupRsvpMap() {
  const rows = readDisplayRows(RSVP_SHEET);
  const latestByGroup = new Map<string, Record<string, string>>();

  rows.forEach((row) => {
    const formType = String(row["Form Type"] || "").trim().toLowerCase();
    const groupName = String(row.Group || "").trim();
    if (formType !== "group-rsvp" || !groupName) {
      return;
    }

    const existing = latestByGroup.get(groupName) || {};
    const latest = {
      savedEmail: String(row.Email || "").trim(),
      savedMobile: String(row.Mobile || "").trim(),
      savedSmsOptedIn: String(row["SMS Opted In"] || "").trim(),
      savedComment: String(row.Comment || "").trim(),
      savedWeddingRsvp: String(row["Wedding RSVP Summary"] || "").trim(),
      savedRehearsalRsvp: String(row["Rehearsal RSVP"] || "").trim(),
      savedOpenHouseRsvp: String(row["Open House RSVP"] || "").trim(),
      savedPlusOneCount: String(row["Plus One Count"] || "").trim(),
      savedPlusOneName: String(row["Plus One Name"] || "").trim(),
      savedChildrenCount: String(row["Children Count"] || "").trim(),
      savedChildrenNote: String(row["Children Note"] || "").trim(),
      savedLodging: String(row.Lodging || "").trim(),
      savedAirportTransportation: String(row["Airport Transportation"] || "").trim(),
      savedArrivalDetails: String(row["Arrival Details"] || "").trim(),
      savedDepartureDetails: String(row["Departure Details"] || "").trim(),
      savedTravelHelpNote: String(row["Travel Help Note"] || "").trim(),
      savedRiverWalkInterest: String(row["River Walk Interest"] || "").trim(),
      savedRiverWalkCount: String(row["River Walk Count"] || "").trim()
    };

    // Older submissions do not have the newer optional fields. Keep the last
    // non-empty value for each field so a later RSVP from an older form does
    // not erase the household's saved travel details during lookup.
    latestByGroup.set(groupName, Object.fromEntries(
      Object.entries(latest).map(([key, value]) => [key, value || existing[key] || ""])
    ));
  });

  return latestByGroup;
}

function firstNonEmptyValue(record: Record<string, string>, patterns: RegExp[], exclusions: string[] = []) {
  const entries = Object.entries(record);
  const normalizedExclusions = exclusions.map((value) => value.toLowerCase());

  for (const [key, value] of entries) {
    if (key === "__rowNumber") {
      continue;
    }

    const normalizedKey = key.toLowerCase();
    if (normalizedExclusions.some((item) => normalizedKey.includes(item))) {
      continue;
    }

    if (patterns.some((pattern) => pattern.test(key))) {
      return String(value || "").trim();
    }
  }

  return "";
}

function normalizeWholeNumber(value: string) {
  const numericValue = Number(String(value || "").replace(/[^\d.-]/g, ""));
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return 0;
  }

  return Math.floor(numericValue);
}

function isSpecialEventInviteType(type: string) {
  const normalizedType = String(type || "").trim().toLowerCase();
  if (!normalizedType) {
    return false;
  }

  return /wedding\s*party/.test(normalizedType) || /(oot|ott)\s+(caylor|kaler)/.test(normalizedType);
}

function buildDisplayName(groupName: string, contactName: string) {
  const normalizedContact = String(contactName || "").trim();
  if (normalizedContact) {
    return normalizedContact;
  }

  return String(groupName || "")
    .trim()
    .replace(/[_-]+/g, " ");
}

function buildLookupCode(groupName: string) {
  const normalized = String(groupName || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized.slice(0, 24);
}

function extractFirstName(fullName: string) {
  return String(fullName || "").trim().split(/\s+/).filter(Boolean)[0] || "";
}

function extractLastName(fullName: string) {
  const parts = String(fullName || "").trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : "";
}

function normalizeLookupNamePart(value: string) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9'-]+/g, " ");
}

function normalizeRsvpAnswer(value: string) {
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

  if (["maybe", "pending"].includes(normalized)) {
    return "pending";
  }

  return normalized;
}

function formatRsvpLabel(value: string) {
  const normalized = normalizeRsvpAnswer(value);
  if (normalized === "attending") {
    return "Attending";
  }
  if (normalized === "not-attending") {
    return "Not Attending";
  }
  if (normalized === "pending") {
    return "Pending";
  }

  return String(value || "").trim();
}

function readSheetObjects(sheetName: string) {
  const sheet = getSheetByName(sheetName);

  if (!sheet || sheet.getLastRow() < 2) {
    return [];
  }

  const values = sheet.getDataRange().getDisplayValues();
  const headers = values[0].map((header, index) => {
    const label = String(header || "").trim();
    return label || `Column ${index + 1}`;
  });

  return values
    .slice(1)
    .map((row, index) => ({ row, rowNumber: index + 2 }))
    .filter(({ row }) => row.some((value) => String(value || "").trim()))
    .map(({ row, rowNumber }) => {
      const record = headers.reduce((nextRecord, header, index) => {
        nextRecord[header] = String(row[index] || "");
        return nextRecord;
      }, {} as Record<string, string>);
      record.__rowNumber = String(rowNumber);
      return record;
    })
    .reverse();
}

function overwriteSheet(sheetName: string, headers: string[], rows: string[][]) {
  const sheet = ensureSheet(sheetName, headers);
  const maxRows = Math.max(sheet.getLastRow(), 1);
  const maxColumns = Math.max(sheet.getLastColumn(), headers.length);

  if (maxRows > 0 && maxColumns > 0) {
    sheet.getRange(1, 1, maxRows, maxColumns).clearContent();
  }

  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);

  if (rows.length) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
}

function findHeaderIndex(headers: string[], patterns: RegExp[], exclusions: string[] = []) {
  const normalizedExclusions = exclusions.map((value) => value.toLowerCase());
  const matchedIndex = headers.findIndex((header) => {
    const normalizedHeader = header.toLowerCase();
    if (normalizedExclusions.some((value) => normalizedHeader.includes(value))) {
      return false;
    }
    return patterns.some((pattern) => pattern.test(header));
  });

  return matchedIndex >= 0 ? matchedIndex : -1;
}

function getCell(row: string[], index: number) {
  return index >= 0 ? String(row[index] || "").trim() : "";
}

export function lookupPublicGuestSchedulePhoto(firstName?: string, lastName?: string, photoId?: string) {
  const people = lookupPublicGuestSchedule(firstName, lastName).people;
  const allowed = photoId && people.some((person) => person.events.some((event) =>
    event.tasks.some((task) => task.photos.some((photo) => photo.id === photoId))
  ));
  if (!allowed) throw new Error("This photo is not available on your schedule.");
  return getGuestSchedulePhoto(photoId!);
}

/** Resolve the coordinator from the guest sheet on every write. */
export function savePublicScheduleTask(input: PublicSubmissionParams) {
  const people = lookupPublicGuestSchedule(input.firstName, input.lastName).people;
  if (people.length !== 1 || !people[0].canCompleteTasks) throw new Error("Only an identified coordinator can update schedule tasks.");
  const id = String(input.taskId || "").trim();
  if (!id || !people[0].allEvents.some((event) => event.tasks.some((task) => task.id === id))) throw new Error("Task not found on the schedule.");
  if (input.completed !== "true" && input.completed !== "false") throw new Error("Invalid completion value.");
  const now = new Date().toISOString();
  const status = input.completed === "true" ? "Done" : "Not Started";
  upsertRow(PLANNER_V2_TASKS_SHEET, PLANNER_V2_TASK_HEADERS, id, {
    Status: status, UpdatedAt: now, CompletedAt: input.completed === "true" ? now : ""
  });
  return { ok: true, id, status };
}
