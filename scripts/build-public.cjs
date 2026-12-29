const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "dist-public");
const PLANNER_OUT_DIR = path.join(ROOT, "dist-standalone");
const PLANNER_TEMPLATE = path.join(ROOT, "src", "html", "index.html");
const PLANNER_FILES = ["util", "apps-planner"];
const LOCAL_ENV_FILE = path.join(ROOT, ".env.standalone.local");
const VERSION_FILE = path.join(ROOT, "src", "version.ts");
const PUBLIC_VERSION_FILE = path.join(ROOT, "public-version.json");
const SECTION_NAV_TEMPLATE = path.join(ROOT, "partials", "section-nav.html");
const FILES = [
  "reception.html", "reception.css", "reception.js",
  "index.html", "seating.html", "seating.js", "seating.css", "schedule.html", "schedule.js", "privacy-policy.html", "sms-opt-in-proof.html", "story.html",
  "terms-and-conditions.html", "travel.html", "site.css", "site.js",
  "slideshow.html", "rehearsal-slideshow-manager.html", "rehearsal-slideshow.html",
  "styles.css", "script.js", "slideshow.css", "rehearsal-slideshow-manager.css",
  "slideshow.js", "rehearsal-slideshow-manager.js", "rehearsal-slideshow.js",
  "wedding-guide.html", "challenges.css", "challenges.js", "challenges-identity.js", "challenges-photos.js", "challenges-video.js", "challenges-names.js", "challenge-guest-picker.js",
  "spotify-preview.js", "guide-dance.js", "dance-playlist.js", "dance-dj.html", "dance-dj.js", "dance-dj.css", "dance-floor.html", "dance-floor.css", "dance-floor.js",
  "favicon.svg", "manifest.webmanifest", "service-worker.js", "robots.txt", "CNAME"
];

function readLocalEnv() {
  if (!fs.existsSync(LOCAL_ENV_FILE)) return {};
  return fs.readFileSync(LOCAL_ENV_FILE, "utf8").split(/\r?\n/).reduce((values, line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return values;
    const separator = trimmed.indexOf("=");
    if (separator < 0) return values;
    values[trimmed.slice(0, separator).trim()] = trimmed.slice(separator + 1).trim();
    return values;
  }, {});
}

