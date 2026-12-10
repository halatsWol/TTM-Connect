# TTM Connect

An MV3 browser extension (Chrome, Edge, Firefox) that connects to the **Marflow Software -
TextTemplateManager** desktop app and inserts text templates into editable fields — e.g. a Jira
comment editor — from the browser's right-click context menu.

See [PLAN.md](PLAN.md) for the full design.

## Install

- **Google Chrome / Chromium** — [Chrome Web Store](https://chrome.google.com/webstore/detail/jclopjpjdldbknjdhmjldehlkgbihlmi)
- **Microsoft Edge** — [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/ttm-connect/fbpmhopmnaoedcnbegdkpfblekhaindm)
- **Mozilla Firefox** — [Firefox Add-ons (AMO)](https://addons.mozilla.org/addon/ttm-connect/)

## What it does

- Open the **TTM Connect** submenu from any editable field — by mouse right-click or the keyboard
  context-menu key — and it mirrors your template tree.
- Choosing a template fetches its rendered content from the app and inserts it at the cursor.
- A template that exists in **several languages** opens as a submenu — pick a language to insert, with
  the default listed first (needs TextTemplateManager with API **protocol 3**, i.e. 2.8+).
- The paste profile is configurable (see settings): each template's own, or one for all. With TextTemplateManager on API **protocol 4** (2.10+) the list shows the app's paste profiles, including installed ones; with older apps it shows the fixed modes. **Firefox only**: Ctrl+click a template to force Plaintext.
- If the chosen profile isn't installed in the app, the app pastes its fallback and the page shows a short note.
- Select text on a page → **TTM Connect ▸ Create template from selection** saves it as a new
  template in the app, keeping HTML formatting where possible (needs TextTemplateManager with API
  protocol 2+).
- Select text → **TTM Connect ▸ Save selection as language of…** opens a picker to save the selection
  onto an *existing* template as one of its languages (the default text is never touched). Pick the
  template and a language — or **Detect** it from the selection (needs API **protocol 3**).

## Prerequisites

1. Install and run the **Marflow Software - TextTemplateManager** desktop app (Windows) — get it from
   the [Microsoft Store](https://apps.microsoft.com/detail/9NMBSZLLLN6V) or
   [GitHub releases](https://github.com/halatsWol/TextTemplateManager-v2/releases), and see its
   [documentation](https://software.kmarflow.com/TextTemplateManager-v2/).
2. In the app, enable the connector under **Settings ▸ General ▸ Browser extensions (beta)**.
3. Note the **token** shown there, and the **port** if it isn't the default 47615.

## Install (unpacked, for development)

### Chrome / Edge
1. Go to `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. **Load unpacked** → select this `ttm-connect/` folder.
4. Open the extension's **Options** (Details ▸ Extension options) and enter the port + token, then
   **Test connection**.

### Firefox
1. Go to `about:debugging#/runtime/this-firefox`.
2. **Load Temporary Add-on…** → pick `manifest.json` in this folder.
3. Open the add-on's **Preferences** and enter the port + token, then **Test connection**.

   (Temporary add-ons are removed when Firefox restarts. For a persistent install, sign the package
   via AMO / `web-ext sign`.)

## Settings

| Setting | Meaning |
| --- | --- |
| **Port** | The connector port from the app. 47615 (the app's default) unless changed. |
| **API token** | The `x-ttm-token` from the app. Empty by default. |
| **Default paste profile** | `App default` defers to each template's own profile; any other value is enforced for all templates. Settings saved by earlier versions as a paste mode are converted to the matching profile (RTF becomes Plaintext). |

**Test connection** shows the app version and the API version in use, and a hint when the app and the extension support different API versions.

Settings are stored per-machine in `storage.local` and persist across browser and extension updates.

## Notes & limitations

- **Ctrl+click → Plaintext** works on Firefox only. Chromium doesn't expose modifier keys to context menu clicks, so on Chrome/Edge a normal click always uses the configured default profile.
- **Keyboard context menu:** works via the keyboard **context-menu key**, **Shift+F10**, and the
  mouse on Chrome, Edge, and Firefox. On Firefox, Shift+F10 is handled by a content script the Firefox
  build registers (the `contextmenu` DOM event captures the field, which the click path can't on that
  key) — this is why the **Firefox** package asks for access to website data. The Chrome/Edge package
  carries no such permission; there Shift+F10 already resolved the field without it.
- **No RTF:** the app answers an RTF request as plain text. If TextTemplateManager 2.9 or older still sends RTF (a template set to RTF), its text is pasted as plain text. Use **HTML/Atlassian** or **HTML** for rich web paste.
- The template menu refreshes the moment it opens on Firefox, and on Chrome/Edge when you switch back
  to the browser or change tabs — plus on install/startup and settings change. A 15-second refresh
  runs during active use, with a 1-minute wake as the idle fallback (the shortest a published MV3
  alarm allows). In normal use, new or renamed templates appear right away.

## Building store packages

The repo's `manifest.json` carries **both** background keys so the folder loads unpacked on either
engine. Packaging tailors a manifest per browser so each store gets only what it uses:

| Package | `background` | Firefox `gecko` block |
| --- | --- | --- |
| `ttm-connect-chromium-v<version>.zip` | `service_worker` | removed |
| `ttm-connect-firefox-v<version>.zip` | `scripts` (event page) | kept |

### Locally (Windows)

```powershell
./package.ps1            # both browsers -> dist/
./package.ps1 -Target firefox   # just one
```

Requires Node.js (it runs the shared manifest transform in `scripts/build.mjs`); zipping uses the
built-in `Compress-Archive`.

### In CI (GitHub Actions)

`.github/workflows/package.yml`:
- **Push a tag** `vX.Y.Z` → builds both zips, attaches them to a GitHub Release, then runs the
  store-publish jobs.
- **Run manually** (Actions ▸ Package extension ▸ Run workflow) → uploads the zips as build
  artifacts only (never publishes).

The tag is the version: CI writes it into the packaged manifests. The repo's `manifest.json` keeps the dev version `0.0.0`, which local builds and unpacked loads show.

## Publishing to stores (CI)

On a tag push the workflow publishes to the Chrome Web Store, Edge Add-ons, and AMO (Firefox,
listed). Each publish job runs **only on tags** and uses a GitHub **Environment** named
`store-release` — add required reviewers under Settings ▸ Environments to gate publishing behind a
manual approval.

**Choosing which stores to publish (via the tag message).** Use an **annotated** tag (`git tag -a`)
and add a `publish:` (or `stores:`) line to its message to limit the targets:

```bash
git tag -a v1.0.1 -m "publish: chrome firefox"   # only Chrome + Firefox
git push origin v1.0.1
```

- No `publish:` line → all three stores (the default; a plain/lightweight tag also means "all").
- `publish: none` (or `skip`) → build the zips and cut the GitHub Release, but publish to **no** store.
- Recognised names (space/comma separated): `chrome` (aka `chromium`, `cws`), `edge`,
  `firefox` (aka `ff`, `amo`), and `all`.

The build + GitHub Release always run regardless; only the store-publish jobs are gated.

Add these repository secrets (Settings ▸ Secrets and variables ▸ Actions) before tagging:

| Store | Secrets |
| --- | --- |
| Chrome Web Store | `CWS_EXTENSION_ID`, `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, `CWS_REFRESH_TOKEN` |
| Edge Add-ons | `EDGE_PRODUCT_ID`, `EDGE_CLIENT_ID`, `EDGE_API_KEY` |
| Firefox / AMO | `AMO_JWT_ISSUER`, `AMO_JWT_SECRET` |

**One-time setup — the listing must exist first.** These jobs publish *updates*; the initial store
listing has to be created once by hand (it needs metadata, screenshots, and category selection the
APIs don't supply):
- **Chrome:** create the item in the Web Store dashboard to obtain `CWS_EXTENSION_ID`; generate
  OAuth credentials for the Web Store API for the other three secrets.
- **Edge:** submit once in Partner Center to get `EDGE_PRODUCT_ID`; create API credentials there.
- **Firefox:** create the listed add-on once on AMO; get the API key/secret from
  *Manage API Keys*.

Notes:
- Missing secrets make the relevant publish job fail (loudly) — the build + GitHub Release still
  succeed. Add secrets only for the stores you're ready to publish to.
- Edge publishing calls the Microsoft Edge Add-ons API v1.1 directly with `curl` (no third-party
  action) — upload → poll → publish → poll, with retries for the API's intermittent 5xx responses.
- Chrome/Edge publish the **chromium** package; Firefox submits the **firefox** package.

### Store submission

- **Chrome / Edge:** upload the chromium zip to the Chrome Web Store / Edge Add-ons dashboard.
- **Firefox:** upload the firefox zip to AMO, or sign it with `web-ext sign` (the manifest's
  `gecko.id` is set). Store any signing keys outside the repo — `.gitignore` already excludes
  `*.pem`, `*.p12`, and `web-ext-key.json`.

Ready-made listing assets (screenshots, promo tiles) live in [`store-assets/`](store-assets/).

## License

TTM Connect is licensed under the **TTM Connect License** — see [LICENSE](LICENSE).
Copyright © 2026 Marflow Software (Wolfram Halatschek).

You may use, run, copy, and modify it for free (including internally within an organization), but you
may **not** sell it or provide it to others as, or as part of, a service. For any use beyond the
license, contact Marflow Software (contact@kmarflow.com).
