# Firefox / AMO — listing text (TTM Connect)

Copy each block into the matching field on addons.mozilla.org (Developer Hub).
Add-on ID (already in the manifest): `ttm-connect@kmarflow.com`

---

## Name
```
TTM Connect
```

## Summary  (max 250 characters)
```
Insert your Marflow Software - TextTemplateManager templates into any editable field — Jira comments, emails, web forms — straight from the right-click menu. Requires the free TextTemplateManager desktop app (Windows).
```

## Categories
Other  (pick a second if the form allows, e.g. Web Development)

---

## Description
```
TTM Connect brings your Marflow Software - TextTemplateManager templates into the browser. Right-click inside any editable field — a Jira comment, an email, a web form, a support ticket — and insert a saved template at the cursor, with its formatting intact.

FEATURES
• Your full template tree appears as a nested right-click menu, mirroring the folders in the desktop app. Folders carry a folder icon and templates a document icon, so you can tell them apart at a glance.
• Open the menu with a right-click, the keyboard context-menu key, or Shift+F10.
• Templates insert with the right formatting for the target — rich HTML (including output tuned for Jira and Confluence), Markdown, plain text, or a paste profile you installed in the app.
• Choose a default paste profile for everything, or let each template use its own. If a chosen profile isn't installed in the app, its fallback is pasted and a short note tells you so.
• Ctrl+click a template to paste it as plain text.
• Multi-language templates: a template kept in several languages opens as a submenu — pick the language to insert, with its default listed first.
• Select text on a page and choose "Create template from selection" to save it as a new template in the app, keeping its formatting.
• Choose "Save selection as language of…" to add a selection to an existing template as another language — pick the language, or let it be detected from the text. The template's default text is never changed.
• The menu refreshes automatically as you add or rename templates in the app.

REQUIREMENTS
TTM Connect is a companion for the TextTemplateManager desktop app — it does nothing on its own. You need:
1. The TextTemplateManager desktop application (Windows), from the Microsoft Store (https://apps.microsoft.com/detail/9NMBSZLLLN6V) or GitHub (https://github.com/halatsWol/TextTemplateManager-v2). Documentation: https://software.kmarflow.com/TextTemplateManager-v2/
2. In the app, turn on Settings > Integrations > "Enable browser connector", then copy the shown token into this add-on's preferences (the port is prefilled with the app's default 47615; change it only if the app shows another) and click "Test connection".
Paste profiles need TextTemplateManager 2.10 or newer, multi-language templates and "Save selection as language of…" 2.8 or newer; everything else also works with older versions.

HOW IT WORKS & PRIVACY
The add-on communicates only with the desktop app running on your own computer, over a local loopback connection (127.0.0.1). Nothing is sent to the internet, no account or login is involved, and there is no analytics or tracking of any kind. Your settings stay on your device.

Why "access your data for all websites"? When the menu is opened with the keyboard (Shift+F10), Firefox doesn't tell an add-on which field it belongs to. A small script on each page therefore notes the editable field the context menu was opened on, so the template lands in the right place. It reads no page content, stores nothing, and sends nothing anywhere.
```

---

## Screenshots and captions  (max 280 characters each)
Upload in this order from `store-assets/screenshots/`.

`01-settings.png`
```
Pair once: enter the token from the TextTemplateManager desktop app and click Test connection. The status shows the app and API version, and which features they support.
```

`02-menu.png`
```
Right-click any editable field to reach your templates. A multi-language template opens as a submenu, default language first; a folder icon marks folders.
```

`03-insert.png`
```
Templates arrive with their formatting intact (lists, links and panels), even in rich editors like Jira.
```

`04-language.png`
```
Save a selection as another language of an existing template: choose the template from the folder tree, then pick the language or let Detect read it from the text.
```

---

