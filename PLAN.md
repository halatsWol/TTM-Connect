# TTM Connect — Implementation Plan

MV3 browser extension that connects to the **Marflow Software - TextTemplateManager** desktop app's
loopback Browser Connector API and inserts text templates into editable fields (e.g. the Jira
comment editor) from the browser's right-click context menu.

Target browsers: **Chrome, Microsoft Edge (Chromium), and Firefox** from a single codebase.

---

## 1. Locked-in design decisions

| Concern | Decision |
|---|---|
| Manifest | MV3; `background` declares both `service_worker` (Chromium) and `scripts` (Firefox — this Firefox build hasn't enabled MV3 service workers yet). Classic script, no `type:module`. |
| Menu | Native context menu (`chrome.contextMenus` / `browser.menus`), `contexts:["editable"]` |
| Menu refresh | Firefox: rebuild on `menus.onShown` (instant). Chromium: rebuild on window-focus + tab-switch (debounced), since it has no `onShown`. Both: install/startup/save + a 15s interval while active + 1-min alarm to wake an idle worker. |
| Ctrl+click → Plaintext | Single shared handler reading `info.modifiers`. Works on Firefox; silently inert on Chrome/Edge (accepted restriction). |
| Insertion | Synthetic `paste` event (DataTransfer) → fallback `execCommand` → fallback `setRangeText` |
| RTF | Dropped. The app answers an RTF request as `text/plain` in every protocol; RTF still sent by TTM 2.9 and older is stripped to plain text. No RTF option, warning or setting. |
| Config store | `chrome.storage.local` (per-machine, persists across restarts/updates) |
| Defaults | `port = "47615"`, `token = ""`, `defaultProfile = "default"`, `defaultMode = "default"` (legacy name kept next to the profile id) |
| Scope (v1) | Context menu only — no toolbar popup / quick-search |
| Cross-engine shim | Vendored `webextension-polyfill` so one codebase uses `browser.*` everywhere |

---

## 2. The connector API (verified against the app source)

Base: `http://127.0.0.1:<port>/` (default port 47615), headers `x-ttm-token: <token>` and `x-ttm-protocol: 4`, CORS pre-approved for extension origins.

**Protocol negotiation:** the app answers the asked protocol capped at its newest; without the header it answers v2. v2 adds `POST /template` (create), v3 template languages (TTM 2.8+), v4 paste profiles. `/ping` reports the negotiated version.

- `GET /ping` → `{app, version, protocol}` — health/pairing. Test connection also asks with `x-ttm-protocol: 999` to learn the app's newest protocol, for the "newer API" hint.
- `GET /profiles` (v4 only) → `[{id, name, contentType}]`: Auto, the installed profiles by name, then HTML, Markdown, Plaintext (no RTF).
- `GET /pastemodes` → ordered `{id, label}`: `Auto, Jira, HTML, RTF, Markdown, Plaintext`. Used for the options list against apps older than v4, shown by profile id; RTF is left out.
- `GET /tree` → nested `{id, name, type:"folder"|"template", defaultMode?, source, children?}` — the menu. v3 adds `languages`, v4 adds `profile` (the template's own) and `missing: true` when that profile isn't installed.
- `GET /template?id=<guid>&mode=<mode>&profile=<id>[&langId=<id>]` → `{content, contentType, mode}`. `profile` (v4) wins over `mode`; `default` or empty means the template's own. A malformed `profile` is a 400. v4 replies add `profile` (what was asked for) and `missing: true` when it isn't installed and its fallback was sent; `mode` is the legacy name of what was asked for. An RTF request is answered as `text/plain`.

Profile ids: `marflow.auto`, `marflow.html`, `marflow.html-atlassian` (HTML/Atlassian, formerly HTML/Jira), `marflow.rtf`, `marflow.markdown`, `marflow.plaintext`; installed profiles have their own ids.

`contentType` → how to insert:

| contentType | profiles | insertion |
|---|---|---|
| `text/html` | Auto / HTML / HTML/Atlassian | synthetic paste with `text/html` |
| `text/markdown` | Markdown | insert markdown source as text |
| `text/plain` | Plaintext (and RTF requests) | insert as plain text |
| `application/rtf` | RTF from TTM 2.9 and older only | stripped to plain text, inserted as text |

**Default-profile setting → API:** each paste sends both `mode=<legacy name>` and, unless the setting is `default`, `profile=<id>`, so no `/ping` is needed first: a v4 app takes the profile, an older one ignores it and goes by the mode name. Installed profiles have no mode name and send `mode=default`. Ctrl+click (Firefox) asks for `marflow.plaintext` / `Plaintext` for that one click.

**Migration:** a stored `defaultMode` from before profiles becomes `defaultProfile`: Auto → `marflow.auto`, Jira → `marflow.html-atlassian`, HTML → `marflow.html`, Markdown → `marflow.markdown`, Plaintext and RTF → `marflow.plaintext`, `default` stays `default`. An old `rtfWarnings` value is ignored.

---

## 3. File layout

```
ttm-connect/
  manifest.json
  src/
    browser-polyfill.js   # vendored webextension-polyfill
    background.js         # service worker: menus, click routing, API fetch
    content.js            # insertion into focused editable
    options.html
    options.js
    options.css
  icons/
    icon-16.png  icon-32.png  icon-48.png  icon-128.png   # reused from TextTemplateManager
  README.md               # load-unpacked + packaging
  PLAN.md                 # this file
```

No build step / no npm. Plain JS, load unpacked directly.

---

## 4. manifest.json

```jsonc
{
  "manifest_version": 3,
  "name": "TTM Connect",
  "version": "0.1.0",
  "description": "Insert TextTemplateManager templates into editable fields from the context menu.",
  "permissions": ["contextMenus", "storage", "scripting", "activeTab"],
  "host_permissions": ["http://127.0.0.1/*"],   // match pattern ignores port -> any configured port
  "background": { "service_worker": "src/background.js", "scripts": ["src/background.js"] },
  "options_ui": { "page": "src/options.html", "open_in_tab": true },
  "icons": { "16": "icons/icon-16.png", "48": "icons/icon-48.png", "128": "icons/icon-128.png" },
  "browser_specific_settings": {
    "gecko": {
      "id": "ttm-connect@kmarflow.com",
      "strict_min_version": "142.0",   // first desktop (140) + Android (142) release with data_collection_permissions
      "data_collection_permissions": { "required": ["none"] }   // Firefox: required; "none" = collects no data
    }
  }
}
```

Notes:
- `host_permissions: ["http://127.0.0.1/*"]` covers any port (match patterns don't match on port).
- `background` carries both keys: Chromium reads `service_worker`, Firefox reads `scripts`
  (this Firefox build rejects MV3 `service_worker`). Each engine ignores the other's key. No
  `type:module` because `background.js` uses no `import`/`export`. Chrome may log a benign
  "unrecognized key" warning for `scripts`; it still loads.
- No static `content_scripts`; the content script is injected on demand via `scripting.executeScript`
  (uses `activeTab`, stays off unrelated pages).

---

## 5. Options page

Fields (stored in `storage.local`):
- **Port** — number, prefilled with 47615.
- **API token** — the `x-ttm-token`, default empty.
- **Default paste profile** — dropdown: `App default (per template)` + the list from `/profiles` (v4) or `/pastemodes` (older), or a built-in fallback list when the app is unreachable. A saved profile the list doesn't offer stays selectable, marked "(not listed by the app)". Saves `defaultProfile` and the matching `defaultMode`.
- **Test connection** — calls `/ping`; shows "Connected to TTM v<version>, API v<n>" and what that API adds, an amber hint when the app is older (newer TTM adds …) or offers a newer API than v4, a red warning for an unknown protocol, and reports 401 (bad token) / connection-refused (app not running) clearly.

On save: write `storage.local`; `storage.onChanged` in the background triggers `rebuildMenu()`.

---

## 6. Background service worker

- `getConfig()` / `saveConfig()` over `storage.local`; `baseUrl = http://127.0.0.1:${port}`.
- `api(path)` centralizes fetch + 401/403/404/connection-refused handling.
- `rebuildMenu()`:
  1. `menus.removeAll()`.
  2. If token/port empty → single item **"⚙ Configure TTM Connect…"** (opens options).
  3. Else fetch `/tree`; on failure → disabled **"⚠ Not connected — check settings"**.
  4. On success → recurse: folder ⇒ submenu parent, template ⇒ leaf `menuItemId = "tpl:<guid>"`.
- Rebuild triggers: `onInstalled`, `onStartup`, `storage.onChanged`, and a 1-min `chrome.alarms`
  backstop on both engines. For instant freshness: Firefox rebuilds on `menus.onShown` (+ `menus.refresh()`);
  Chromium rebuilds on `windows.onFocusChanged` and `tabs.onActivated` (debounced ~1.5s), which cover
  the usual "edited templates in the app, switched back to the browser" flow. Backstop: a 15s
  `setInterval` while the worker is alive, plus a 1-min `chrome.alarms` (the published-MV3 floor) to
  wake an idle worker.
- `menus.onClicked`:
  1. Ignore non-`tpl:*` ids.
  2. `profile = config.defaultProfile`; **if `info.modifiers?.includes("Ctrl")` → `profile = "marflow.plaintext"`** (Firefox only; `modifiers` is `undefined` on Chromium, so the line is a no-op there).
  3. `GET /template?id=<guid>&mode=<legacy name>&profile=<id>` (see §2).
  4. `scripting.executeScript` into `tab.id` + `info.frameId` (so Jira iframes work), then `tabs.sendMessage` the `{content, contentType, notice}` payload; `notice` is set when the reply has `missing: true`.

---

## 7. Content script — insertion

Receives `{content, contentType, notice}`; inserts into `document.activeElement`:

1. Not editable → show a brief on-page notice, bail.
2. `text/html` → build `DataTransfer` (`text/html` + plain-text fallback), dispatch
   `new ClipboardEvent("paste", {clipboardData, bubbles, cancelable})`. Handles ProseMirror (Jira),
   TipTap, Slate, CKEditor natively. No clipboard permission needed.
3. `text/markdown` / `text/plain`:
   - `<input>`/`<textarea>` → `setRangeText(...)` + dispatch `input`.
   - `contenteditable` → paste event with `text/plain`.
4. Fallbacks if nothing changed → `execCommand("insertHTML"|"insertText")`.
5. `application/rtf` (TTM 2.9 and older only) → strip to plain text (font/colour tables, control words, braces) and insert as text.
6. After a successful insert, show `notice` as a brief toast: the asked profile isn't installed in TTM, so its fallback was pasted.

---

## 8. Icons

Reuse the TextTemplateManager app icon (the rounded "TTM" tile, `design/logo/logo.svg` in the TTM v2 repo), copied into `icons/`:

| Extension slot | Source file |
|---|---|
| icon-16 | `Assets/Square44x44Logo.targetsize-16.png` |
| icon-32 | `Assets/Square44x44Logo.targetsize-32.png` |
| icon-48 | `Assets/Square44x44Logo.targetsize-48.png` |
| icon-128 | `design/logo/logo.svg` rendered at 96 px, centred on a transparent 128 px canvas |
| store-assets/promo/logo-hd | `Assets/AppIcon.TargetSize-512.png` |

---

## 9. Testing (against the running app: use the port + token shown in the desktop app's settings)

1. Chrome: `chrome://extensions` → Developer mode → Load unpacked → `ttm-connect/`.
2. Options → set token (port prefilled) → **Test connection** → expect `Connected to TTM v<version>, API v4`.
3. Right-click a `<textarea>` → tree renders as nested submenus.
4. Click a template → verify insert; try each default paste profile, and one that isn't installed (expect the fallback and the note).
5. Jira comment editor → insert an HTML/Jira template → verify formatting/panels survive.
6. Firefox: `about:debugging` → Load Temporary Add-on → `manifest.json`; repeat + Ctrl+click → plaintext.
7. Edge: same as Chrome; confirm Ctrl+click is inert, everything else works.

---

## 10. Packaging

- Chrome / Edge: zip folder → store upload (or internal unpacked/CRX).
- Firefox: zip → sign via AMO / `web-ext sign` (uses `gecko.id`).
