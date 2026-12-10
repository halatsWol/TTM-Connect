// TTM Connect — content script (injected on demand via scripting.executeScript).
//
// Inserts rendered template content into the focused editable element. Kept idempotent so repeated
// injection doesn't stack listeners.
(() => {
  if (window.__ttmConnectLoaded) return;
  window.__ttmConnectLoaded = true;

  const api = globalThis.browser ?? globalThis.chrome;

  api.runtime.onMessage.addListener((msg) => {
    if (!msg) return;
    if (msg.type === "ttm-insert") handleInsert(msg.payload);
    else if (msg.type === "ttm-toast") toast(msg.message);
  });

  // Record the element the context menu was opened on, straight from the DOM `contextmenu` event.
  // That event fires for a mouse right-click, the Menu key AND Shift+F10 — so it captures the field
  // before focus moves. It's the fix for Shift+F10 on Firefox: on that path focus has already left
  // the field by the time the menu is clicked and menus.getTargetElement() doesn't resolve it. Only
  // meaningful when this runs as a persistent content script (manifest `content_scripts`, Firefox
  // build); when injected on demand after the click it's simply never populated in time, which is
  // fine — the other resolution paths still apply.
  let lastContextTarget = null;
  let lastContextAt = 0;
  document.addEventListener(
    "contextmenu",
    (e) => {
      const path = typeof e.composedPath === "function" ? e.composedPath() : null;
      const node = path && path.length ? path[0] : e.target;
      const host = editableHost(node);
      lastContextTarget = host || null;
      lastContextAt = host ? Date.now() : 0;
    },
    true,
  );

  function handleInsert(payload) {
    resolveTarget(payload.targetElementId).then((el) => {
      if (!el) {
        toast("TTM Connect: click into a text field first, then pick a template.");
        return;
      }
      el.focus();

      const { content, contentType, rtfWarnings } = payload;
      let ok;
      if (contentType === "text/html") {
        // Defense in depth: strip anything executable before inserting app HTML into the page, in case
        // the target is a plain contenteditable (which, unlike Jira's editor, won't sanitize on paste).
        const safe = sanitizeHtml(content);
        ok = pasteRich(el, safe, htmlToPlain(safe));
      } else if (contentType === "application/rtf") {
        ok = pasteRtf(el, content);
        if (rtfWarnings) {
          toast("Pasted as RTF — many web editors can't render RTF and may show plain text instead.");
        }
      } else {
        // text/plain, text/markdown — insert the source as plain text.
        ok = insertPlain(el, content);
      }

      if (!ok) toast("TTM Connect: couldn't insert into this field.");
      else if (payload.notice) toast(payload.notice);
    });
  }

  // Resolve the editable to insert into.
  //  - Firefox exposes menus.getTargetElement(), which returns the exact element the menu was opened
  //    on regardless of focus — so it works for keyboard-invoked menus (Shift+F10 / Menu key) where
  //    document.activeElement has already left the field.
  //  - Chrome has no such API, so there we poll document.activeElement briefly (focus can return to
  //    the field a frame or two after a keyboard-dismissed menu). With the mouse this resolves at once.
  function resolveTarget(targetElementId) {
    const menusApi = api.menus || api.contextMenus;
    if (targetElementId != null && menusApi && typeof menusApi.getTargetElement === "function") {
      try {
        const el = editableHost(menusApi.getTargetElement(targetElementId));
        if (el) return Promise.resolve(el);
      } catch { /* fall through */ }
    }
    // Shift+F10 (Firefox): the above can't resolve the field, but the contextmenu event just did —
    // use it while it's fresh and the element is still an editable in the document.
    if (
      lastContextTarget &&
      lastContextTarget.isConnected &&
      isEditable(lastContextTarget) &&
      Date.now() - lastContextAt < 8000
    ) {
      return Promise.resolve(lastContextTarget);
    }
    return new Promise((resolve) => {
      let tries = 0;
      const check = () => {
        const el = document.activeElement;
        if (isEditable(el)) return resolve(el);
        if (++tries >= 15) return resolve(null);
        setTimeout(check, 16);
      };
      check();
    });
  }

  // From a context-menu target node, find the editable to act on: the input/textarea itself, or the
  // top of the contenteditable region it lives in.
  function editableHost(node) {
    let el = node && node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return null;
    if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return isEditable(el) ? el : null;
    if (el.isContentEditable) {
      let host = el;
      while (host.parentElement && host.parentElement.isContentEditable) host = host.parentElement;
      return host;
    }
    return null;
  }

  // ---- editability ----
  function isEditable(el) {
    if (!el) return false;
    const tag = el.tagName;
    if (tag === "TEXTAREA") return !el.disabled && !el.readOnly;
    if (tag === "INPUT") {
      if (el.disabled || el.readOnly) return false;
      return /^(text|search|url|tel|email|password|number|)$/i.test(el.type || "text");
    }
    return el.isContentEditable;
  }

  // ---- rich (HTML) ----
  function pasteRich(el, html, plain) {
    // Plain fields (input/textarea) can't hold markup. Insert the text form directly — with its line
    // breaks intact (htmlToPlain rebuilds them) — instead of firing a synthetic rich paste, which a
    // page's own paste handler can swallow and reinsert wrong (ServiceNow's journal textarea flattens
    // the newlines that way).
    if (!el.isContentEditable) return insertPlain(el, plain);

    const dt = new DataTransfer();
    dt.setData("text/html", html);
    dt.setData("text/plain", plain);
    if (firePaste(el, dt)) return true;

    // Fallbacks for a contenteditable that didn't consume the paste.
    if (execInsert("insertHTML", html)) return true;
    return insertPlain(el, plain);
  }

  // ---- RTF (kept as RTF; text/plain fallback is a best-effort strip) ----
  function pasteRtf(el, rtf) {
    const plain = stripRtf(rtf);
    // input/textarea can't hold RTF — insert the plain-text form (newlines preserved) directly.
    if (!el.isContentEditable) return insertPlain(el, plain);

    const dt = new DataTransfer();
    dt.setData("text/rtf", rtf);
    dt.setData("text/plain", plain);
    if (firePaste(el, dt)) return true;
    return insertPlain(el, plain);
  }

  // ---- plain text ----
  function insertPlain(el, text) {
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      if (typeof el.setRangeText === "function") {
        el.setRangeText(text, start, end, "end");
      } else {
        el.value = el.value.slice(0, start) + text + el.value.slice(end);
      }
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    }
    // contenteditable
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    if (firePaste(el, dt)) return true;
    return execInsert("insertText", text);
  }

  // ---- low-level insertion helpers ----
  function firePaste(el, dataTransfer) {
    el.focus();
    let ev;
    try {
      ev = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dataTransfer });
    } catch {
      ev = null;
    }
    // Some engines drop clipboardData passed to the constructor; force it on.
    if (ev && ev.clipboardData !== dataTransfer) {
      try {
        Object.defineProperty(ev, "clipboardData", { value: dataTransfer });
      } catch {
        ev = null;
      }
    }
    if (!ev) return false;
    // dispatchEvent returns false when a listener called preventDefault — i.e. the editor consumed it.
    const notCancelled = el.dispatchEvent(ev);
    return !notCancelled;
  }

  function execInsert(command, value) {
    try {
      return document.execCommand(command, false, value);
    } catch {
      return false;
    }
  }

  // ---- text utilities ----
  // HTML -> plain text that keeps the line structure a plain field (input/textarea) would otherwise
  // lose: textContent alone drops every block boundary and <br>. Walk the tree, turn <br> and the edges
  // of block elements into newlines, and render like a browser would — collapse whitespace-only
  // indentation between tags (but keep <pre> verbatim) so pretty-printed source doesn't add blank lines.
  const PLAIN_BLOCK_TAGS = new Set([
    "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "DD", "DIV", "DL", "DT", "FIGCAPTION", "FIGURE",
    "FOOTER", "H1", "H2", "H3", "H4", "H5", "H6", "HEADER", "HR", "LI", "MAIN", "NAV", "OL", "P",
    "PRE", "SECTION", "TABLE", "TBODY", "TD", "TFOOT", "TH", "THEAD", "TR", "UL",
  ]);
  function htmlToPlain(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    if (!doc.body) return "";
    let out = "";
    let preDepth = 0;
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          const t = child.nodeValue || "";
          if (preDepth > 0) out += t;              // inside <pre>: keep every space and newline
          else if (!/^\s*$/.test(t)) out += t;     // real text: keep as-is
          else if (!/\n/.test(t)) out += t;        // inter-tag whitespace: keep only an inline space
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          const tag = child.tagName;
          if (tag === "BR") { out += "\n"; continue; }
          const block = PLAIN_BLOCK_TAGS.has(tag);
          if (block && out.length && !out.endsWith("\n")) out += "\n";
          if (tag === "PRE") preDepth++;
          walk(child);
          if (tag === "PRE") preDepth--;
          if (block && !out.endsWith("\n")) out += "\n";
        }
      }
    };
    walk(doc.body);
    return out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/^\s+|\s+$/g, "");
  }

  // Two-stage HTML sanitizer, ported from the desktop app's HtmlSanitizer so both sides of the
  // connector treat template HTML identically. Stage 1 is an allow-list (only known-good formatting
  // elements/attributes survive; active/remote-loading elements are dropped with their contents,
  // everything else is unwrapped keeping its text). Stage 2 is an independent deny-list pass over the
  // re-parsed output, catching anything a serialization round-trip could resurrect (mutation-XSS).
  // Parsing is done with DOMParser, which builds an INERT document (no script/resource loading), and
  // text nodes are never touched, so escaped code samples in <pre>/<code> pass through unchanged.
  const ALLOWED_TAGS = new Set([
    "p", "div", "span", "br", "hr", "blockquote", "pre", "code",
    "h1", "h2", "h3", "h4", "h5", "h6",
    "strong", "b", "em", "i", "u", "s", "strike", "del", "ins", "mark",
    "sub", "sup", "small", "abbr", "cite", "q", "kbd", "samp", "var", "wbr",
    "ul", "ol", "li",
    "table", "thead", "tbody", "tfoot", "tr", "td", "th", "caption", "colgroup", "col",
    "a",
  ]);
  const DROP_WITH_CONTENT = new Set([
    "script", "style", "iframe", "object", "embed", "applet", "noscript", "template",
    "link", "meta", "base", "title", "head", "form", "input", "button", "select", "option",
    "optgroup", "textarea", "frame", "frameset", "svg", "math", "canvas", "video", "audio",
    "source", "track", "img", "picture", "map", "area", "portal",
    "xmp", "plaintext", "listing", "noembed", "noframes",
  ]);
  const GLOBAL_ATTRS = new Set(["class", "style", "title", "dir", "lang", "align"]);
  const TAG_ATTRS = {
    a: new Set(["href", "target", "rel"]),
    ol: new Set(["start", "type"]),
    td: new Set(["colspan", "rowspan", "colwidth", "headers", "scope", "valign", "width"]),
    th: new Set(["colspan", "rowspan", "colwidth", "headers", "scope", "valign", "width"]),
    col: new Set(["span", "width"]),
    colgroup: new Set(["span", "width"]),
  };
  const ALLOWED_SCHEMES = ["http:", "https:", "mailto:", "tel:"];
  const SAFE_STYLE_PROPS = new Set([
    "color", "background-color", "text-align", "width", "height",
    "font-weight", "font-style", "text-decoration", "text-decoration-line", "vertical-align",
  ]);
  const DANGEROUS_STYLE = /expression\s*\(|javascript\s*:|vbscript\s*:|-moz-binding|behavior\s*:|@import|url\s*\(\s*['"]?\s*(?:javascript|vbscript|data)\s*:/i;
  const DENY_TAGS = new Set([
    "script", "style", "iframe", "frame", "frameset", "object", "embed", "applet", "base",
    "basefont", "meta", "link", "form", "svg", "math", "noscript", "template", "title", "head",
    "xml", "isindex", "marquee", "blink", "listing", "xmp", "plaintext", "portal",
  ]);
  const DANGEROUS_SCHEMES = [
    "javascript:", "vbscript:", "livescript:", "mocha:",
    "data:text/html", "data:application", "data:image/svg",
  ];

  function sanitizeHtml(html) {
    if (!html) return html || "";
    return denyListPass(allowListPass(html));
  }

  // ---- Stage 1: allow-list ----
  function allowListPass(html) {
    let doc;
    try { doc = new DOMParser().parseFromString(html, "text/html"); } catch { return ""; }
    if (!doc || !doc.body) return "";
    sanitizeNode(doc.body);
    return doc.body.innerHTML;
  }

  function sanitizeNode(parent) {
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === Node.COMMENT_NODE) {
        child.remove();
      } else if (child.nodeType === Node.TEXT_NODE) {
        // keep — code samples live here
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const name = child.tagName.toLowerCase();
        if (DROP_WITH_CONTENT.has(name)) {
          child.remove();
        } else if (ALLOWED_TAGS.has(name)) {
          filterAttributes(child, name);
          sanitizeNode(child);
        } else {
          sanitizeNode(child);   // clean subtree first
          unwrap(parent, child); // then strip the tag, keeping its text
        }
      } else {
        child.remove(); // CDATA / processing instructions etc.
      }
    }
  }

  function unwrap(parent, element) {
    while (element.firstChild) parent.insertBefore(element.firstChild, element);
    element.remove();
  }

  function filterAttributes(el, tag) {
    for (const attr of Array.from(el.attributes)) {
      const an = attr.name.toLowerCase();
      if (!isAttrAllowed(tag, an)) { el.removeAttribute(attr.name); continue; }
      if (an === "style") {
        const cleaned = sanitizeStyle(attr.value);
        if (cleaned.length === 0) el.removeAttribute(attr.name); else el.setAttribute("style", cleaned);
        continue;
      }
      if (an === "href" && !isAllowedUrl(attr.value)) { el.removeAttribute(attr.name); continue; }
    }
    // Links opening a new context get rel="noopener noreferrer" (reverse tab-nabbing).
    if (tag === "a" && el.hasAttribute("target")) ensureSafeRel(el);
  }

  function isAttrAllowed(tag, attr) {
    if (attr.startsWith("on")) return false;
    if (attr.startsWith("data-")) return true;
    if (GLOBAL_ATTRS.has(attr)) return true;
    const set = TAG_ATTRS[tag];
    return !!set && set.has(attr);
  }

  function isAllowedUrl(value) {
    if (!value || !value.trim()) return true;
    let v = decodeEntities(value).replace(/[\s\x00-\x1f\x7f-\x9f]/g, "");
    const colon = v.indexOf(":");
    if (colon < 0) return true;               // relative / anchor / query
    const slash = v.indexOf("/");
    if (slash >= 0 && slash < colon) return true; // ':' is in the path, not a scheme
    const lower = v.toLowerCase();
    return ALLOWED_SCHEMES.some((s) => lower.startsWith(s));
  }

  function sanitizeStyle(style) {
    if (!style || !style.trim()) return "";
    const kept = [];
    for (const decl of style.split(";")) {
      if (!decl.trim()) continue;
      const colon = decl.indexOf(":");
      if (colon <= 0) continue;
      const prop = decl.slice(0, colon).trim().toLowerCase();
      const val = decl.slice(colon + 1).trim();
      if (!val || !SAFE_STYLE_PROPS.has(prop) || hasUnsafeStyleValue(val)) continue;
      kept.push(prop + ": " + val);
    }
    return kept.join("; ");
  }

  function hasUnsafeStyleValue(val) {
    if (/["'<>\\{}]/.test(val)) return true;
    const v = val.toLowerCase();
    return v.includes("url(") || v.includes("expression") || v.includes("javascript:") ||
      v.includes("vbscript:") || v.includes("-moz-binding") || v.includes("behavior:") ||
      v.includes("@import") || v.includes("/*");
  }

  function ensureSafeRel(a) {
    const tokens = (a.getAttribute("rel") || "").split(/\s+/).filter(Boolean).map((t) => t.toLowerCase());
    if (!tokens.includes("noopener")) tokens.push("noopener");
    if (!tokens.includes("noreferrer")) tokens.push("noreferrer");
    a.setAttribute("rel", tokens.join(" "));
  }

  // ---- Stage 2: deny-list hardening ----
  function denyListPass(html) {
    if (!html) return "";
    let doc;
    try { doc = new DOMParser().parseFromString(html, "text/html"); } catch { return ""; }
    if (!doc || !doc.body) return "";

    // Remove denied elements (with contents) and comments — re-parse deliberately catches markup a
    // round-trip could revive.
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_COMMENT);
    const remove = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === Node.COMMENT_NODE) remove.push(n);
      else if (DENY_TAGS.has(n.tagName.toLowerCase())) remove.push(n);
    }
    for (const n of remove) n.remove();

    // Strip dangerous attributes from whatever remains.
    for (const el of Array.from(doc.body.querySelectorAll("*"))) {
      for (const attr of Array.from(el.attributes)) {
        const an = attr.name.toLowerCase();
        if (an.startsWith("on")) { el.removeAttribute(attr.name); continue; }
        if (an === "style" && DANGEROUS_STYLE.test(attr.value || "")) { el.removeAttribute(attr.name); continue; }
        if (startsWithDangerousScheme(decodeForScan(attr.value))) el.removeAttribute(attr.name);
      }
    }
    return doc.body.innerHTML;
  }

  // Decode entities (as RCDATA in a <textarea> of an inert DOMParser document, so tags never parse)
  // and strip whitespace/control/NUL so an obfuscated scheme can't hide from the checks. "<" is
  // pre-escaped so "</textarea>" can't end it early, the parser eats the leading "\n", and NULs go
  // first since a document parse would turn them into U+FFFD.
  function decodeEntities(str) {
    const doc = new DOMParser().parseFromString(
      "<textarea>\n" + String(str).replace(/\0/g, "").replace(/</g, "&lt;") + "</textarea>", "text/html");
    const ta = doc.querySelector("textarea");
    return ta ? ta.value : "";
  }
  function decodeForScan(value) {
    if (!value) return "";
    return decodeEntities(value).replace(/[\s\x00-\x1f\x7f-\x9f]/g, "");
  }
  function startsWithDangerousScheme(decoded) {
    const d = decoded.toLowerCase();
    return DANGEROUS_SCHEMES.some((s) => d.startsWith(s));
  }

  function stripRtf(rtf) {
    // Best-effort RTF -> text: drop hidden groups, control words, and braces, unescape hex bytes.
    // \par/\pard and \line become newlines; a control word's single trailing delimiter space is eaten
    // so "\par Text" doesn't leave a stray leading space on the next line.
    return rtf
      .replace(/\{\\\*[^{}]*\}/g, "")
      .replace(/\\'[0-9a-fA-F]{2}/g, "")
      .replace(/\\par[d]?\b ?/g, "\n")
      .replace(/\\line\b ?/g, "\n")
      .replace(/\\tab\b ?/g, "\t")
      .replace(/\\[a-zA-Z]+-?\d* ?/g, "")
      .replace(/[{}]/g, "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\r?\n{3,}/g, "\n\n")
      .trim();
  }

  // ---- toast ----
  let toastEl = null;
  let toastTimer = null;
  function toast(message) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.setAttribute("role", "status");
      Object.assign(toastEl.style, {
        position: "fixed",
        zIndex: "2147483647",
        right: "16px",
        bottom: "16px",
        maxWidth: "320px",
        padding: "10px 14px",
        background: "#323130",
        color: "#fff",
        font: "13px/1.4 system-ui, sans-serif",
        borderRadius: "6px",
        boxShadow: "0 2px 12px rgba(0,0,0,.35)",
        opacity: "0",
        transition: "opacity .15s ease",
        pointerEvents: "none",
      });
      document.documentElement.appendChild(toastEl);
    }
    toastEl.textContent = message;
    requestAnimationFrame(() => { toastEl.style.opacity = "1"; });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { if (toastEl) toastEl.style.opacity = "0"; }, 4000);
  }
})();