function escapeHtml(value) {
  return String(value || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function buildPlanner() {
  let html = fs.readFileSync(PLANNER_TEMPLATE, "utf8");
  for (const name of PLANNER_FILES) {
    const include = fs.readFileSync(path.join(ROOT, "src", "html", "js", `${name}.html`), "utf8");
    const includePattern = new RegExp(`<\\?!= include\\("${name}"\\);? \\?>`);
    html = html.replace(includePattern, () => include);
  }
  const local = readLocalEnv();
  const feed = process.env.PUBLIC_RSVP_FEED_URL || local.PUBLIC_RSVP_FEED_URL || "";
  const planner = process.env.PLANNER_PROXY_URL || local.PLANNER_PROXY_URL || feed;
  const clientId = process.env.GOOGLE_CLIENT_ID || local.GOOGLE_CLIENT_ID || "";
  const source = fs.readFileSync(VERSION_FILE, "utf8");
  const version = source.match(/PLANNER_BUILD_VERSION\s*=\s*"([^"]+)"/)?.[1] || "dev";
  html = html.replace(/content="<\?= googleClientId \?>"/g, `content="${escapeHtml(clientId)}"`)
    .replace(/content="<\?= rsvpFeedUrl \?>"/g, `content="${escapeHtml(feed)}"`)
    .replace(/content="<\?= scriptBaseUrl \?>"/g, `content="${escapeHtml(planner)}"`)
    .replace(/content="<\?= plannerBuildVersion \?>"/g, `content="${escapeHtml(version)}"`);
  fs.mkdirSync(PLANNER_OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "dashboard.html"), html);
  fs.writeFileSync(path.join(PLANNER_OUT_DIR, "dashboard.html"), html);
  fs.writeFileSync(path.join(PLANNER_OUT_DIR, "Dashboard.html"), html);
  for (const file of ["manifest.webmanifest", "service-worker.js", "favicon.svg"]) {
    fs.copyFileSync(path.join(ROOT, file), path.join(PLANNER_OUT_DIR, file));
  }
  fs.cpSync(path.join(ROOT, "images"), path.join(PLANNER_OUT_DIR, "images"), { recursive: true });
}

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });
const publicVersion = `${Date.now().toString(36)}`;
const publicVersionJson = JSON.stringify({ version: publicVersion });
fs.writeFileSync(PUBLIC_VERSION_FILE, `${publicVersionJson}\n`);
fs.writeFileSync(path.join(OUT_DIR, "public-version.json"), `${publicVersionJson}\n`);
const sectionNav = fs.readFileSync(SECTION_NAV_TEMPLATE, "utf8").trim();
for (const file of FILES) {
  const source = path.join(ROOT, file);
  const destination = path.join(OUT_DIR, file);
  if (["seating.html", "index.html", "story.html", "travel.html", "schedule.html", "dance-floor.html", "dance-dj.html", "wedding-guide.html"].includes(file)) {
    let html = fs.readFileSync(source, "utf8").replace("<!-- SECTION_NAV -->", sectionNav);
    if (file === "dance-dj.html") {
      const local = readLocalEnv();
      html = html.replace("<?: googleClientId ?>", escapeHtml(process.env.GOOGLE_CLIENT_ID || local.GOOGLE_CLIENT_ID || ""));
    }
    fs.writeFileSync(destination, html);
  } else {
    fs.copyFileSync(source, destination);
  }
}
for (const file of ["seating.html", "index.html", "story.html", "travel.html", "schedule.html", "dance-floor.html", "dance-dj.html", "wedding-guide.html"]) {
  const destination = path.join(OUT_DIR, file);
  let html = fs.readFileSync(destination, "utf8");
  html = html.replace(/site\.css\?v=[^"']+/g, `site.css?v=${publicVersion}`)
    .replace(/site\.js\?v=[^"']+/g, `site.js?v=${publicVersion}`)
    .replace(/schedule\.js\?v=[^"']+/g, `schedule.js?v=${publicVersion}`)
    .replace(/(?:spotify-preview|guide-dance|seating|dance-playlist|dance-floor|dance-dj|challenges|challenges-identity|challenges-photos|challenges-video|challenges-names|challenge-guest-picker)\.(css|js)\?v=[^"']+/g, (asset) => `${asset.split("?")[0]}?v=${publicVersion}`)
    .replace(/(<head(?:\s[^>]*)?>)/i, `$1\n    <script>\n      (() => {\n        const key = "hopeCalebPublicVersion";\n        const current = "${publicVersion}";\n        fetch("public-version.json?check=" + Date.now(), { cache: "no-store" })\n          .then((response) => response.ok ? response.json() : null)\n          .then((release) => {\n            if (!release?.version || release.version === current) {\n              sessionStorage.removeItem(key);\n              return;\n            }\n            if (sessionStorage.getItem(key) !== release.version) {\n              sessionStorage.setItem(key, release.version);\n              window.location.reload();\n            }\n          })\n          .catch(() => {});\n      })();\n    </script>`);
  fs.writeFileSync(destination, html);
}
fs.cpSync(path.join(ROOT, "images"), path.join(OUT_DIR, "images"), { recursive: true });
// Use the same public seating feed as the guide and the selected engagement folders.
function engagementPhotos(directory = "images/engagement") {
  return fs.readdirSync(path.join(ROOT, directory), { withFileTypes: true })
    .flatMap(entry => entry.isDirectory()
      ? engagementPhotos(`${directory}/${entry.name}`)
      : /\.(jpe?g|png|webp)$/i.test(entry.name) ? [`${directory}/${entry.name}`] : []);
}
const receptionPhotos = engagementPhotos("images/engagement/square");
const receptionFeed = fs.readFileSync(path.join(ROOT, "site.js"), "utf8")
  .match(/const HOME_RSVP\s*=\s*\{\s*scriptUrl:\s*"([^"]+)"/)?.[1];
if (!receptionFeed) throw new Error("Reception slideshow: public seating feed not found");
fs.writeFileSync(path.join(OUT_DIR, "reception-data.json"), JSON.stringify({ photos: receptionPhotos, feedUrl: receptionFeed }));
buildPlanner();
console.log("Built public wedding site at dist-public/.");
