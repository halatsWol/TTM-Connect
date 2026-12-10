// TTM Connect — background service worker.
//
// Builds the context menu from the desktop app's Browser Connector API (/tree), and on click
// fetches the rendered template (/template) and injects it into the focused editable field.
//
// Cross-browser: `browser` exists on Firefox (promise-based), `chrome` on Chromium (promise-based
// under MV3). Picking whichever is present gives one promise-based API for both engines with no
// polyfill. `menus` is Firefox's richer namespace (it carries `info.modifiers`); Chromium only has
// `contextMenus`.
const api = globalThis.browser ?? globalThis.chrome;
const menus = api.menus ?? api.contextMenus;

const ROOT_ID = "ttm-root";
const CONFIG_ID = "ttm-config";
const ERROR_ID = "ttm-error";
const CREATE_ID = "ttm-create";
const SAVE_LANG_ID = "ttm-save-lang";
const SEP_ID = "ttm-sep";

// Icons keep folders and templates apart even when a multi-language template is itself a submenu (and
// so looks like a folder). Firefox takes real per-item icons, drawn in the menu's icon column. Chromium's
// menu API has none, so there a leading glyph does it; the template glyph is narrower, so a thin space
// on each side centres it in the folder glyph's width and the names line up (the leading word joiner
// keeps that first space from being trimmed). Firefox is detected by a Firefox-only API, since
// `browser.menus` needs the "menus" permission; its `contextMenus` takes `icons` just the same.
const MENU_ICONS = typeof globalThis.browser?.runtime?.getBrowserInfo === "function";
const FOLDER_ICON = "🗀\u2002";
const TEMPLATE_ICON = "\u2060\u2009🗋\u2009\u2002";
const FOLDER_IMG = { 16: "icons/menu-folder.svg" };
const TEMPLATE_IMG = { 16: "icons/menu-template.svg" };

function itemProps(kind, title) {
  const folder = kind === "folder";
  if (MENU_ICONS) return { title, icons: folder ? FOLDER_IMG : TEMPLATE_IMG };
  return { title: (folder ? FOLDER_ICON : TEMPLATE_ICON) + title };
}

// The menu appears in editable fields (to insert a template) and on any text selection (to create a
// new template from it).
const MENU_CONTEXTS = ["editable", "selection"];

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

// Names for the toast when a profile is missing; installed profiles that aren't here show by id.
const PROFILE_NAMES = {
  "marflow.auto": "Auto",
  "marflow.html-atlassian": "HTML/Atlassian",
  "marflow.html": "HTML",
  "marflow.markdown": "Markdown",
  "marflow.plaintext": "Plaintext",
};

function profileForMode(mode) {
  if (!mode || mode === "default") return "default";
  return MODE_PROFILES[mode] ?? "default";
}

// Installed profiles have no mode name; an older app then uses each template's own.
function modeForProfile(profile) {
  return PROFILE_MODES[profile] ?? "default";
}

// ---- config ----
async function getConfig() {
  const stored = await api.storage.local.get(null);
  const cfg = { ...DEFAULTS, ...stored };
  cfg.port = cfg.port || DEFAULTS.port;
  if (typeof stored.defaultProfile !== "string") cfg.defaultProfile = profileForMode(stored.defaultMode);
  return cfg;
}

// Settings from before profiles only have defaultMode; add the matching profile id once.
async function migrateConfig() {
  const stored = await api.storage.local.get(["defaultMode", "defaultProfile"]);
  if (typeof stored.defaultProfile === "string") return;
  await api.storage.local.set({ defaultProfile: profileForMode(stored.defaultMode) });
}

// ---- API layer ----
// The protocol version this extension speaks. The app answers at most the version it knows: v4 (paste
// profiles) from the app with profiles, v3 (template languages) from TextTemplateManager 2.8; older apps
// ignore the header and reply v2, which keeps every pre-v3 feature working unchanged. /ping reports the
// version actually negotiated.
const PROTOCOL = "4";

