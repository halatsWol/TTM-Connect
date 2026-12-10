---
title: User manual
---

# User manual

TTM Connect brings your **Marflow Software · TextTemplateManager** templates into the browser. Right-click inside any editable field — a Jira comment, an email, a web form, a support ticket — and insert a saved template at the cursor, with its formatting intact. It's a companion for the desktop app and does nothing on its own.

## What you need

1. The **TextTemplateManager** desktop application (Windows). Get it from the [Microsoft Store](https://apps.microsoft.com/detail/9NMBSZLLLN6V) or [GitHub releases](https://github.com/halatsWol/TextTemplateManager-v2/releases), and run it. Its [documentation](https://software.kmarflow.com/TextTemplateManager-v2/) covers setup and the connector.
2. In the app, open **Settings ▸ General ▸ Browser extensions (beta)** and turn the connector on.
3. Note the **token** shown there — you'll paste it into the extension once — and the **port** if it isn't the default `47615`.

Insert and save need the template API the app exposes to the connector; **Create template from selection** needs TextTemplateManager with **API protocol 2 or newer**. The **template-language** features — inserting a specific language and **Save selection as language of…** — need **API protocol 3** (TextTemplateManager 2.8 or newer). **Paste profiles** in the options list, and the note about a missing profile, need **API protocol 4** (the TextTemplateManager release with paste profiles). With an older app everything else keeps working; only the newer features are unavailable.

## Install the extension

=== "Chrome / Edge"

    Install from the [Chrome Web Store](https://chrome.google.com/webstore/detail/jclopjpjdldbknjdhmjldehlkgbihlmi) or [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/ttm-connect/fbpmhopmnaoedcnbegdkpfblekhaindm), then pin it if you like — the extension has no toolbar popup, so you won't need the button for day-to-day use.

=== "Firefox"

    Install from [Firefox Add-ons (AMO)](https://addons.mozilla.org/addon/ttm-connect/).

Prefer to load it unpacked for development? See [Installing unpacked](#installing-unpacked-for-development) at the end.

## Pair it with the app

Open the extension's options — **Chrome/Edge:** Details ▸ Extension options; **Firefox:** the add-on's Preferences — and fill in the two values from the app:

[![The options page: port, token and Test connection](images/01-settings.png)](images/01-settings.png)

1. **Port** — prefilled with the app's default `47615`. Change it only if **Settings ▸ General ▸ Browser extensions** in the app shows another port.
2. **API token** — the token shown next to it. It's sent as the `x-ttm-token` header on every request.
3. Click **Test connection**. It should report **Connected to TTM**, with the running app's version and the API version in use. A second line in amber points out when the app and the extension support different API versions — for example, that a newer app adds paste profiles.
4. **Save**.

Your settings are stored per machine in the browser's local storage and persist across browser and extension updates. If you change the token in the app, update it here too.

## Insert a template

Click into any editable field, then open the context menu — by **right-click**, the keyboard **context-menu key**, or **Shift+F10** (Chrome, Edge and Firefox). Open **TTM Connect** and walk the submenu: it mirrors your folder tree in the app. Choosing a template fetches its rendered content from the app and inserts it at the cursor.

[![The template tree as a nested right-click menu](images/02-menu.png)](images/02-menu.png)

If the submenu shows **Configure…** instead of your templates, the extension isn't paired yet — go back to [Pair it with the app](#pair-it-with-the-app).

### Templates in several languages

A template that the app holds in more than one language opens as its own submenu instead of a single item: pick the language to insert, with the template's **default** language listed first. A plain template, or any template when you're on an app older than 2.8, stays a single click that inserts its default text. This needs **API protocol 3**.

## Paste profiles

Each template has its own paste profile in the app — HTML, HTML/Atlassian, Markdown, plain text, Auto, or a profile you installed in the app. The extension can defer to that, or enforce one profile for everything:

| Default paste profile | What happens |
| --- | --- |
| **App default** | Each template uses its own profile, set in the app. |
| Any specific profile | That profile is enforced for **every** template, whatever the app says. |

Set it on the options page. The list comes from the app: Auto, the profiles installed in the app by name, then HTML, Markdown and Plaintext. With an app older than API protocol 4 it shows the fixed paste modes instead (Auto, HTML/Jira, HTML, Markdown, Plaintext); if the app can't be reached, a built-in list. Rich web editors read HTML best — use **HTML/Atlassian** (Jira, Confluence) or **HTML** there.

If the chosen profile isn't installed in the app — say it was removed there — the app pastes the profile's fallback, and a short note on the page tells you so.

A paste mode saved by an earlier version of the extension is converted to the matching profile. RTF is gone: it becomes Plaintext, since web editors can't use RTF and the app now answers an RTF request as plain text.

[![A rich template inserted into a web editor, formatting kept](images/03-insert.png)](images/03-insert.png)

!!! note "Ctrl+click → plain text (Firefox only)"
    On **Firefox**, hold **Ctrl** and click a template to force a plain-text paste, whatever its profile. Chromium (Chrome/Edge) doesn't expose modifier keys to context-menu clicks, so there a click always uses the configured profile. See [Notes & limitations](#notes-limitations).

## Create a template from a selection

Select text on a page, then open **TTM Connect ▸ Create template from selection**. The selection is saved as a new template in the app, keeping its HTML formatting where possible, and appears in the menu. This needs TextTemplateManager with **API protocol 2 or newer**.

## Save a selection as a template language

To add a translation to a template you already have — rather than creating a separate one — select the text and open **TTM Connect ▸ Save selection as language of…**. A small picker window opens:

[![The Save-as-language picker: choose a language and a template](images/04-language.png)](images/04-language.png)

1. **Language** — choose the language the selection is in, or leave it on **Detect from selection** to have it guessed from the text.
2. **Template** — pick the template to add the language to. Folders expand and collapse with a click or the arrow keys; the hint next to each name lists the languages it already has.
3. **Save**.

The selection is saved onto that template as the chosen language — added if it's new, or replacing that language's text if it already has it. The template's **default** language is never changed from the browser; edit that in the app. If the app can't make the change it tells you why (for example the template is read-only, has unsaved edits open in the app, or you picked its default language). This needs **API protocol 3** (TextTemplateManager 2.8+).

## How the menu stays up to date

New or renamed templates appear in the menu on their own — you rarely need to do anything:

- It refreshes the moment the menu opens on **Firefox**, and on **Chrome/Edge** when you switch back to the browser or change tabs.
- It also refreshes on install, on startup and whenever you change settings.
- During active use a refresh runs every **15 seconds**, with a **1-minute** wake as the idle fallback (the shortest a published MV3 alarm allows).

## Settings reference

| Setting | Meaning |
| --- | --- |
| **Port** | The connector port from the app. `47615` (the app's default) unless changed. |
| **API token** | The `x-ttm-token` from the app. Empty by default. |
| **Default paste profile** | **App default** defers to each template's own profile; any other value is enforced for all templates. |

Settings live in the browser's `storage.local`, on your device, and survive browser and extension updates.

## Notes & limitations

- **Ctrl+click → plain text works on Firefox only.** Chromium doesn't pass modifier keys to context-menu clicks, so on Chrome/Edge a normal click always uses the configured default profile.
- **Keyboard context menu** works via the keyboard **context-menu key**, **Shift+F10**, and the mouse on Chrome, Edge and Firefox. On Firefox, Shift+F10 is handled by a content script the Firefox build registers, which is why the Firefox add-on asks for access to website data; the Chrome/Edge build needs no such permission.
- **No RTF.** The app answers an RTF request as plain text. If TextTemplateManager 2.9 or older still sends RTF (a template set to RTF), its text is pasted as plain text. Use **HTML/Atlassian** or **HTML** for rich web paste.
- TTM Connect talks only to the app on your own computer over the local loopback (`127.0.0.1`). If the app isn't running or the connector is off, the menu shows **Configure…** and nothing is fetched. See [Help & troubleshooting](help.md).

## Installing unpacked (for development)

=== "Chrome / Edge"

    1. Go to `chrome://extensions` (or `edge://extensions`).
    2. Turn on **Developer mode**.
    3. **Load unpacked** → select the `ttm-connect/` folder.
    4. Open the extension's **Options** and enter the port and token, then **Test connection**.

=== "Firefox"

    1. Go to `about:debugging#/runtime/this-firefox`.
    2. **Load Temporary Add-on…** → pick `manifest.json` in the folder.
    3. Open the add-on's **Preferences** and enter the port and token, then **Test connection**.

    Temporary add-ons are removed when Firefox restarts. For a persistent install, use the signed build from AMO.
