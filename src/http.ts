import { getGoogleClientId } from "./auth";
import { listPublicChallengeGuests, requireChallengeUploadGuest } from "./features/feed";
import { savePublicScheduleTask, lookupPublicGuestSchedulePhoto, lookupPublicGuestSchedule, getPublicRsvpLookupSnapshot, listPublicFeed, lookupPublicRsvpGroups, savePublicSubmission, syncGroupsSheet, syncGroupsSheetForEditor, syncGuestSummarySheets } from "./features/feed";
import { getPublicRehearsalSlideImage, initializeBedsSheet, listPublicRehearsalSlides } from "./features/planner";
import { rpc } from "./rpc";
import { completeWorkspaceTaskFromTextLink } from "./features/planner-v2";
import { withSpreadsheetWriteLock } from "./util/sheets";
import { PLANNER_BUILD_VERSION } from "./version";
import { getChallengeNamesState, saveChallengeNames } from "./features/challenge-names";
import { challengePhotoDeletionStatus, deleteChallengePhoto, getChallengePhotoVotes, saveChallengePhotoVotes, getChallengePhotobombs, nominateChallengePhotobomb, getChallengePhotoTags, addChallengePhotoTags } from "./features/challenge-photos";

type RequestState = {
  __REQUEST_AUTH_TOKEN__?: string;
};

function getRequestState(): RequestState {
  return globalThis as typeof globalThis & RequestState;
}

function include(filename: string) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

export function doGet(e?: GoogleAppsScript.Events.DoGet) {
  if (e?.parameter?.feed === "challenge-guests") {
    try { return publicFeedResponse({ ok: true, guests: listPublicChallengeGuests() }, e); }
    catch (_) { return publicFeedResponse({ ok: false, error: "The guest list is temporarily unavailable. Please try again." }, e); }
  }
  if (e?.parameter?.feed === "challenge-photos") {
    return publicFeedResponse({ ...listPublicFeed(), deletionSupported: true, videoSupported: true, photoTags: getChallengePhotoTags(), photobombs: getChallengePhotobombs(), votes: getChallengePhotoVotes(e.parameter.guestName) }, e);
  }
  if (e?.parameter?.feed === "challenge-photo-status") {
    try { return publicFeedResponse(challengePhotoDeletionStatus(e.parameter.photoId), e); }
    catch (_) { return publicFeedResponse({ ok: false, error: "Unable to check the photo deletion." }, e); }
  }
  if (e?.parameter?.feed === "challenge-names") {
    try { return publicFeedResponse(getChallengeNamesState(String(e.parameter.guestName || ""), e.parameter.tables === "1"), e); }
    catch (_) { return publicFeedResponse({ ok: false, error: "The challenge lists are temporarily unavailable." }, e); }
  }
  if (String(e?.parameter?.completeTask || "").trim()) {
    return taskCompletionPage(e);
  }
  if (isRpcGetRequest(e)) {
    return handleRpcGet(e);
  }

  if (String(e?.parameter?.lookup || "").trim().toLowerCase() === "rsvp-index") {
    try {
      return publicFeedResponse(getPublicRsvpLookupSnapshot(e?.parameter?.token), e);
    } catch (error) {
      return publicFeedResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, e);
    }
  }

  if (String(e?.parameter?.lookup || "").trim().toLowerCase() === "schedule") {
    try {
      return publicFeedResponse(e?.parameter?.photoId
        ? lookupPublicGuestSchedulePhoto(e.parameter.firstName, e.parameter.lastName, e.parameter.photoId)
        : lookupPublicGuestSchedule(e?.parameter?.firstName, e?.parameter?.lastName), e);
    } catch (_) {
      return publicFeedResponse({ ok: false, error: "Unable to load your schedule. Please try again later." }, e);
    }
  }

  if (isPublicLookupRequest(e)) {
    return publicFeedResponse(
      lookupPublicRsvpGroups(e?.parameter?.firstName, e?.parameter?.lastName),
      e
    );
  }

  if (shouldServePublicFeed(e)) {
    if (String(e?.parameter?.feed || "").trim().toLowerCase() === "rehearsal-slideshow") {
      return publicFeedResponse({ slides: listPublicRehearsalSlides() }, e);
    }
    if (String(e?.parameter?.feed || "").trim().toLowerCase() === "rehearsal-slideshow-image") {
      return publicFeedResponse(getPublicRehearsalSlideImage({ id: e?.parameter?.id }), e);
    }
    return publicFeedResponse(listPublicFeed(), e);
  }

  const tpl = HtmlService.createTemplateFromFile("index");
  const scriptBaseUrl = (() => {
    try {
      return ScriptApp.getService().getUrl() || "";
    } catch (_) {
      return "";
    }
  })();
  tpl.googleClientId = getGoogleClientId();
  tpl.rsvpFeedUrl = scriptBaseUrl;
  tpl.scriptBaseUrl = scriptBaseUrl;
  tpl.plannerBuildVersion = PLANNER_BUILD_VERSION;
  tpl.include = include;
  return tpl.evaluate().setTitle("Hope & Caleb Planner");
}