## Version / release notes  (v1.3.0)
```
• Paste profiles (needs TextTemplateManager 2.10+): the default paste setting lists the app's profiles — Auto, profiles installed in the app, HTML, Markdown, Plaintext — and pastes by profile. Older apps keep working with the fixed paste modes.
• If the chosen profile isn't installed in the app, the app pastes its fallback and a short note on the page says so.
• Your saved paste mode carries over as the matching profile; RTF becomes Plaintext. HTML/Jira is now called HTML/Atlassian.
• RTF is gone: no RTF option, warning or setting. Web editors can't use RTF; RTF from TextTemplateManager 2.9 or older is pasted as plain text.
• The port is prefilled with the app's default 47615, so pairing only needs the token.
• Test connection shows the API version in use, with a hint when the app and the add-on support different API versions.

Requires the free TextTemplateManager desktop app (Windows) — Microsoft Store (https://apps.microsoft.com/detail/9NMBSZLLLN6V) or https://github.com/halatsWol/TextTemplateManager-v2
```

---

## License
Custom license (All Rights Reserved) — the LICENSE file is included in the package.
Free to use and modify; may not be sold or offered as a service. Choose "Custom License" and, if a
text box is offered, paste the contents of LICENSE.

---

## Data collection (consent form)
Collects data? **No.** (Matches the manifest: `data_collection_permissions: { "required": ["none"] }`.)

---

## Source code / build tools
Answer **Yes** (a tool generates the per-browser manifest.json). Provide these build instructions
(and upload a zip of the project root: manifest.json, src/, icons/, scripts/build.mjs, package.ps1 —
excluding build/, dist/, store-assets/, node_modules/):

```
BUILD ENVIRONMENT
- Any OS (Windows, macOS, or Linux)
- Node.js 24 or newer — the only tool required
- No dependencies to install: scripts/build.mjs uses only Node's built-in modules (no npm install, no network)

WHAT THE BUILD DOES
The extension code (everything in src/: *.js, *.html, *.css) and icons/ ship verbatim — no minification, bundling, transpiling, or templating. The only generated file is manifest.json: scripts/build.mjs copies the repo's manifest.json and, for the Firefox target, sets the background key to { "scripts": ["src/background.js"] } (removing the Chrome-only "service_worker" key) while keeping everything else. The repo's manifest carries the dev version 0.0.0; a release build writes the release version into it from the RELEASE_VERSION environment variable (the git tag, e.g. v1.3.0).

STEPS TO REPRODUCE THE SUBMITTED PACKAGE
1. From the project root, run (with the submitted version):
       RELEASE_VERSION=v1.3.0 node scripts/build.mjs firefox
   (Windows PowerShell: $env:RELEASE_VERSION = "v1.3.0"; node scripts/build.mjs firefox)
   This writes build/firefox/ containing the generated manifest.json plus verbatim copies of src/ and icons/.
2. Zip the CONTENTS of build/firefox/ (so manifest.json is at the archive root), using forward-slash paths:
       cd build/firefox && zip -r ../../ttm-connect-firefox.zip .
   (On Windows you can instead run, after setting RELEASE_VERSION as above: ./package.ps1 -Target firefox)

The resulting archive is content-identical to the submitted add-on.
```

---

## Developer Comments  (Edit Listing > Technical Details; public)
```
TTM Connect needs the free TextTemplateManager desktop app (Windows) running on the same PC, with its browser connector turned on. Help and troubleshooting: https://software.kmarflow.com/TTM-Connect/help/

Found a bug? Report it on GitHub: https://github.com/halatsWol/TTM-Connect/issues/new?template=bug_report.yml
or by e-mail (no account needed): contact@kmarflow.com, subject "TTM Connect: problem report".

Please include:
- your Firefox version and the TTM Connect version
- the TextTemplateManager app version (Help > About)
- the steps that led to the problem, what you expected and what happened instead (exact message text)
- what "Test connection" reports in the add-on's preferences

GitHub issues are public, so don't post private template text there.

Ideas and feature requests: https://github.com/halatsWol/TTM-Connect/issues/new?template=feature_request.yml or by e-mail.

Security vulnerabilities: please report them privately, never as a public issue, by e-mail to contact@kmarflow.com or at https://github.com/halatsWol/TTM-Connect/security/advisories/new
```

---

## Whiteboard  (Edit Listing > Technical Details; reviewers only, kept across versions; keep under 3000 characters)
Version-independent testing info. What changed in a release goes into that version's Notes to Reviewer.