function baseUrl(cfg) {
  return `http://127.0.0.1:${cfg.port}`;
}

function authHeaders(cfg, extra) {
  return { "x-ttm-token": cfg.token, "x-ttm-protocol": PROTOCOL, ...extra };
}

async function apiGet(cfg, path) {
  let res;
  try {
    res = await fetch(baseUrl(cfg) + path, { headers: authHeaders(cfg) });
  } catch {
    // fetch rejects (connection refused / app not running / wrong port)
    const err = new Error("offline");
    err.kind = "offline";
    throw err;
  }
  if (!res.ok) {
    const err = new Error("http " + res.status);
    err.kind = "http";
    err.status = res.status;
    throw err;
  }
  return res.json();
}

async function apiPost(cfg, path, body) {
  let res;
  try {
    res = await fetch(baseUrl(cfg) + path, {
      method: "POST",
      headers: authHeaders(cfg, { "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    });
  } catch {
    const err = new Error("offline");
    err.kind = "offline";
    throw err;
  }
  if (!res.ok) {
    const err = new Error("http " + res.status);
    err.kind = "http";
    err.status = res.status;
    throw err;
  }
  return res.json();
}

function describeError(err) {
  if (err.kind === "offline") return "App not running — check settings";
  if (err.status === 401) return "Invalid token — check settings";
  if (err.status === 403) return "Forbidden origin";
  return "Connection error — check settings";
}

// ---- menu building ----
let rebuilding = false;
let rebuildQueued = false;
// Signature of the currently-built menu. Rebuild triggers fire often (15s tick, focus/tab switch,
// and every menu open on Firefox), so we only tear down and recreate the items when the tree/state
// actually changed — the frequent triggers then become cheap no-ops with no flicker.
let lastMenuSig = "";

// Returns true if the menu was rebuilt, false if it was already up to date.
async function rebuildMenu() {
  // Serialize rebuilds: concurrent create() calls with the same ids throw "duplicate id".
  if (rebuilding) {
    rebuildQueued = true;
    return false;
  }
  rebuilding = true;
  try {
    return await doRebuild();
  } finally {
    rebuilding = false;
    if (rebuildQueued) {
      rebuildQueued = false;
      rebuildMenu();
    }
  }
}

async function doRebuild() {
  const cfg = await getConfig();
  const plan = await planMenu(cfg);
  if (plan.sig === lastMenuSig) return false; // unchanged — leave the existing menu in place
  lastMenuSig = plan.sig;
  await menus.removeAll();
  plan.build();
  return true;
}

// Decide what the menu should contain and produce a signature so redundant rebuilds can be skipped.
async function planMenu(cfg) {
  if (!cfg.port || !cfg.token) {
    return {
      sig: "config",
      build: () => menus.create({ id: CONFIG_ID, title: "⚙ Configure TTM Connect…", contexts: MENU_CONTEXTS }),
    };
  }
  let tree;
  try {
    tree = await apiGet(cfg, "/tree");
  } catch (err) {
    const msg = describeError(err);
    return {
      sig: "error:" + msg,
      build: () => {
        menus.create({ id: ERROR_ID, title: "⚠ " + msg, contexts: MENU_CONTEXTS, enabled: false });
        menus.create({ id: CONFIG_ID, title: "⚙ Open settings…", contexts: MENU_CONTEXTS });
      },
    };
  }
  return {
    sig: "tree:" + JSON.stringify(tree),
    build: () => {
      menus.create({ id: ROOT_ID, title: "TTM Connect", contexts: MENU_CONTEXTS });
      if (tree.length) addNodes(tree, ROOT_ID);
      else menus.create({ id: "ttm-empty", parentId: ROOT_ID, title: "(no templates)", contexts: MENU_CONTEXTS, enabled: false });
      // Selection-only actions sit at the bottom, after a separator.
      menus.create({ id: SEP_ID, parentId: ROOT_ID, type: "separator", contexts: ["selection"] });
      menus.create({ id: CREATE_ID, parentId: ROOT_ID, title: "Create template from selection", contexts: ["selection"] });
      // Save the selection onto an existing template as one of its languages (protocol 3). Opens a
      // picker window; if the app is older than 2.8 the picker says so.
      menus.create({ id: SAVE_LANG_ID, parentId: ROOT_ID, title: "Save selection as language of…", contexts: ["selection"] });
    },
  };
}

function addNodes(nodes, parentId) {
  for (const node of nodes) {
    const title = node.name || "(unnamed)";
    if (node.type === "folder") {
      const id = "fld:" + node.id;
      menus.create({ id, parentId, ...itemProps("folder", title), contexts: MENU_CONTEXTS });
      if (node.children && node.children.length) addNodes(node.children, id);
    } else {
      addTemplate(node, parentId, title);
    }
  }
}

// A template in more than one language (protocol 3) becomes a submenu: one entry per language, the
// default first (as the app orders `languages`). Each entry's id carries the language id so the click
// fetches that language. A template with no `languages` array (single language, or a protocol-2 app)
// stays a single clickable item that inserts its default text.
function addTemplate(node, parentId, title) {
  const item = itemProps("template", title);
  const langs = Array.isArray(node.languages) && node.languages.length > 1 ? node.languages : null;
  if (!langs) {
    menus.create({ id: "tpl:" + node.id, parentId, ...item, contexts: MENU_CONTEXTS });
    return;
  }
  const sub = "tpl:" + node.id;
  menus.create({ id: sub, parentId, ...item, contexts: MENU_CONTEXTS });
  langs.forEach((l, i) => {
    const label = languageLabel(l.language) + (i === 0 ? " (default)" : "");
    menus.create({ id: `tpl:${node.id}:${l.id}`, parentId: sub, title: label, contexts: MENU_CONTEXTS });
  });
}

// ISO 639-1 code -> a readable name in the browser's UI language (e.g. "de" -> "German"), falling
// back to the raw code if the engine can't name it.
let langNames;
function languageLabel(code) {
  if (!code) return "(unknown)";
  try {
    langNames = langNames || new Intl.DisplayNames(undefined, { type: "language" });
    return langNames.of(code) || code;
  } catch {
    return code;
  }
}

// ---- click handling ----
menus.onClicked.addListener(async (info, tab) => {
  const id = info.menuItemId;

  if (id === CONFIG_ID) {
    api.runtime.openOptionsPage();
    return;
  }
  if (id === CREATE_ID) {
    await createTemplateFromSelection(tab, info);
    return;
  }
  if (id === SAVE_LANG_ID) {
    await openSaveLanguagePicker(tab, info);
    return;
  }
  if (typeof id === "string" && id.startsWith("tpl:")) await pasteTemplate(info, tab);
});

async function pasteTemplate(info, tab) {
  const id = info.menuItemId;
  // id is "tpl:<guid>" (insert the default) or "tpl:<guid>:<langId>" (insert one language). GUIDs
  // carry no ':', so the first ':' after the guid separates the optional language id.
  const rest = id.slice(4);
  const sep = rest.indexOf(":");
  const guid = sep >= 0 ? rest.slice(0, sep) : rest;
  const langId = sep >= 0 ? rest.slice(sep + 1) : null;
  const cfg = await getConfig();

  let profile = cfg.defaultProfile || "default";
  // Firefox provides modifier keys on menu clicks; Chromium does not (info.modifiers is undefined),
  // so Ctrl+click -> Plaintext lights up only where the browser supports it.
  if (info.modifiers && info.modifiers.includes("Ctrl")) profile = "marflow.plaintext";

  // Both are sent, so no /ping is needed first: a protocol 4 app takes the profile id over the mode, an
  // older one ignores the profile and goes by the mode name. "default" means the template's own.
  let path = `/template?id=${encodeURIComponent(guid)}&mode=${encodeURIComponent(modeForProfile(profile))}`;
  if (profile !== "default") path += `&profile=${encodeURIComponent(profile)}`;
  if (langId) path += `&langId=${encodeURIComponent(langId)}`;

  let tpl;
  try {
    tpl = await apiGet(cfg, path);
  } catch (err) {
    // 404 here means the template or language is gone (menu built from a stale tree) — refresh it.
    const msg = err.status === 404 ? "That template changed — menu refreshed, try again." : describeError(err);
    await notify(tab, info.frameId, "TTM Connect: " + msg);
    rebuildMenu(); // reflect the new state (e.g. app went offline) in the menu
    return;
  }

  await insertIntoPage(tab.id, info.frameId, {
    content: tpl.content,
    contentType: tpl.contentType,
    mode: tpl.mode,
    rtfWarnings: cfg.rtfWarnings,
    // Protocol 4: the asked profile (tpl.profile) isn't installed in the app, which sent its fallback.
    notice: tpl.missing
      ? `TTM Connect: the paste profile “${PROFILE_NAMES[tpl.profile] ?? tpl.profile}” isn't installed in TTM, so its fallback was pasted.`
      : "",
    // Firefox: lets the content script resolve the exact target via menus.getTargetElement(), which
    // works even for keyboard-invoked menus (Shift+F10) where focus has left the field.
    targetElementId: info.targetElementId,
  });
}

async function insertIntoPage(tabId, frameId, payload) {
  const target = { tabId };
  if (frameId != null) target.frameIds = [frameId];

  // Best-effort top-up injection. A declared content script is normally already in the frame — editor
  // frames with an opaque origin (about:srcdoc / data: / blob:, e.g. TinyMCE) included, reached via
  // match_origin_as_fallback — and executeScript into such a frame can throw. Don't bail on that: the
  // script that IS there must still get the message. On a genuinely restricted page there's simply no
  // receiver and the sendMessage catch below swallows it.
  try {
    await api.scripting.executeScript({ target, files: ["src/content.js"] });
  } catch {
    /* already present, or frame not injectable — deliver the message anyway */
  }
  try {
    const opts = frameId != null ? { frameId } : {};
    await api.tabs.sendMessage(tabId, { type: "ttm-insert", payload }, opts);
  } catch {
    /* frame gone / no receiver */
  }
}

// Create a template from the page's current selection, preserving formatting (HTML) where possible.
async function createTemplateFromSelection(tab, info) {
  if (!tab || tab.id == null) return;
  const cfg = await getConfig();
  const sel = await getSelectionHtml(tab.id, info.frameId);
  // Prefer the selection's HTML (keeps formatting); fall back to plain text.
  const content = sel.html && sel.html.trim() ? sel.html : sel.text || info.selectionText || "";
  if (!content.trim()) {
    await notify(tab, info.frameId, "TTM Connect: select some text first.");
    return;
  }
  try {
    const created = await apiPost(cfg, "/template", { content });
    await notify(tab, info.frameId, `TTM Connect: saved template “${created.name}”.`);
    rebuildMenu(); // the new template shows up in the menu
  } catch (err) {
    const msg = err.status === 404
      ? "creating templates needs a newer TextTemplateManager"
      : describeError(err);
    await notify(tab, info.frameId, "TTM Connect: " + msg);
  }
}

// Grab the selection and open the picker window, where the user chooses a template + language and the
// selection is saved onto it via POST /template/language. The picker does the save itself (it has the
// config and can reach the loopback origin) so it can show the app's refusals and let the user retry.
async function openSaveLanguagePicker(tab, info) {
  if (!tab || tab.id == null) return;
  const sel = await getSelectionHtml(tab.id, info.frameId);
  const html = sel.html && sel.html.trim() ? sel.html : "";
  const text = sel.text || info.selectionText || "";
  if (!html && !text.trim()) {
    await notify(tab, info.frameId, "TTM Connect: select some text first.");
    return;
  }
  try {
    await api.storage.session.set({ pendingLanguageSelection: { html, text, ts: Date.now() } });
  } catch {
    await notify(tab, info.frameId, "TTM Connect: couldn't open the picker.");
    return;
  }
  const url = api.runtime.getURL("src/picker.html");
  try {
    await api.windows.create({ url, type: "popup", width: 460, height: 640 });
  } catch {
    // Popup windows unavailable for some reason — fall back to a tab.
    try { await api.tabs.create({ url }); } catch { /* ignore */ }
  }
}

// Reads the current selection as HTML (and plain text) from the page/frame that was right-clicked.
async function getSelectionHtml(tabId, frameId) {
  const target = { tabId };
  if (frameId != null) target.frameIds = [frameId];
  try {
    const results = await api.scripting.executeScript({
      target,
      func: () => {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return { html: "", text: "" };
        const div = document.createElement("div");
        for (let i = 0; i < sel.rangeCount; i++) div.appendChild(sel.getRangeAt(i).cloneContents());
        return { html: div.innerHTML, text: sel.toString() };
      },
    });
    return results?.[0]?.result ?? { html: "", text: "" };
  } catch {
    return { html: "", text: "" };
  }
}

async function notify(tab, frameId, message) {
  if (!tab || tab.id == null) return;
  const target = { tabId: tab.id };
  if (frameId != null) target.frameIds = [frameId];
  try {
    await api.scripting.executeScript({ target, files: ["src/content.js"] });
  } catch {
    /* already present, or frame not injectable — try the message anyway */
  }
  try {
    const opts = frameId != null ? { frameId } : {};
    await api.tabs.sendMessage(tab.id, { type: "ttm-toast", message }, opts);
  } catch {
    /* ignore */
  }
}

// ---- rebuild triggers ----
// Keeping the menu fresh without polling hard:
//  - Firefox exposes menus.onShown, so we rebuild the instant the menu opens — always current.
//  - Chromium has no such event, so there we rebuild on window focus and tab switch (which almost
//    always happen between editing templates in the app and right-clicking in the browser), plus a
//    slow alarm as a backstop. Focus/tab events are debounced so rapid switching doesn't spam the app.

let lastRebuildAt = 0;
function requestRebuild() {
  const now = Date.now();
  if (now - lastRebuildAt < 1500) return;
  lastRebuildAt = now;
  rebuildMenu();
}

api.runtime.onInstalled.addListener(rebuildMenu);
api.runtime.onStartup?.addListener?.(rebuildMenu);
api.storage.onChanged.addListener((_changes, area) => {
  if (area === "local") rebuildMenu();
});

if (menus.onShown) {
  // Firefox: refresh right before the menu is displayed. Only push the update to the open menu if the
  // rebuild actually changed something (our menu shows in editable and selection contexts).
  menus.onShown.addListener(async (info) => {
    const c = info.contexts || [];
    if (!c.includes("editable") && !c.includes("selection")) return;
    const changed = await rebuildMenu();
    if (changed) { try { menus.refresh(); } catch { /* menu already closed */ } }
  });
} else {
  // Chromium: approximate "just opened" freshness from user activity (no extra permissions needed).
  api.windows?.onFocusChanged?.addListener((winId) => {
    if (winId !== api.windows.WINDOW_ID_NONE) requestRebuild();
  });
  api.tabs?.onActivated?.addListener(requestRebuild);
}

// Backstop. A published MV3 extension can't run an alarm faster than ~1 min (shorter periods are
// clamped), so the alarm's only job is to wake a sleeping service worker. While the worker is alive
// (i.e. during active use) a 15s interval gives the faster refresh; it re-arms on every worker start.
api.alarms.create("ttm-refresh", { periodInMinutes: 1 });
api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "ttm-refresh") rebuildMenu();
});
setInterval(rebuildMenu, 15000);

// Build once when the worker spins up.
migrateConfig().catch(() => {});
rebuildMenu();