function taskCompletionPage(e?: GoogleAppsScript.Events.DoGet) {
  try {
    const result = withSpreadsheetWriteLock(() => completeWorkspaceTaskFromTextLink({
      id: e?.parameter?.completeTask,
      token: e?.parameter?.token
    }));
    const title = escapeHtml(result.title || "your task");
    const message = result.alreadyCompleted
      ? `“${title}” was already marked done.`
      : `“${title}” is marked done.`;
    return HtmlService.createHtmlOutput(`<!doctype html><html><head><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Task Done</title></head><body style="font-family:system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#f7f4ee;color:#24352d"><main style="max-width:28rem;padding:2rem;text-align:center"><h1 style="margin:0 0 .75rem">Task done</h1><p style="font-size:1.1rem">${message}</p><p style="color:#5b6b62">You can close this page.</p></main></body></html>`).setTitle("Task Done");
  } catch (error) {
    const message = escapeHtml(error instanceof Error ? error.message : String(error));
    return HtmlService.createHtmlOutput(`<!doctype html><html><head><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Unable to complete task</title></head><body style="font-family:system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;background:#f7f4ee;color:#24352d"><main style="max-width:28rem;padding:2rem;text-align:center"><h1 style="margin:0 0 .75rem">We couldn’t mark this task done</h1><p style="font-size:1.1rem">${message}</p></main></body></html>`).setTitle("Unable to complete task");
  }
}

