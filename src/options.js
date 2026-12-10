// TTM Connect — options page.
const api = globalThis.browser ?? globalThis.chrome;

// Protocol this extension speaks (see background.js). /ping reports the version actually negotiated.
const PROTOCOL = "4";

const DEFAULTS = { port: "47615", token: "", defaultMode: "default", defaultProfile: "default", rtfWarnings: true };

// Paste mode names of protocol 3 and older apps (and of settings saved before profiles) as profile ids.
// RTF is answered as plain text by the app, so it maps to Plaintext.
const MODE_PROFILES = {
  Auto: "marflow.auto",
  Jira: "marflow.html-atlassian",
  HTML: "marflow.html",
  RTF: "marflow.plaintext",
  Markdown: "marflow.markdown",
  Plaintext: "marflow.plaintext",
};
const PROFILE_MODES = {
  "marflow.auto": "Auto",
  "marflow.html-atlassian": "Jira",
  "marflow.html": "HTML",
  "marflow.markdown": "Markdown",
  "marflow.plaintext": "Plaintext",
};

// Fallback list if the app isn't reachable. Order matches the app's /profiles.
const FALLBACK_PROFILES = [
  { id: "marflow.auto", name: "Auto" },
  { id: "marflow.html-atlassian", name: "HTML/Atlassian" },
  { id: "marflow.html", name: "HTML" },
  { id: "marflow.markdown", name: "Markdown" },
  { id: "marflow.plaintext", name: "Plaintext" },
];

function profileForMode(mode) {
  if (!mode || mode === "default") return "default";
  return MODE_PROFILES[mode] ?? "default";
}

// Installed profiles have no mode name; an older app then uses each template's own.
function modeForProfile(profile) {
  return PROFILE_MODES[profile] ?? "default";
}

const $ = (id) => document.getElementById(id);
const portEl = $("port");
const tokenEl = $("token");
const profileEl = $("defaultProfile");
const rtfWarnEl = $("rtfWarn");
const rtfWarningsEl = $("rtfWarnings");
const statusEl = $("status");

function setStatus(text, kind, hint) {
  statusEl.textContent = text;
  statusEl.className = "status" + (kind ? " " + kind : "");
  if (hint) {
    const line = document.createElement("span");
    line.className = "hint";
    line.textContent = hint;
    statusEl.appendChild(line);
  }
}

function currentConfig() {
  return {
    port: portEl.value.trim(),
    token: tokenEl.value.trim(),
    defaultProfile: profileEl.value || "default",
    defaultMode: modeForProfile(profileEl.value),
    rtfWarnings: rtfWarningsEl.checked,
  };
}

function fillProfiles(profiles, selected) {
  profileEl.innerHTML = "";
  const add = (value, text) => {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = text;
    profileEl.appendChild(opt);
  };
  add("default", "App default (per template)");
  for (const p of profiles) add(p.id, p.name || p.id);
  // Keep a saved profile the list doesn't offer (app unreachable, or the profile was removed) selectable.
  selected = selected || "default";
  if (![...profileEl.options].some((o) => o.value === selected)) add(selected, `${selected} (not listed by the app)`);
  profileEl.value = selected;
  updateRtfNotice();
}

function updateRtfNotice() {
  rtfWarnEl.hidden = profileEl.value !== "RTF";
}

async function getJson(cfg, path) {
  const res = await fetch(`http://127.0.0.1:${cfg.port}${path}`, {
    headers: { "x-ttm-token": cfg.token, "x-ttm-protocol": PROTOCOL },
  });
  if (!res.ok) throw new Error("http " + res.status);
  return res.json();
}