```
ABOUT
Companion for the Windows desktop app "Marflow Software - TextTemplateManager": inserts the user's saved templates into editable fields on web pages via the context menu. No standalone function, no account or login.

TEST SETUP (Windows)
The add-on talks only to the app's token-protected API on http://127.0.0.1:<port>. Free app: Microsoft Store (https://apps.microsoft.com/detail/9NMBSZLLLN6V) or GitHub (https://github.com/halatsWol/TextTemplateManager-v2/releases/latest).
1. In the app: Settings > Integrations > turn on "Enable browser connector"; note Port (default 47615) and Token.
2. Add-on Preferences: enter the Token (Port is prefilled) > "Test connection". Expected: "Connected to TTM v<version>, API v<n>" (v3 = app 2.8+, v4 = app 2.10+).
3. Create a few templates in a folder or two; give one a second language (app 2.8+).
Use a regular web page: no add-on scripts run on about: pages or AMO.

TEST STEPS
1. Right-click a text field: "TTM Connect" mirrors the app's template tree (folders with a folder icon). Click a template: it is inserted at the cursor.
2. Ctrl+click a template: plain-text paste (Firefox only). App 2.10+: Preferences list the app's profiles.
3. In a text field press Shift+F10 or the context-menu key > TTM Connect > a template: inserted into that field.
4. Select text > TTM Connect > "Create template from selection": saved as a new template in the app.
5. Languages (app 2.8+): the two-language template opens as a submenu, default first. Select text > TTM Connect > "Save selection as language of..." > pick a template and a language (or Detect) > Save. The default text stays unchanged.

WITHOUT THE APP (e.g. non-Windows)
Preferences load; "Test connection" reports the app unreachable (expected); a text field's menu shows "TTM Connect > Configure...". Beyond noting which field a context menu opens on, the add-on does nothing until a template is clicked.

PERMISSIONS
- host http://127.0.0.1/*: the only network access (the local app).
- content scripts (<all_urls>; plus *://*/* with match_origin_as_fallback, to reach same-origin about:srcdoc/data:/blob: editor frames such as TinyMCE's iframe): record which editable field a context menu opens on, since Firefox doesn't resolve the target of a Shift+F10 menu, and paste on a template click. Read no page content, store nothing, make no network requests.
- scripting + activeTab: only after a menu click, a one-shot paste or selection read in that tab/frame. Never on load.
- contextMenus: template menu. storage: settings; storage.session: picker selection (memory only). alarms: menu refresh.

DATA & PRIVACY
No data is collected or leaves the device; no analytics or tracking (data_collection_permissions: none). Port/Token: a local pairing secret, sent only to 127.0.0.1.

CODE & BUILD
All code is first-party and unminified; no remote code or third-party libraries. Only manifest.json is generated (scripts/build.mjs, Node 24, no dependencies); build steps are in the source submission.
```

---

## Notes to Reviewer  (max 3000 characters; per version: what changed, the testing steps live in the Whiteboard)
```
VERSION 1.3.0: CHANGES SINCE 1.2.3
- Connector API protocol 4 (paste profiles) of the TextTemplateManager desktop app; older app versions keep working.
- src/options.js / options.html: the default paste setting lists the app's paste profiles (GET /profiles on 127.0.0.1) and stores a profile id; settings saved as a paste mode are migrated. Port prefilled with 47615. Test connection shows the API version and, via a second /ping, whether the app offers a newer one. Removed the RTF notice and the RTF-warning setting.
- src/background.js: /template requests carry profile=<id> next to the legacy mode name; Ctrl+click asks for the Plaintext profile. Same one-time migration of the stored setting.
- src/content.js: removed the RTF paste path and its warning toast; RTF from older app versions is stripped to plain text. New toast when the app reports that the requested profile isn't installed.
- src/picker.js: protocol header bumped to 4, port default.

No new or changed permissions, content scripts or hosts (still http://127.0.0.1/* only). The version in the submitted manifest comes from the release tag (RELEASE_VERSION, see the build instructions). Test setup and steps are on the Whiteboard.
```