function escapeHtml(value: unknown) {
  return String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function doPost(e?: GoogleAppsScript.Events.DoPost) {
  if (e?.parameter?.formType === "schedule-task") {
    try { return jsonResponse(withSpreadsheetWriteLock(() => savePublicScheduleTask(e.parameter)), e); }
    catch (error) { return jsonResponse({ ok: false, error: error instanceof Error ? error.message : "Unable to save task." }, e); }
  }
  if (e?.parameter?.formType === "challenge-photo-tags") {
    try {
      requireChallengeUploadGuest(e.parameter.guestName);
      return jsonResponse(addChallengePhotoTags(e.parameter), e);
    } catch (error) { return jsonResponse({ ok: false, error: error instanceof Error ? error.message : "Unable to save tags." }, e); }
  }
  if (e?.parameter?.formType === "challenge-photobomb") {
    try {
      const guest = requireChallengeUploadGuest(e.parameter.guestName);
      return jsonResponse(nominateChallengePhotobomb({ ...e.parameter, guestName: guest.name }), e);
    } catch (error) { return jsonResponse({ ok: false, error: error instanceof Error ? error.message : "Unable to nominate content." }, e); }
  }
  if (e?.parameter?.formType === "challenge-photo-votes") {
    try { return jsonResponse(saveChallengePhotoVotes(e.parameter), e); }
    catch (error) { return jsonResponse({ ok: false, error: error instanceof Error ? error.message : "Unable to save votes." }, e); }
  }
  if (e?.parameter?.formType === "challenge-photo-delete") {
    try { return jsonResponse(deleteChallengePhoto(e.parameter), e); }
    catch (error) { return jsonResponse({ ok: false, error: error instanceof Error ? error.message : "Unable to delete the photo." }, e); }
  }
  if (e?.parameter?.formType === "challenge-names") {
    try { return jsonResponse(saveChallengeNames(e.parameter), e); }
    catch (error) { return jsonResponse({ ok: false, error: error instanceof Error ? error.message : "Unable to save your lists." }, e); }
  }
  if (!isRpcRequest(e)) {
    try {
      return jsonResponse(savePublicSubmission(e?.parameter), e);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return jsonResponse({ ok: false, error: message }, e);
    }
  }

  const body = e?.postData?.contents || "";
  let parsed: { method?: string; payload?: unknown; authToken?: string } = {};

  try {
    parsed = body ? JSON.parse(body) : {};
  } catch (_) {
    return jsonResponse({ ok: false, error: "Invalid JSON payload." });
  }

  getRequestState().__REQUEST_AUTH_TOKEN__ = String(parsed.authToken || "").trim();

  try {
    const method = String(parsed.method || "").trim();
    if (!method) {
      throw new Error("Missing RPC method.");
    }
    const data = isWriteRpcMethod(method)
      ? withSpreadsheetWriteLock(() => rpc({ method, payload: parsed.payload }))
      : rpc({ method, payload: parsed.payload });
    return jsonResponse({ ok: true, data }, e);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return jsonResponse({ ok: false, error: message }, e);
  } finally {
    getRequestState().__REQUEST_AUTH_TOKEN__ = "";
  }
}

export function doOptions(e?: GoogleAppsScript.Events.DoPost) {
  return jsonResponse("", e);
}

function handleRpcGet(e?: GoogleAppsScript.Events.DoGet) {
  const method = String(e?.parameter?.method || "").trim();
  const payload = parseRpcPayload(String(e?.parameter?.payload || ""));

  getRequestState().__REQUEST_AUTH_TOKEN__ = String(e?.parameter?.authToken || "").trim();

  try {
    if (!method) {
      throw new Error("Missing RPC method.");
    }
    if (isWriteRpcMethod(method)) {
      throw new Error("Planner changes must use POST requests.");
    }
    const data = rpc({ method, payload });
    return publicFeedResponse({ ok: true, data }, e);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return publicFeedResponse({ ok: false, error: message }, e);
  } finally {
    getRequestState().__REQUEST_AUTH_TOKEN__ = "";
  }
}

function jsonResponse(payload: unknown, e?: GoogleAppsScript.Events.DoPost) {
  const output = ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);

  const setter = (output as GoogleAppsScript.Content.TextOutput & {
    setHeader?: (key: string, value: string) => GoogleAppsScript.Content.TextOutput;
  }).setHeader;

  if (typeof setter === "function") {
    const origin = getOrigin(e) || "*";
    setter.call(output, "Access-Control-Allow-Origin", origin);
    setter.call(output, "Access-Control-Allow-Methods", "POST,OPTIONS");
    setter.call(output, "Access-Control-Allow-Headers", "Content-Type");
    setter.call(output, "Vary", "Origin");
  }

  return output;
}