// Protocol 4 apps list their paste profiles; older ones only the fixed modes, shown here by profile id.
async function fetchProfiles(cfg) {
  if (!cfg.port || !cfg.token) return FALLBACK_PROFILES;
  try {
    const info = await getJson(cfg, "/ping");
    if (info.protocol >= 4) {
      const list = await getJson(cfg, "/profiles");
      return Array.isArray(list) && list.length ? list : FALLBACK_PROFILES;
    }
    const modes = await getJson(cfg, "/pastemodes");
    const list = [];
    for (const m of Array.isArray(modes) ? modes : []) {
      const id = MODE_PROFILES[m.id];
      if (!id || m.id === "RTF" || list.some((p) => p.id === id)) continue;
      list.push({ id, name: m.label || m.id });
    }
    return list.length ? list : FALLBACK_PROFILES;
  } catch {
    return FALLBACK_PROFILES;
  }
}

async function load() {
  const stored = await api.storage.local.get(null);
  const cfg = { ...DEFAULTS, ...stored };
  if (typeof stored.defaultProfile !== "string") cfg.defaultProfile = profileForMode(stored.defaultMode);
  portEl.value = cfg.port || DEFAULTS.port;
  tokenEl.value = cfg.token;
  rtfWarningsEl.checked = cfg.rtfWarnings;
  fillProfiles(await fetchProfiles(cfg), cfg.defaultProfile);
}

async function save() {
  await api.storage.local.set(currentConfig());
  setStatus("Saved.", "ok");
  // Refresh the profile list now that credentials may have changed.
  fillProfiles(await fetchProfiles(currentConfig()), profileEl.value);
}

// The app answers the asked protocol capped at its own newest, so asking for a far higher one reveals that.
async function newestProtocol(cfg) {
  try {
    const res = await fetch(`http://127.0.0.1:${cfg.port}/ping`, {
      headers: { "x-ttm-token": cfg.token, "x-ttm-protocol": "999" },
    });
    const p = res.ok ? (await res.json()).protocol : 0;
    return Number.isInteger(p) ? p : 0;
  } catch {
    return 0;
  }
}

async function test() {
  const cfg = currentConfig();
  if (!cfg.port || !cfg.token) {
    setStatus("Enter a port and token first.", "err");
    return;
  }
  setStatus("Testing…");
  try {
    const res = await fetch(`http://127.0.0.1:${cfg.port}/ping`, {
      headers: { "x-ttm-token": cfg.token, "x-ttm-protocol": PROTOCOL },
    });
    if (res.status === 401) return setStatus("Unauthorized — check the token.", "err");
    if (!res.ok) return setStatus("Error: HTTP " + res.status, "err");
    const info = await res.json();
    // Accept protocol 1–4. 4 adds paste profiles, 3 template languages; 2 is a silent fall-back (an app
    // older than 2.8). Older apps get a hint to update; only an unreadable/newer protocol is an error.
    const p = info.protocol;
    const app = `Connected to TTM v${info.version}`;
    const newer = p === 4 ? await newestProtocol(cfg) : 0;
    if (p === 4) {
      const hint = newer > 4 ? `TTM offers up to API v${newer}, a newer TTM Connect may use more of it.` : "";
      setStatus(`${app}, API v4 — paste profiles and multi-language templates supported`, "ok", hint);
    }
    else if (p === 3) setStatus(`${app}, API v3 — multi-language templates supported`, "ok",
      "TTM Connect supports up to API v4, a newer TTM adds paste profiles.");
    else if (p === 1 || p === 2) setStatus(`${app}, API v${p}`, "ok",
      "TTM Connect supports up to API v4, a newer TTM adds multi-language templates and paste profiles.");
    else setStatus(`${app} — ⚠ the app answered with unknown API ${p == null ? "version" : "v" + p}; TTM Connect supports API v1–v4`, "err");
    // A successful test means the app is reachable; refresh the profiles from it.
    fillProfiles(await fetchProfiles(cfg), profileEl.value);
  } catch {
    setStatus("Can't reach the app — is it running and the connector enabled?", "err");
  }
}

profileEl.addEventListener("change", updateRtfNotice);
$("save").addEventListener("click", save);
$("test").addEventListener("click", test);

load();