function publicFeedResponse(payload: unknown, e?: GoogleAppsScript.Events.DoGet) {
  const callback = String(e?.parameter?.callback || "").trim();
  const output = JSON.stringify(payload);

  if (callback) {
    return ContentService
      .createTextOutput(`${callback}(${output});`)
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  return ContentService
    .createTextOutput(output)
    .setMimeType(ContentService.MimeType.JSON);
}

function shouldServePublicFeed(e?: GoogleAppsScript.Events.DoGet) {
  const callback = String(e?.parameter?.callback || "").trim();
  const format = String(e?.parameter?.format || "").trim().toLowerCase();
  const feed = String(e?.parameter?.feed || "").trim().toLowerCase();

  return Boolean(callback) || format === "json" || feed === "public" || feed === "rehearsal-slideshow" || feed === "rehearsal-slideshow-image";
}

function isPublicLookupRequest(e?: GoogleAppsScript.Events.DoGet) {
  const lookup = String(e?.parameter?.lookup || "").trim().toLowerCase();
  return lookup === "rsvp";
}

function isRpcGetRequest(e?: GoogleAppsScript.Events.DoGet) {
  return String(e?.parameter?.method || "").trim().length > 0;
}

function parseRpcPayload(payload: string) {
  const raw = String(payload || "").trim();
  if (!raw) {
    return {};
  }

  try {
    return JSON.parse(raw);
  } catch (_) {
    throw new Error("Invalid RPC payload.");
  }
}

function isRpcRequest(e?: GoogleAppsScript.Events.DoPost) {
  const body = String(e?.postData?.contents || "").trim();

  if (!body) {
    return false;
  }

  try {
    const parsed = JSON.parse(body) as { method?: unknown };
    return typeof parsed?.method === "string" && parsed.method.trim().length > 0;
  } catch (_) {
    return false;
  }
}

function isWriteRpcMethod(method: string) {
  return new Set([
    "savePerson", "saveBed", "saveEvent", "saveShot", "deleteShot",
    "saveTodo", "uploadTodoImage", "deleteTodo", "uploadRehearsalSlideImage", "saveRehearsalSlide", "deleteRehearsalSlide", "saveEventList", "deleteEventList",
    "savePlusOneTableAssignment", "saveTable", "saveTableReservedOpenSeats", "saveGuestTableAssignment", "saveGuestTableAssignments",
    "saveGuestDetails", "syncGuestSummarySheets", "syncGroupsSheet", "savePlannerRsvpCorrection",
    "initializePlannerWorkspace", "saveWorkspaceUser", "importLegacyPeopleToWorkspaceUsers", "syncPlannerUsersToGuests", "normalizeWorkspaceTaskAssignments",
    "archiveLegacyPlanningData", "saveWorkspaceEvent", "deleteWorkspaceEvent", "saveWorkspaceTask",
    "setWorkspaceTaskCompleted", "createWorkspaceTaskCompletionLink", "deleteWorkspaceTask", "saveWorkspaceList", "setWorkspaceListItemCompleted",
    "deleteWorkspaceList", "saveWorkspaceAsset", "deleteWorkspaceAsset"
  ]).has(method);
}

function getOrigin(e?: GoogleAppsScript.Events.DoPost) {
  const headers = (e as GoogleAppsScript.Events.DoPost & {
    headers?: { origin?: string };
  } | undefined)?.headers;
  return typeof headers?.origin === "string" ? headers.origin : "";
}

// Apps Script web apps look for global entrypoints by name.
// The bundled build wraps this file, so we re-expose them explicitly.
(globalThis as typeof globalThis & {
  doGet?: typeof doGet;
  doPost?: typeof doPost;
  doOptions?: typeof doOptions;
}).doGet = doGet;

(globalThis as typeof globalThis & {
  doGet?: typeof doGet;
  doPost?: typeof doPost;
  doOptions?: typeof doOptions;
}).doPost = doPost;

(globalThis as typeof globalThis & {
  doGet?: typeof doGet;
  doPost?: typeof doPost;
  doOptions?: typeof doOptions;
  initializeBedsSheet?: typeof initializeBedsSheet;
  syncGroupsSheet?: typeof syncGroupsSheet;
  syncGroupsSheetForEditor?: typeof syncGroupsSheetForEditor;
  syncGuestSummarySheets?: typeof syncGuestSummarySheets;
}).doOptions = doOptions;

(globalThis as typeof globalThis & {
  doGet?: typeof doGet;
  doPost?: typeof doPost;
  doOptions?: typeof doOptions;
  initializeBedsSheet?: typeof initializeBedsSheet;
  syncGroupsSheet?: typeof syncGroupsSheet;
  syncGroupsSheetForEditor?: typeof syncGroupsSheetForEditor;
  syncGuestSummarySheets?: typeof syncGuestSummarySheets;
}).initializeBedsSheet = initializeBedsSheet;

(globalThis as typeof globalThis & {
  doGet?: typeof doGet;
  doPost?: typeof doPost;
  doOptions?: typeof doOptions;
  initializeBedsSheet?: typeof initializeBedsSheet;
  syncGroupsSheet?: typeof syncGroupsSheet;
  syncGroupsSheetForEditor?: typeof syncGroupsSheetForEditor;
  syncGuestSummarySheets?: typeof syncGuestSummarySheets;
}).syncGroupsSheet = syncGroupsSheet;

(globalThis as typeof globalThis & {
  doGet?: typeof doGet;
  doPost?: typeof doPost;
  doOptions?: typeof doOptions;
  initializeBedsSheet?: typeof initializeBedsSheet;
  syncGroupsSheet?: typeof syncGroupsSheet;
  syncGroupsSheetForEditor?: typeof syncGroupsSheetForEditor;
  syncGuestSummarySheets?: typeof syncGuestSummarySheets;
}).syncGroupsSheetForEditor = syncGroupsSheetForEditor;

(globalThis as typeof globalThis & {
  doGet?: typeof doGet;
  doPost?: typeof doPost;
  doOptions?: typeof doOptions;
  initializeBedsSheet?: typeof initializeBedsSheet;
  syncGroupsSheet?: typeof syncGroupsSheet;
  syncGroupsSheetForEditor?: typeof syncGroupsSheetForEditor;
  syncGuestSummarySheets?: typeof syncGuestSummarySheets;
}).syncGuestSummarySheets = syncGuestSummarySheets;
