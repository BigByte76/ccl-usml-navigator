/* CCL / USML / DSGL Navigator — static, no dependencies. */
(() => {
  "use strict";

  const DATA = window.__DATA__ || {};
  const SRC = {
    ccl: { key: "ccl", short: "CCL", reg: "EAR", long: "Commerce Control List", cfr: "15 CFR Part 774, Supp. No. 1",
           ecfr: d => `https://www.ecfr.gov/on/${d}/title-15/part-774/appendix-Supplement%20No.%201%20to%20Part%20774` },
    usml: { key: "usml", short: "USML", reg: "ITAR", long: "U.S. Munitions List", cfr: "22 CFR § 121.1",
            ecfr: d => `https://www.ecfr.gov/on/${d}/title-22/chapter-I/subchapter-M/part-121/section-121.1` },
    dsgl: { key: "dsgl", short: "DSGL", reg: "AU", long: "Defence and Strategic Goods List 2024", cfr: "F2024L01024",
            ecfr: () => "https://www.legislation.gov.au/F2024L01024/asmade/text" },
  };
  const TYPE_LABEL = {
    ccl: { defs: "Definitions", def: "Definition", category: "CCL Category", part: "Category part", group: "Product group", subgroup: "Sub-group",
           eccn: "ECCN", item: "ECCN paragraph", info: "Category note", ref: "Related provision" },
    usml: { defs: "Definitions", def: "Definition", category: "USML Category", item: "USML paragraph", ref: "Related provision" },
    dsgl: { defs: "Definitions", def: "Definition", part: "DSGL list", category: "Dual-use category", group: "Product group", eccn: "Control entry",
            item: "DSGL paragraph", ref: "Related provision" },
  };
  const LINK_LABEL = { ccl: "eCFR ↗", usml: "eCFR ↗", dsgl: "Legislation ↗" };

  const $ = (s, el = document) => el.querySelector(s);
  const main = $("#main");
  const qInput = $("#q");
  const enc = encodeURIComponent;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  if (!DATA.ccl || !DATA.usml) {
    main.innerHTML = `<div class="wrap empty">Data files are missing. Run <code>python3 scripts/build_data.py</code>.</div>`;
    return;
  }
  const META = DATA.ccl.meta;
  const SOURCES = ["ccl", "usml", "dsgl"].filter(k => DATA[k]);
  const DM = DATA.dsgl ? DATA.dsgl.meta : null;
  const SL = new Set(DM && DM.sl || []), VSL = new Set(DM && DM.vsl || []);

  /* ------------------------------------------------------------------ index */
  const byId = { ccl: new Map(), usml: new Map(), dsgl: new Map() };
  const parentOf = { ccl: new Map(), usml: new Map(), dsgl: new Map() };
  const codeMap = new Map();          // normalized code -> [[src, node], ...]
  const entries = [];                 // search entries

  const decodeEnt = s => s.replace(/&(amp|lt|gt|quot|#39|#x27);/g, (m, e) =>
    ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#x27": "'" }[e]));
  const plain = h => decodeEnt((h || "").replace(/<br>/g, " ").replace(/<\/(p|div|h4|td|th|tr)>/g, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
  const norm = s => s.toLowerCase().replace(/[“”"‘’'`]/g, "").replace(/[‐‑–—]/g, "-");
  const normCode = s => s.toLowerCase().replace(/^(usml|ccl|dsgl|eccn|category|cat\.?)\s+/g, "").replace(/\s+/g, "");

  function addCode(key, src, n) {
    const k = normCode(key);
    if (!k) return;
    const list = codeMap.get(k) || [];
    if (!list.some(([s2]) => s2 === src)) list.push([src, n]);
    codeMap.set(k, list);
  }

  for (const src of SOURCES) {
    const root = DATA[src];
    byId[src].set(root.i, root);
    const visit = (n, par, depth) => {
      byId[src].set(n.i, n);
      parentOf[src].set(n.i, par);
      n._d = depth;
      if (n.y !== "root") {
        const txt = plain((n.h || "") + " " + (n.p || ""));
        entries.push({ src, n, code: n.c, codeN: norm(n.c), title: norm(n.t || ""), text: norm(n.c + " " + (n.t || "") + " " + txt), raw: txt });
        addCode(n.i.replace(/~\d+$/, ""), src, n);
        addCode(n.c, src, n);
        if (src === "usml" && n.y === "category") addCode("usml " + n.i, src, n);
        if (src === "dsgl" && n.y === "category") addCode(n.i, src, n);
      }
      for (const k of n.k || []) visit(k, n, depth + 1);
    };
    for (const k of root.k || []) visit(k, root, 1);
    for (const r of root.refs || []) visit(r, root, 1);
  }

  /* ------------------------------------------------------------------ definitions */
  const defIndex = { ccl: new Map(), usml: new Map(), dsgl: new Map() };
  const defsNode = {};
  const defKey = s => s.replace(/[“”"‘’']/g, "").replace(/\s+/g, " ").trim().replace(/[.,:;]+$/, "").toLowerCase();
  for (const src of SOURCES) {
    for (const r of DATA[src].refs || []) {
      if (r.y !== "defs") continue;
      defsNode[src] = r;
      for (const d of r.k || []) for (const k of d.keys || []) if (!defIndex[src].has(k)) defIndex[src].set(k, d);
    }
  }
  function lookupDef(src, phrase) {
    const M = defIndex[src], k = defKey(phrase);
    if (!k || k.length > 80) return null;
    const tries = [k, k.replace(/ies$/, "y"), k.replace(/es$/, ""), k.replace(/s$/, ""), k.replace(/-/g, " "), k.replace(/ /g, "-")];
    for (const t of tries) if (M.has(t)) return M.get(t);
    return null;
  }
  // USML text does not quote defined terms: link a curated set of key ITAR phrases instead.
  const usmlPhrases = [];
  for (const d of (defsNode.usml && defsNode.usml.k) || []) for (const a of d.a || []) usmlPhrases.push([a.toLowerCase(), d]);
  usmlPhrases.sort((x, y) => y[0].length - x[0].length);
  const USML_TERM_RE = usmlPhrases.length
    ? new RegExp(`\\b(${usmlPhrases.map(([a]) => a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi") : null;
  const usmlPhraseMap = new Map(usmlPhrases);
  const defTip = d => esc(trimWordsRaw(plain(d.h || d.t || ""), 320));
  function trimWordsRaw(s, k) { return s.length <= k ? s : s.slice(0, k).replace(/\s+\S*$/, "") + "…"; }

  /* Untruncated paragraph text (titles in the data are capped for list views). */
  function fullTitle(n) {
    if (n.y !== "item" || !n.h) return n.t || "";
    const m = n.h.match(/^<p[^>]*>([\s\S]*?)<\/p>/);
    if (!m) return n.t || "";
    return plain(m[1]).replace(/^\*?\s*(\([a-zA-Z0-9]+\)\s*)/, "").replace(/^[a-z](\.[0-9a-z]+)*\.*\s+/, "") || n.t || "";
  }
  const refLabel = n => n.y === "def" ? "" : n.y === "defs" ? "Definitions" : n.y === "ref" ? n.c.replace(/^Supplement No\. (\d+) to Part \d+$/, "Supp. $1") : n.c.replace(/^Category /, "");
  const refTitle = n => n.y === "def" ? n.c : n.y === "defs" ? `${(n.k || []).length} terms` : n.y === "ref" ? (n.t || "").replace(/^(§+\s*[\d.\-]+|Supplement No\. \d+ to Part \d+|Division \d+)\s*[—-]?\s*/, "") : (n.t || "");
  const trimWords = (s, k) => s.length <= k ? s : s.slice(0, k).replace(/\s+\S*$/, "") + "…";
  const ancestors = (src, n) => {
    const out = [];
    for (let p = parentOf[src].get(n.i); p && p.y !== "root"; p = parentOf[src].get(p.i)) out.unshift(p);
    return out;
  };
  const href = (src, n, hl) => `#/${src}/${enc(n.i)}${hl ? "?hl=" + enc(hl) : ""}`;
  const countDesc = n => (n.k || []).reduce((a, k) => a + 1 + countDesc(k), 0);
  const reasons = n => {
    const m = (n.h || "").match(/<i>Reason for Control:<\/i>\s*([^<]+)/);
    return m ? m[1].split(/[,;]\s*/).map(s => s.trim()).filter(s => /^[A-Z][A-Z0-9 :]{0,10}$/.test(s)) : [];
  };
  function chips(src, n) {
    const c = [];
    if (n.s) c.push(`<span class="pill sme" title="Significant Military Equipment">SME</span>`);
    if (n.r) c.push(`<span class="pill">Reserved</span>`);
    if (src === "ccl" && n.y === "eccn") {
      if (/subject to the ITAR/i.test(n.t)) c.push(`<span class="pill usml" title="Cross-reference only — the item is controlled under the ITAR">→ ITAR</span>`);
      if (/^\d[A-E]6\d\d$/.test(n.c)) c.push(`<span class="pill warn">600 series</span>`);
      else if (/^\d[A-E]5[12]\d$/.test(n.c)) c.push(`<span class="pill warn">${n.c.slice(2, 5)} series</span>`);
      for (const r of reasons(n)) c.push(`<span class="pill rfc" title="Reason for control">${esc(r)}</span>`);
    }
    if (src === "dsgl" && (n.y === "eccn" || n.y === "item")) {
      const lists = sensitivity(n.c);
      if (lists.vsl) c.push(`<span class="pill usml" title="On the Very Sensitive List of dual-use goods and technologies">VSL${lists.vsl === "part" ? " (part)" : ""}</span>`);
      else if (lists.sl) c.push(`<span class="pill warn" title="On the Sensitive List of dual-use goods and technologies">SL${lists.sl === "part" ? " (part)" : ""}</span>`);
    }
    return c.join("");
  }

  /* SL / VSL membership: "full" if the code or a parent paragraph is listed, "part" if only sub-paragraphs are. */
  function sensitivity(code) {
    const look = set => {
      let c = code;
      while (c) {
        if (set.has(c)) return "full";
        const cut = c.lastIndexOf(".");
        if (cut < 0) break;
        c = c.slice(0, cut);
      }
      for (const x of set) if (x.startsWith(code + ".")) return "part";
      return null;
    };
    const vsl = (DM && DM.vsl_cat0 && /^0[A-E]/.test(code)) ? "full" : look(VSL);
    return { vsl, sl: vsl || look(SL) };
  }

  /* ------------------------------------------------------------------ cross-reference links */
  const ROMAN_RE = "(?:XXI|XX|XIX|XVIII|XVII|XVI|XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)";
  const ECCN_REF = /\b(\d[A-E]\d{3})((?:\.[a-z0-9]{1,3})*)\b/g;
  const ML_REF = /\bML\s?(\d{1,3})((?:\.[a-z0-9]{1,3})*)\b/g;
  const USML_REF = new RegExp(`\\b(USML )?Category (${ROMAN_RE})(?![A-Za-z])((?:\\([a-zA-Z0-9]{1,5}\\))*)`, "g");
  function resolve(src, code) {
    const M = byId[src];
    let c = code;
    while (c) {
      if (M.has(c)) return M.get(c);
      const cut = src === "usml" ? c.lastIndexOf("(") : c.lastIndexOf(".");
      if (cut <= 0) break;
      c = c.slice(0, cut);
    }
    return null;
  }
  /* apply fn only to text outside our \u0001..\u0002 placeholder tags */
  const outside = (s2, fn) => s2.split(/(\u0001[^\u0002]*\u0002)/).map((p, i) => (i % 2 ? p : fn(p))).join("");
  function linkify(html, src, hlTerms) {
    return html.split(/(<[^>]+>)/).map((seg, i) => {
      if (i % 2 || !seg) return seg;
      const eSrc = src === "dsgl" ? "dsgl" : "ccl";     // DSGL text refers to DSGL entries
      const a = (s2, n, m) => `\u0001a class="xref" href="${href(s2, n)}"\u0002${m}\u0001/a\u0002`;
      const dl = (d, m) => `\u0001a class="defref" href="${href(src, d)}" title="${defTip(d)}"\u0002${m}\u0001/a\u0002`;
      let out = seg;
      if (src === "usml") {
        if (USML_TERM_RE) out = out.replace(USML_TERM_RE, m => { const d = usmlPhraseMap.get(m.toLowerCase()); return d ? dl(d, m) : m; });
      } else {
        // “Quoted” terms are defined terms (EAR Part 772 / DSGL Division 4)
        out = out.replace(/“([^“”]{1,80})”/g, (m, term) => { const d = lookupDef(src, term); return d ? `“${dl(d, term)}”` : m; });
      }
      out = outside(out, t => t.replace(ECCN_REF, (m, e, rest) => {
        const n = resolve(eSrc, e + rest);
        return n ? a(eSrc, n, m) : m;
      }));
      if (src === "dsgl") {
        out = outside(out, t => t.replace(ML_REF, (m, num, rest) => {
          const n = resolve("dsgl", "ML" + num + rest);
          return n ? a("dsgl", n, m) : m;
        }));
      } else {
        // In the CCL, "Category XII" (roman) always refers to the USML; in the USML, to itself.
        out = outside(out, t => t.replace(USML_REF, (m, pre, rn, rest) => {
          const n = resolve("usml", rn + rest);
          return n ? a("usml", n, m) : m;
        }));
      }
      if (hlTerms && hlTerms.length) out = highlightText(out, hlTerms, true);
      return out.replace(/\u0001/g, "<").replace(/\u0002/g, ">");
    }).join("");
  }

  /* highlight in already-escaped text (skips our \u0001..\u0002 placeholder tags) */
  function highlightText(s, terms, escapedAlready) {
    if (!terms.length) return escapedAlready ? s : esc(s);
    const pats = terms.map(t => t.split("").map(ch => {
      const e = ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return /["']/.test(ch) ? "" : e + "[“”\"‘’']?";
    }).join("")).filter(Boolean);
    if (!pats.length) return escapedAlready ? s : esc(s);
    const re = new RegExp(`(${pats.join("|")})`, "gi");
    const parts = s.split(/(\u0001[^\u0002]*\u0002)/);
    return parts.map((p, i) => (i % 2 ? p : (escapedAlready ? p : esc(p)).replace(re, "<mark>$1</mark>"))).join("");
  }

  /* ------------------------------------------------------------------ search */
  function parseQuery(q) {
    const terms = [], neg = [];
    q.replace(/(-?)"([^"]+)"|(-?)(\S+)/g, (m, n1, phrase, n2, word) => {
      const t = norm(phrase || word).trim();
      if (!t) return;
      ((n1 || n2) ? neg : terms).push(t);
    });
    return { terms, neg };
  }
  function search(q, scope) {
    const { terms, neg } = parseQuery(q);
    if (!terms.length) return { terms, hits: [] };
    const hits = [];
    for (const e of entries) {
      if (scope !== "all" && e.src !== scope) continue;
      let ok = true, score = 0;
      for (const t of terms) {
        const at = e.text.indexOf(t);
        if (at < 0) { ok = false; break; }
        if (e.codeN === t) score += 1000;
        else if (e.codeN.startsWith(t)) score += 60;
        if (e.title.includes(t)) score += 12;
        // frequency, capped
        let c = 0, p = at;
        while (p >= 0 && c < 6) { c++; p = e.text.indexOf(t, p + t.length); }
        score += c;
      }
      if (!ok) continue;
      for (const t of neg) if (e.text.includes(t)) { ok = false; break; }
      if (!ok) continue;
      if (e.n.y === "eccn" || e.n.y === "category") score += 4;
      if (e.n.r) score -= 8;
      score -= e.n._d * 0.3;
      hits.push({ e, score });
    }
    hits.sort((a, b) => b.score - a.score);
    return { terms, hits };
  }
  function snippet(raw, terms) {
    const low = norm(raw);
    let at = -1;
    for (const t of terms) { at = low.indexOf(t); if (at >= 0) break; }
    if (at < 0) at = 0;
    // norm() strips quote chars, so map position approximately back to raw by re-scanning
    let ri = 0, li = 0;
    while (ri < raw.length && li < at) { if (!/[“”"‘’'`]/.test(raw[ri])) li++; ri++; }
    const start = Math.max(0, ri - 80), end = Math.min(raw.length, ri + 180);
    const s = (start ? "…" : "") + raw.slice(start, end) + (end < raw.length ? "…" : "");
    return highlightText(s, terms, false);
  }

  /* ------------------------------------------------------------------ views */
  let scope = "all";
  const APP = "CCL / USML / DSGL Navigator";
  const setTitle = t => { document.title = t ? `${t} · ${APP}` : APP; };

  function cfrCrumbs(src) {
    return (DATA[src].crumbs || []).map(c =>
      `<span class="cfr" title="${esc(c.desc || "")}">${esc(c.label)}</span>`).join("");
  }
  function foot() {
    const dsgl = DM ? `<br>DSGL: ${esc(DM.instrument)}, ${esc(DM.version)} —
      <a href="${esc(DM.sources[0])}" target="_blank" rel="noopener">legislation.gov.au</a>. Later amendments to the instrument are not included.` : "";
    return `<div class="foot">CCL / USML: eCFR Versioner API, point-in-time ${esc(META.date)} —
      ${META.sources.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(u.replace("https://www.ecfr.gov/api/versioner/v1/", ""))}</a>`).join(" · ")}.${dsgl}
      <br>This tool is a navigation aid, not legal advice. Confirm classifications against the official text and, where needed,
      with BIS (CCATS), DDTC (CJ) or Defence Export Controls.</div>`;
  }

  function viewHome() {
    setTitle("");
    const ccl = DATA.ccl, usml = DATA.usml;
    const G = ["A", "B", "C", "D", "E"];
    const matrix = (src, cats) => {
    const rows = [];
    for (const cat of cats) {
      const subs = cat.k.filter(k => k.y === "part");
      const lines = subs.length ? subs.map(p => ({ label: p.c.replace("Category ", ""), node: p, title: p.t })) : [{ label: cat.c.replace("Category ", ""), node: cat, title: cat.t }];
      for (const L of lines) {
        const cells = G.map(g => {
          const grp = (L.node.k || []).find(k => k.y === "group" && k.c.endsWith(g));
          if (!grp) return `<td><span class="none">·</span></td>`;
          const nE = (function cnt(n) { return (n.k || []).reduce((a, k) => a + (k.y === "eccn" ? 1 : cnt(k)), 0); })(grp);
          return `<td><a class="cell" href="${href(src, grp)}" title="${esc(grp.c + " — " + grp.t)}">${nE || "–"}</a></td>`;
        }).join("");
        rows.push(`<tr><td class="cat"><a href="${href(src, L.node)}"><b>${esc(L.label)}</b>${esc(L.title)}</a></td>${cells}</tr>`);
      }
    }
    return `<table class="matrix ${src}"><thead><tr><th></th>${G.map(g => `<th title="${g}">${g}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
    };
    const dsgl = DATA.dsgl;
    const ml = dsgl ? dsgl.k.find(k => k.i === "ML") : null, du = dsgl ? dsgl.k.find(k => k.i === "DU") : null;
    const dsglCard = dsgl ? `<section class="card homecard wide">
          <h3><span class="pill dsgl">AU</span> Defence and Strategic Goods List 2024</h3>
          <div class="sub">F2024L01024 · ${esc(DM.version)} · ${DM.ml} munitions entries, ${DM.du_entries} dual-use entries, ${DM.items.toLocaleString()} paragraphs</div>
          <div class="split">
            <div><div class="minihead">Part 1 — Munitions list</div>
              <ul class="catlist">${ml.k.map(c => `<li><a href="${href("dsgl", c)}"><span class="rn dsgl">${esc(c.c)}</span><span>${esc(trimWords(c.t, 90))}</span></a></li>`).join("")}</ul></div>
            <div><div class="minihead">Part 2 — Dual-use list · entries per product group</div>${matrix("dsgl", du.k)}</div>
          </div>
          <div class="refs">${refs("dsgl")}</div>
        </section>` : "";
    function refs(src) { return (DATA[src].refs || []).filter(r => !/\[Reserved\]/.test(r.t)).map(r => r.y === "defs"
      ? `<a class="defs-link" href="${href(src, r)}" title="${esc(r.t)}"><b>Definitions</b> · ${(r.k || []).length} terms</a>`
      : `<a href="${href(src, r)}" title="${esc(r.t)}">${esc(refLabel(r).replace(/^(\d)/, "§ $1"))} ${esc(trimWords(refTitle(r), 40))}</a>`).join(""); }
    main.innerHTML = `<div class="wrap">
      <div class="hero">
        <h1>Export classification navigator</h1>
        <p>Drill down through the EAR Commerce Control List, the ITAR U.S. Munitions List and the Australian Defence and
        Strategic Goods List to the paragraph-level classification, or search keywords across all three. US text as of
        <b>${esc(META.date)}</b> (${META.ccl.eccns} ECCNs / ${META.ccl.items.toLocaleString()} CCL paragraphs; ${META.usml.categories} USML categories /
        ${META.usml.items.toLocaleString()} paragraphs)${DM ? `; DSGL 2024 as made (${(DM.ml + DM.du_entries).toLocaleString()} entries / ${DM.items.toLocaleString()} paragraphs)` : ""}.</p>
      </div>
      <div class="homegrid">
        <section class="card homecard">
          <h3><span class="pill ccl">EAR</span> Commerce Control List</h3>
          <div class="sub">15 CFR Part 774, Supplement No. 1 · ECCNs per product group</div>
          ${matrix("ccl", ccl.k)}
          <div class="refs">${refs("ccl")}</div>
        </section>
        <section class="card homecard">
          <h3><span class="pill usml">ITAR</span> U.S. Munitions List</h3>
          <div class="sub">22 CFR § 121.1 · 21 categories</div>
          <ul class="catlist">${usml.k.map(c => `<li><a href="${href("usml", c)}"><span class="rn">${esc(c.i)}</span><span>${esc(c.t)}</span></a></li>`).join("")}</ul>
          <div class="refs">${refs("usml")}</div>
        </section>
        ${dsglCard}
      </div>
      <div class="card tips">
        <b>Search tips.</b> Words are combined with AND: <code>infrared camera</code>. Use quotes for a phrase:
        <code>"focal plane array"</code>. Exclude with a minus: <code>radar -weather</code>. Type a classification to jump to it:
        <code>3A001.a.1</code>, <code>XI(a)(3)</code>, <code>Category XV</code>, <code>ML10.b</code>. Use the scope buttons to limit a
        search to one list. An ECCN that exists in both the CCL and the DSGL has a <i>Compare</i> button.
        Defined terms are underlined in the text: hover for the definition, click to open it. Type a term such as
        <code>specially designed</code> to jump to its definitions. Press <kbd>/</kbd> to search, <kbd>↑</kbd><kbd>↓</kbd> and
        <kbd>Enter</kbd> to pick a result. Linked ECCN and USML references in the text are clickable.
      </div>
      ${foot()}
    </div>`;
  }

  function viewNode(src, id, hl) {
    const n = byId[src].get(id);
    if (!n) { main.innerHTML = `<div class="wrap empty">Not found: ${esc(id)}. <a href="#/">Home</a></div>`; return; }
    const S = SRC[src];
    const anc = ancestors(src, n);
    const hlTerms = hl ? parseQuery(hl).terms : [];
    setTitle(`${n.c}${n.t ? " " + n.t.slice(0, 60) : ""}`);
    const kids = n.k || [];
    const isLeaf = !kids.length && !n.r && (n.y === "item" || n.y === "eccn");

    const crumbs = `<div class="crumbs">${cfrCrumbs(src)}<a href="#/">${S.short}</a>${anc.map(a => `<a href="${href(src, a)}">${esc(a.c)}</a>`).join("")}<span>${esc(n.c)}</span></div>`;

    const head = `<div class="head">
      <div class="titles">
        <div class="kicker"><span class="pill ${src}">${S.reg} · ${S.short}</span><span class="pill">${TYPE_LABEL[src][n.y] || n.y}</span>${chips(src, n)}</div>
        <div><span class="bigcode">${esc(n.c)}</span></div>
        <h1>${n.y === "def" ? (n.cats ? `<span class="muted">Applies to: ${esc(n.cats)}</span>` : "") : linkify(esc(n.y === "ref" || n.y === "defs" ? n.t : fullTitle(n)), src, hlTerms)}</h1>
      </div>
      <div class="actions">
        ${compareBtn(src, n)}
        ${n.y === "def" ? `<a class="btn" href="#/search?q=${enc('"' + n.c.replace(/\s*\(.*\)$/, "") + '"')}&s=${src}" title="Search this list for the term">Find uses</a>` : ""}
        ${RFC && src === "ccl" && (n.y === "eccn" || n.y === "item") ? `<button class="btn sta-btn" data-rfc="${esc(n.i)}" title="Work out whether a license is required: Reasons for Control and the Commerce Country Chart (15 CFR 738.4)">Reason for Control checklist</button>` : ""}
        ${STA && src === "ccl" && (n.y === "eccn" || n.y === "item") ? `<button class="btn sta-btn" data-sta="${esc(n.i)}" title="Check whether License Exception STA (15 CFR 740.20) can be used">STA checklist</button>` : ""}
        <button class="btn" data-copy="${esc(n.c)}" title="Copy classification">Copy</button>
        <a class="btn" href="${n.y === "ref" ? refUrl(src, n) : S.ecfr(META.date)}" target="_blank" rel="noopener">${LINK_LABEL[src]}</a>
      </div></div>`;

    // classification path: from the ECCN / USML category down to here
    let pathHtml = "";
    if (n.y === "item") {
      const startAt = anc.findIndex(a => a.y === (src === "usml" ? "category" : "eccn"));
      const chain = anc.slice(Math.max(0, startAt)).concat([n]);
      pathHtml = `<h2>Classification path</h2><div class="card path"><ol>${chain.map(c =>
        `<li class="${c === n ? "me" : ""}"><a class="pc" href="${href(src, c)}">${esc(c.c)}</a><span class="pt">${linkify(esc(fullTitle(c)), src, hlTerms)}</span></li>`).join("")}</ol></div>`;
    }

    const finalBox = isLeaf ? `<div class="final"><span class="lbl">Final classification level</span><span class="val">${esc(n.c)}</span>
      <button class="btn" data-copy="${esc(n.c)}">Copy</button>${n.s ? `<span class="pill sme">SME</span>` : ""}</div>` : "";

    const defsHtml = n.y === "def" ? alsoDefined(src, n) : "";
    const filterBox = n.y === "defs" ? `<input id="deffilter" class="deffilter" type="search" placeholder="Filter ${kids.length} terms…" autocomplete="off">` : "";
    const kidsHtml = kids.length ? `${filterBox}<h2>${n.y === "defs" ? "Terms" : n.y === "eccn" || n.y === "item" || src === "usml" ? "Drill down — paragraphs" : "Drill down"} <span class="muted">(${kids.length})</span></h2>
      <div class="card"><ul class="kids">${kids.map(k => {
        const d = countDesc(k);
        return `<li class="${k.r ? "reserved" : ""}"><a href="${href(src, k, hl)}"><span class="kc">${esc(k.c)}</span>
          <span class="kt">${esc(k.t || "")}<span class="chips">${chips(src, k)}</span></span>
          <span class="kn">${d ? d + " ›" : ""}</span></a></li>`;
      }).join("")}</ul></div>` : "";

    let textHtml = "";
    const body = n.h ? linkify(n.h, src, hlTerms) : "";
    if (n.y === "eccn") {
      const heading = src === "ccl" ? "License requirements, exceptions &amp; list of items controlled" : "Entry text &amp; notes";
      textHtml = body ? `<details class="sect" open><summary><h2>${heading}</h2></summary><div class="card text">${body}</div></details>` : "";
    } else if (body) {
      textHtml = `<h2>${n.y === "ref" ? "Text" : n.y === "def" ? "Definition" : n.y === "defs" ? "Introduction" : "Regulatory text"}</h2><div class="card text">${body}</div>`;
    }
    if (n.p) textHtml += `<h2>Notes to ${esc(n.c)}</h2><div class="card text">${linkify(n.p, src, hlTerms)}</div>`;

    let fullHtml = "";
    if (kids.length && (n.y === "eccn" || n.y === "item" || (src === "usml" && n.y === "category"))) {
      fullHtml = `<details class="sect" id="fullsec"><summary><h2>Full text of all sub-paragraphs</h2></summary><div class="card text subtree" id="fulltext"></div></details>`;
    }

    // siblings
    const par = parentOf[src].get(n.i);
    const list = !par ? [] : n.y === "ref" ? par.refs || [] : par.k || [];
    const ix = list.indexOf(n);
    const prev = ix > 0 ? list[ix - 1] : null, next = ix >= 0 && ix < list.length - 1 ? list[ix + 1] : null;
    const pager = `<div class="pager">${prev ? `<a class="card prev" href="${href(src, prev, hl)}">← <span class="code">${esc(prev.c)}</span> ${esc((prev.t || "").slice(0, 60))}</a>` : "<span></span>"}
      ${next ? `<a class="card next" href="${href(src, next, hl)}"><span class="code">${esc(next.c)}</span> ${esc((next.t || "").slice(0, 60))} →</a>` : ""}</div>`;

    main.innerHTML = n.y === "defs"
      ? `<div class="wrap">${crumbs}${head}${textHtml}${kidsHtml}${foot()}</div>`
      : `<div class="wrap">${crumbs}${head}${finalBox}${pathHtml}${kidsHtml}${textHtml}${defsHtml}${fullHtml}${pager}${foot()}</div>`;
    const ff = $("#deffilter");
    if (ff) ff.addEventListener("input", () => {
      const q = defKey(ff.value);
      main.querySelectorAll(".kids li").forEach(li => { li.hidden = q && !defKey(li.textContent).includes(q); });
    });

    const fs = $("#fullsec");
    if (fs) fs.addEventListener("toggle", () => {
      const box = $("#fulltext");
      if (fs.open && !box.dataset.done) {
        const parts = [];
        const walk = (k, d) => {
          parts.push(`<div class="st" style="margin-left:${d * 14}px"><a class="st-code" href="${href(src, k)}">${esc(k.c)}</a>${linkify(k.h || "", src, hlTerms)}${k.p ? linkify(k.p, src, hlTerms) : ""}</div>`);
          for (const c of k.k || []) walk(c, d + 1);
        };
        for (const k of kids) walk(k, 0);
        box.innerHTML = parts.join("");
        box.dataset.done = 1;
      }
    });
    const mk = main.querySelector(".text mark");
    if (mk && hlTerms.length) setTimeout(() => mk.scrollIntoView({ block: "center" }), 0);
    syncTree(src, n);
  }

  /* The same term defined in the other lists. */
  function alsoDefined(src, n) {
    const links = [];
    for (const s2 of SOURCES) {
      if (s2 === src) continue;
      let d = null;
      for (const k of n.keys || []) { d = lookupDef(s2, k); if (d) break; }
      if (d) links.push(`<a class="btn" href="${href(s2, d)}"><span class="pill ${s2}">${SRC[s2].short}</span> ${esc(d.c)}</a>`);
    }
    return links.length ? `<h2>Also defined in</h2><div class="also">${links.join("")}</div>` : "";
  }

  /* Same code in the other Wassenaar-based list (CCL <-> DSGL). */
  function compareBtn(src, n) {
    const other = src === "ccl" ? "dsgl" : src === "dsgl" ? "ccl" : null;
    if (!other || !DATA[other] || !(n.y === "eccn" || n.y === "item")) return "";
    const m = byId[other].get(n.c);
    return m ? `<a class="btn" href="${href(other, m)}" title="Open the same code in the ${SRC[other].long}">Compare: ${SRC[other].short} ${esc(m.c)}</a>` : "";
  }

  function refUrl(src, n) {
    const d = META.date;
    if (src === "dsgl") return SRC.dsgl.ecfr();
    if (src === "ccl") return /^\d/.test(n.c) ? `https://www.ecfr.gov/on/${d}/title-15/section-${n.c}` : `https://www.ecfr.gov/on/${d}/title-15/part-774/appendix-${enc(n.c)}`;
    return `https://www.ecfr.gov/on/${d}/title-22/section-${n.c}`;
  }

  let lastResults = [], sel = -1, shown = 0;
  function viewSearch(q, sc, keepFocus) {
    if (sc && sc !== scope) setScope(sc, false);
    const t0 = performance.now();
    const { terms, hits } = search(q, scope);
    const ms = performance.now() - t0;
    setTitle(`Search: ${q}`);
    // direct jump
    const direct = (codeMap.get(normCode(q)) || []).filter(([s2]) => scope === "all" || s2 === scope);
    lastResults = hits;
    shown = 0; sel = -1;
    main.innerHTML = `<div class="wrap">
      <div class="sr-head"><h1>${hits.length.toLocaleString()} result${hits.length === 1 ? "" : "s"}</h1>
        <span class="muted">for “${esc(q)}” in ${scope === "all" ? SOURCES.map(k => SRC[k].short).join(" + ") : SRC[scope].short} · ${ms.toFixed(0)} ms</span></div>
      ${direct.map(([s2, n2], i) => `<a class="card jump" href="${href(s2, n2)}"><span class="pill ${s2}">${SRC[s2].short}</span>
        Go to <b class="code">${esc(n2.c)}</b> <span class="muted">${esc((n2.t || "").slice(0, 90))}</span>${i === 0 ? " <kbd>Enter</kbd>" : ""}</a>`).join("")}
      ${hits.length ? `<div class="card"><ul class="results" id="results"></ul></div><button class="btn more" id="more" hidden>Show more</button>`
                    : (terms.length ? `<div class="card empty">No matches. Try fewer words, or check the scope filter.</div>` : "")}
      ${foot()}</div>`;
    window.__direct = direct[0] || null;
    renderMore(terms, q);
    const more = $("#more");
    if (more) more.onclick = () => renderMore(terms, q);
    if (!keepFocus) main.focus();
  }
  function renderMore(terms, q) {
    const ul = $("#results");
    if (!ul) return;
    const batch = lastResults.slice(shown, shown + 60);
    ul.insertAdjacentHTML("beforeend", batch.map(({ e }) => {
      const anc = ancestors(e.src, e.n);
      const ctx = anc.slice(-3).map(a => a.c + (a.y === "eccn" || a.y === "category" ? " " + trimWords(a.t || "", 60) : "")).join(" › ");
      return `<li><a href="${href(e.src, e.n, q)}"><div class="r1"><span class="pill ${e.src}">${SRC[e.src].short}</span>
        <span class="rc">${esc(e.n.c)}</span>${chips(e.src, e.n)}<span class="rt">${highlightText((e.n.t || "").slice(0, 160), terms, false)}</span></div>
        ${ctx ? `<div class="rp">${esc(ctx)}</div>` : ""}
        <div class="rs">${snippet(e.raw, terms)}</div></a></li>`;
    }).join(""));
    shown += batch.length;
    const more = $("#more");
    if (more) { more.hidden = shown >= lastResults.length; more.textContent = `Show more (${(lastResults.length - shown).toLocaleString()} left)`; }
  }
  function moveSel(d) {
    const lis = [...document.querySelectorAll("#results li")];
    if (!lis.length) return;
    if (lis[sel]) lis[sel].classList.remove("sel");
    sel = Math.max(0, Math.min(lis.length - 1, sel + d));
    lis[sel].classList.add("sel");
    lis[sel].scrollIntoView({ block: "nearest" });
  }

  /* ------------------------------------------------------------------ tree */
  let treeSrc = "ccl";
  const tree = $("#tree");
  function treeLi(src, n) {
    const has = (n.k || []).length > 0;
    const tw = has ? `<button class="tw" aria-expanded="false" aria-label="${esc(n.c)} sub-entries">▶</button>` : `<span class="tw leaf"></span>`;
    return `<li data-id="${esc(n.i)}"><div class="row">${tw}
      <a href="${href(src, n)}" title="${esc(n.c + " " + (n.t || ""))}"><span class="tc">${esc(refLabel(n))}</span>${esc(refTitle(n))}</a></div></li>`;
  }
  function renderTree(src) {
    treeSrc = src;
    document.querySelectorAll(".side-tabs button").forEach(b => {
      b.classList.toggle("on", b.dataset.tab === src);
      b.setAttribute("aria-pressed", b.dataset.tab === src);
    });
    const root = DATA[src];
    tree.innerHTML = `<ul>${root.k.map(k => treeLi(src, k)).join("")}</ul><div class="tref">Related provisions</div><ul>${(root.refs || []).map(k => treeLi(src, k)).join("")}</ul>`;
  }
  function expand(li, open) {
    const src = treeSrc;
    const n = byId[src].get(li.dataset.id);
    const tw = li.querySelector(".tw");
    let ul = li.querySelector(":scope > ul");
    if (open === undefined) open = !ul || ul.hidden;
    if (open) {
      if (!ul && n.k) { li.insertAdjacentHTML("beforeend", `<ul>${n.k.map(k => treeLi(src, k)).join("")}</ul>`); ul = li.querySelector(":scope > ul"); }
      if (ul) ul.hidden = false;
      tw.textContent = "▼";
      tw.setAttribute("aria-expanded", "true");
    } else if (ul) { ul.hidden = true; tw.textContent = "▶"; tw.setAttribute("aria-expanded", "false"); }
  }
  function syncTree(src, n) {
    if (treeSrc !== src) renderTree(src);
    tree.querySelectorAll(".row.cur").forEach(r => r.classList.remove("cur"));
    const chain = ancestors(src, n).concat([n]);
    let li = null;
    for (const a of chain) {
      li = [...tree.querySelectorAll("li")].find(x => x.dataset.id === a.i);   // small lists; fine
      if (!li) return;
      if (a !== n) expand(li, true);
    }
    if (li) { li.firstElementChild.classList.add("cur"); li.firstElementChild.scrollIntoView({ block: "nearest" }); }
  }
  tree.addEventListener("click", e => {
    const tw = e.target.closest(".tw");
    if (tw) { e.preventDefault(); expand(tw.closest("li")); return; }
    if (e.target.closest("a")) setNav(false);
  });
  document.querySelectorAll(".side-tabs button").forEach(b => b.onclick = () => renderTree(b.dataset.tab));

  /* ------------------------------------------------------------------ mobile navigation drawer */
  // Below 900px the sidebar is an off-canvas drawer. Closed, it is inert so its links are not
  // tab stops; open, the rest of the page is inert, Escape or a click outside closes it, and
  // focus returns to the menu button.
  const side = $("#side"), menuBtn = $("#menuBtn");
  const mobile = matchMedia("(max-width: 900px)");
  const behindDrawer = [main, $(".search-wrap"), $(".brand")];
  const navOpen = () => document.body.classList.contains("nav-open");
  function setNav(open, returnFocus = false) {
    open = open && mobile.matches;
    document.body.classList.toggle("nav-open", open);
    menuBtn.setAttribute("aria-expanded", open);
    side.inert = mobile.matches && !open;
    for (const el of behindDrawer) el.inert = open;
    if (open) (tree.querySelector(".row.cur a") || side.querySelector(".side-tabs .on")).focus({ preventScroll: true });
    else if (returnFocus) menuBtn.focus();
  }
  menuBtn.onclick = () => setNav(!navOpen(), true);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && navOpen()) setNav(false, true); });
  document.addEventListener("click", e => { if (navOpen() && !e.target.closest("#side, #menuBtn")) setNav(false, true); });
  mobile.addEventListener("change", () => setNav(false));
  setNav(false);

  /* ------------------------------------------------------------------ checklist dialog */
  // One modal <dialog> shared by the STA and Reason for Control checklists (and the license exceptions panel inside
  // the latter). Regulatory text quoted in them comes from data/part740.js (Part 740) and data/rfc.js (Part 738),
  // split into paragraphs keyed by label. Citation strings such as "740.3(d)" are checked by the builds, so write
  // each one out in full (never assembled from pieces).
  // Optional extras, switched in features.js (all on when it is missing) and only when their data is loaded.
  const FEAT = Object.assign({ rfc: true, sta: true, lx: true }, window.__FEATURES__ || {});
  const P740 = DATA.part740 || null;
  const RFC = FEAT.rfc && DATA.rfc || null;
  const LX_ON = !!(FEAT.lx && RFC && P740);
  const REG = {};                       // "740.20" -> {paras, date}
  for (const d of [P740, RFC]) if (d) for (const [sec, paras] of Object.entries(d.text)) REG[sec] = { paras, date: d.meta.date };
  const DISCLAIMER = "<b>Screening aid only, not legal advice.</b> Results must be verified by a compliance officer against the current eCFR text and the item's classification before any export, reexport or transfer.";

  /* Regulatory text for a citation such as "740.20(b)(2)(iii)": the paragraph, its sub-paragraphs and notes. */
  function regQuote(cite) {
    const m = cite.match(/^(7\d\d\.\d+)(.*)$/);
    const sec = m && REG[m[1]];
    if (!sec) return "";
    const lab = m[2];
    return sec.paras.filter(([l]) => l === lab || l.startsWith(lab + "(") || l.startsWith(lab + "~")).map(([, h]) => h).join("");
  }
  /* eCFR link to 15 CFR <part>.<n><para> on a date. Part and section are passed apart, so no citation string is written. */
  const ecfrUrl = (part, n, para, date) => `https://www.ecfr.gov/on/${date}/title-15/section-${part}.${n}${para ? `#p-${part}.${n}${para}` : ""}`;
  const regUrl = cite => { const [, part, n] = cite.match(/^(7\d\d)\.(\d+)/);
    return `${ecfrUrl(part, n, "", REG[`${part}.${n}`].date)}#p-${cite.replace(/~.*$/, "")}`; };
  /* a citation is "740.20(b)(2)(iii)", optionally "|display label" (used for notes, stored as "<para>~note") */
  function regCites(cites) {
    return cites.map(c0 => {
      const [c, shown] = c0.split("|");
      const q = regQuote(c);
      const label = shown || (/^7\d\d\./.test(c) ? "§ " + c : c);
      return q ? `<details class="sta-cite"><summary>${esc(label)}</summary><div class="text">${linkify(q, "ccl")}
        <p class="muted"><a href="${regUrl(c)}" target="_blank" rel="noopener">Open on eCFR ↗</a></p></div></details>`
        : `<span class="sta-cite plain">${esc(label)}</span>`;
    }).join("");
  }
  const FIND_ICON = { block: "✕", warn: "!", ok: "✓", info: "i" };
  const findingsHtml = (verdict, findings) => `<div class="sta-verdict ${verdict[0]}">${esc(verdict[1])}</div><ul class="sta-find">${findings.map(f =>
    `<li class="${f.level}"><span class="ico" aria-label="${f.level}">${FIND_ICON[f.level]}</span><div>${esc(f.text)}<div class="cites">${regCites(f.cites)}</div></div></li>`).join("")}</ul>`;
  /* sections: [[heading, rows, intro?]]; a row is [id, text, cites, show?, html?]. intro and html are HTML the caller
     built from esc()'d text and its own links. name keeps the panel's ticks ("lxchk") apart from the checklist's. */
  const checklistHtml = (sections, done, name = "chk") => sections.map(([h, rows, intro]) => `<section class="sta-sec"><h4>${esc(h)}</h4>${intro ? `<p class="lx-intro">${intro}</p>` : ""}<ul>${rows.map(([id, text, cites, , html]) =>
    `<li><label><input type="checkbox" name="${name}" value="${id}"${done[id] ? " checked" : ""}><span>${html || esc(text)}</span></label><div class="cites">${regCites(cites)}</div></li>`).join("")}</ul></section>`).join("");

  /* Release hint for software (D) and technology (E) pages, under the destination field. */
  const releaseHint = (eccnCode, date) => /^\d[DE]/.test(eccnCode) ? `<span class="hint">Releasing technology or source code to a foreign person, in the U.S. or abroad? Choose that person's most recent country of citizenship or permanent residency (<a href="${ecfrUrl(734, 13, "(b)", date)}" target="_blank" rel="noopener">§ 734.13(b)</a>, <a href="${ecfrUrl(734, 14, "(b)", date)}" target="_blank" rel="noopener">§ 734.14(b)</a>). If you also ship it abroad first, check both countries. Published information, fundamental research results and information in patents are not subject to the EAR (<a href="${ecfrUrl(734, 3, "(b)(3)", date)}" target="_blank" rel="noopener">§§ 734.3(b)(3)</a>, <a href="${ecfrUrl(734, 7, "", date)}" target="_blank" rel="noopener">734.7</a>, <a href="${ecfrUrl(734, 8, "", date)}" target="_blank" rel="noopener">734.8</a>, <a href="${ecfrUrl(734, 10, "", date)}" target="_blank" rel="noopener">734.10</a>): if yours is one of these, no license or exception is needed.</span>` : "";

  /* Does a code list match the page code? {full, containsExcept} when the page is a listed code or under one;
     {parts} when listed codes are under the page; null otherwise, or when the page is the excepted paragraph. */
  function codeMatch(code, list, except) {
    if (except && (code === except || code.startsWith(except + "."))) return null;
    const full = list.find(x => code === x || code.startsWith(x + "."));
    if (full) return { full, containsExcept: !!except && except.startsWith(code + ".") };
    const parts = list.filter(x => x.startsWith(code + "."));
    return parts.length ? { parts } : null;
  }
  const partsText = parts => `${parts.length > 1 ? "Paragraphs" : "Paragraph"} ${parts.join(", ")} of this entry`;

  /* § 740.2 restrictions that name codes, read by the STA checklist ("STA" in ex) and the license exceptions panel.
     The only copy of these lists and notes (docs/designs/lble_panel.md, "The § 740.2 table"). */
  const D5 = new Set(P740 ? P740.groups["D:5"] : []);
  const inD5 = d => D5.has(d);
  const LX_ALL = ["LVS", "GBS", "TSR", "STA"], LX_PANEL = ["LVS", "GBS", "TSR"];
  const LX_740_2 = [
    { codes: ["5A001.f.1", "5A980", "5D980"], cite: "740.2(a)(3)", level: "block", ex: LX_ALL, note: "No license exception (other than GOV for U.S. Government use) for surreptitious interception items." },
    { codes: ["5E980"], cite: "740.2(a)(3)", level: "block", ex: LX_ALL, note: "No license exception, not even GOV, for 5E980 technology." },
    { codes: ["5D001", "5E001.a"], cite: "740.2(a)(3)", level: "warn", ex: LX_ALL, note: "If this software or technology is for 5A001.f.1 (surreptitious interception), no license exception applies other than GOV for U.S. Government use; for 5E001.a technology, none at all." },
    { codes: ["6E001", "6E002"], cite: "740.2(a)(7)", level: "warn", ex: LX_ALL, note: "No license exception for 6E001/6E002 technology for certain IRFPAs and third-generation image intensifier tubes in 6A002." },
    { codes: ["0A983"], cite: "740.2(a)(10)", level: "block", ex: LX_ALL, note: "No license exception for 0A983 implements of torture: § 742.11 requires a license to all destinations." },
    { codes: ["0A919"], cite: "740.2(a)(11)", level: "block", ex: LX_ALL, note: "No license exception for 0A919 “military commodities” (only GOV reexports under § 740.11(b)(2)(ii))." },
    { codes: ["0A521", "0B521", "0C521", "0D521", "0E521"], cite: "740.2(a)(14)", level: "block", ex: LX_ALL, note: "Only GOV or an item-specific exception in Supp. No. 5 to Part 774." },
    { codes: ["2A983", "2A984", "2D983", "2D984", "2E983", "2E984"], cite: "740.2(a)(8)", level: "block", ex: LX_ALL, note: "Only RPL, GOV or TSU is available for this item." },
    { codes: ["9D610.b", "9D619.b", "9E610.b", "9E619.b", "9E619.c"], cite: "740.2(a)(13)", level: "block", ex: LX_ALL, note: "Only License Exception GOV is available for this item." },
    { codes: ["3B001.a.4", "3B001.c", "3B001.d", "3B001.f.1", "3B001.f.5", "3B001.f.6", "3B001.k", "3B001.l", "3B001.m", "3B001.n", "3B001.p.2", "3B001.p.4", "3B001.r", "3B002.c", "3B993", "3B994"],
      cite: "740.2(a)(9)(i)", level: "block", dest: d => d === "Macau" || inD5(d), ex: LX_PANEL, note: "No license exception other than GOV for this item to Macau or Country Group D:5." },
    { codes: ["3D001", "3D002", "3D003", "3D992", "3D993", "3D994", "3E001", "3E992", "3E993", "3E994"],
      cite: "740.2(a)(9)(i)", level: "warn", dest: d => d === "Macau" || inD5(d), ex: LX_PANEL, note: "Excluded if this software or technology is associated with the 3B items in § 740.2(a)(9)(i)." },
    { codes: ["3A090", "4A090", "3D001", "3E001", "4D090", "4E001", "3A001.z.4", "4A003.z", "4A004.z", "4A005.z", "4D001", "5A002.z", "5A004.z", "5A992.z", "5D002.z", "5D992.z", "5E002", "5E992"],
      cite: "740.2(a)(9)(ii)", level: "warn", ex: LX_PANEL, note: "§ 740.2(a)(9)(ii) bars all but a few exceptions if the destination is Indonesia, Malaysia, Singapore, Brazil or Thailand, or a country in Country Group D:1, D:4 or D:5 that is not also in A:5 or A:6 (§ 742.6(a)(6)(iii)(A); the UAE is excluded), or if the consignee or its ultimate parent is headquartered in Macau or a Country Group D:5 country. Also: § 744.23(a)(3)(i)(C) (3A090.a chips exported by a front-end fabricator or OSAT) and § 744.24 (data-center end uses of concern: no license exception)." },
    { codes: ["1B999", "2A992", "2B999", "3A992", "3A999", "6A996"], except: "2B999.h.2", cite: "740.2(a)(25)", level: "block", dest: d => d === "Pakistan", ex: LX_PANEL, note: "No license exception other than limited TMP, RPL or GOV for this item to Pakistan." },
  ];
  /* Findings of the LX_740_2 entries that bar exName, for ctx.code and ctx.dest. */
  function lx7402(ctx, exName) {
    const out = [], { code, dest } = ctx;
    for (const r of LX_740_2) {
      if (!r.ex.includes(exName) || (r.dest && !r.dest(dest))) continue;
      const m = codeMatch(code, r.codes, r.except);
      if (!m) continue;
      if (m.parts) out.push({ level: "warn", text: `${partsText(m.parts)}: ${r.note}`, cites: [r.cite] });
      else out.push({ level: m.containsExcept ? "warn" : r.level, cites: [r.cite],
        text: `${m.full === code ? m.full : `${code} (within ${m.full})`}: ${r.note}${m.containsExcept ? ` ${r.except} is excepted: confirm your item is not ${r.except}.` : ""}` });
    }
    return out;
  }

  const dlg = (FEAT.sta && P740) || RFC ? document.createElement("dialog") : null;
  if (dlg) {
    dlg.id = "chkdlg";
    dlg.className = "sta";
    dlg.setAttribute("closedby", "any");
    dlg.setAttribute("aria-labelledby", "sta-h");
    document.body.append(dlg);
    // light dismiss where closedby is not supported (Safari): a click on the backdrop targets the dialog itself
    if (!("closedBy" in HTMLDialogElement.prototype)) dlg.addEventListener("click", e => {
      if (e.target !== dlg) return;
      const r = dlg.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) dlg.close();
    });
    dlg.addEventListener("close", () => document.body.classList.remove("sta-open"));
    window.addEventListener("hashchange", () => { if (dlg.open) dlg.close(); });
  }
  /* Show the dialog (it may already be open, when one checklist links to the other). */
  function showDlg() {
    document.body.classList.add("sta-open");
    if (!dlg.open) dlg.showModal();
    dlg.querySelector(".sta-body").scrollTop = 0;
  }
  function printDlg() {
    dlg.querySelectorAll("details").forEach(d => { d.dataset.was = d.open; d.open = true; });
    window.print();
    dlg.querySelectorAll("details").forEach(d => { d.open = d.dataset.was === "true"; });
  }
  const progressText = (name = "chk") => { const b = [...dlg.querySelectorAll(`input[name="${name}"]`)]; return `(${b.filter(x => x.checked).length} of ${b.length} verified)`; };

  /* ------------------------------------------------------------------ STA checklist */
  // License Exception STA (15 CFR 740.20) screening aid for a CCL ECCN or paragraph. The country groups
  // and the regulatory text quoted for each citation come from data/part740.js (scripts/build_part740.py); the
  // rules and questions below are written from § 740.20, § 740.2 and Supp. No. 1 to Part 740. The § 740.2 code
  // lists are shared with the license exceptions panel (LX_740_2, checklist dialog section).
  const STA = FEAT.sta ? P740 : null;
  const A5 = new Set(STA ? STA.groups["A:5"] : []), A6 = new Set(STA ? STA.groups["A:6"] : []);
  const STA_C1 = new Set(["NS", "CB", "NP", "RS", "CC", "SI"]);       // § 740.20(c)(1)(i)
  const STA_BARRED = new Set(["EI", "SS", "SL", "CW"]);               // § 740.20(b)(2)(iii)
  const STA_MT_OK = new Set(["9A012", "9A120", "9A610"]);              // § 740.20(c)(1)(ii)(A)
  const STA_G_ITEMS = ["0A606.a", "8A609.a", "8A620.a", "8A620.b", "9A610.a", "9A515.a.1", "9A515.a.2", "9A515.a.3",
                       "9A515.a.4", "9A515.g", "9E515.b", "9E515.d", "9E515.e", "9E515.f"];   // § 740.20(g)(1)
  // § 740.20 exclusions: ECCNs and paragraphs that STA cannot be used for. "block" = never; "warn" = only in the case
  // described; "a6" = never to Country Group A:6. The § 740.2 ones are in LX_740_2.
  const STA_EXCL = [
    { codes: ["0A501.a", "0A501.b", "0A501.c", "0A501.d", "0A501.e", "0A506", "0A507", "0A509", "0A981", "0A982", "0A983", "0A503", "0E504", "0E982"],
      cite: "740.20(b)(2)(ii)(A)", level: "block" },
    { codes: ["0A502", "0A508"], cite: "740.20(b)(2)(ii)(B)", level: "warn", note: "STA may not be used for shotguns with a barrel length less than 18 inches." },
    { codes: ["1C351.a", "1C351.b", "1C351.c", "1C351.d.14", "1C351.d.15", "1C351.e", "1C353", "1C354", "1E351"], cite: "740.20(b)(2)(v)", level: "block" },
    { codes: ["1E001"], cite: "740.20(b)(2)(v)", level: "warn", note: "STA may not be used for 1E001 technology for items in 1C351.a, .b, .c, .d.14, .d.15 or .e, 1C353 or 1C354." },
    { codes: ["7E004"], except: "7E004.a.7", cite: "740.20(b)(2)(vii)", level: "block", note: "Only 7E004.a.7 technology is eligible." },
    { codes: ["9B001"], cite: "740.20(b)(2)(viii)(A)", level: "a6", note: "STA may not be used for 9B001 to a Country Group A:6 destination." },
    { codes: ["9D001", "9D002"], cite: "740.20(b)(2)(viii)(B)", level: "warn", note: "STA may not be used for software for engine components that incorporate 9E003.a.1–.a.5, .c, .h or .i technology, or for 9B001 equipment (9D001 also: software for developing that technology)." },
    { codes: ["9D004.f", "9D004.g"], cite: "740.20(b)(2)(viii)(D)", level: "block" },
    { codes: ["9E003.a.1", "9E003.a.2", "9E003.a.3", "9E003.a.4", "9E003.a.5", "9E003.c", "9E003.h", "9E003.i"], cite: "740.20(b)(2)(viii)(E)", level: "warn", note: "Excluded, other than technology for fan or power turbines." },
    { codes: ["6A002", "6A293", "6D003.c"], cite: "740.20(b)(2)(x)", level: "block" },
    { codes: ["6D002", "6D991", "6E001", "6E002"], cite: "740.20(b)(2)(x)", level: "warn", note: "Excluded where the software or technology is for 6A002 (6D002: for the “use” of 6A002.b) or 6A003 commodities, as described in the paragraph." },
    { codes: ["3A001.b.2", "3A001.b.3"], cite: "740.20(b)(2)(xi)", level: "warn", note: "Excluded unless exported or reexported for use in civil telecommunications applications." },
    { codes: ["3E001"], cite: "740.20(b)(2)(xi)", level: "warn", note: "Excluded for technology for the “production” or “development” of 3A001.b.2 or b.3 commodities." },
  ];
  const is600 = c => /^\d[A-E]6\d\d/.test(c), is515 = c => /^\d[A-E]515/.test(c);
  const staFlows = [["goods", "Export, reexport or transfer of a commodity (tangible)"],
                    ["intangible", "Electronic / intangible export of software or technology"],
                    ["release", "Release of source code or technology to a foreign national within one country"]];

  /* Scope of each reason for control from the ECCN's License Requirements table: {NS: ["applies to entire entry", ...]} */
  function rfcScopes(eccn) {
    const out = {};
    const re = /<(?:td|p class="p")>\s*([A-Z]{2,3})\b[^<]*?\bappl(?:y|ies)\b([\s\S]*?)<\/(?:td|p)>/g;
    for (const m of (eccn.h || "").matchAll(re)) (out[m[1]] = out[m[1]] || []).push(plain("applies" + m[2]));
    return out;
  }
  /* Default ticks: reasons that apply to the whole entry, or (on a paragraph page) name this paragraph or a parent.
     AT and UN are left unticked: they do not impose license requirements for Country Group A:5 / A:6 destinations. */
  function rfcDefault(all, scopes, code, eccnCode) {
    const chain = [];
    for (let c = code; c && c !== eccnCode; c = c.slice(0, c.lastIndexOf("."))) chain.push(c);
    return all.filter(r => {
      if (r === "AT" || r === "UN") return false;
      const sc = scopes[r];
      if (!sc) return true;
      return sc.some(t => /entire entry/i.test(t) || chain.some(c => new RegExp(c.replace(/\./g, "\\.") + "(?![.\\w])").test(t)));
    });
  }

  /* "Special Conditions for STA" block of an ECCN's stored text, or "". */
  function staPara(eccn) {
    const h = eccn.h || "";
    const at = h.indexOf("<b>Special Conditions for STA</b>");
    if (at < 0) return "";
    const from = h.indexOf("</p>", at) + 4;
    const end = h.indexOf('<p class="fp-1"><b>', from);
    return h.slice(from, end < 0 ? undefined : end);
  }

  /* Automatic pre-screen: [{level: block|warn|ok|info, text, cites}] */
  function staScreen(ctx) {
    const out = [], { code, eccn, dest, rfc } = ctx;
    const add = (level, text, cites = []) => out.push({ level, text, cites });
    if (/subject to the ITAR/i.test(eccn.t || "")) add("block", "This entry is a cross-reference to the ITAR. Items subject to the ITAR (or another agency's exclusive jurisdiction) cannot use STA.", ["740.20(b)(2)(iv)"]);

    for (const r of STA_EXCL) {
      const m = codeMatch(code, r.codes, r.except);
      if (!m) continue;
      const base = r.level === "a6" ? (A6.has(dest) ? "block" : "warn") : r.level, note = r.note || "excluded from License Exception STA.";
      if (m.parts) add("warn", `${partsText(m.parts)}: ${note}`, [r.cite]);
      else add(m.containsExcept ? "warn" : base, `${m.full === code ? m.full : `${code} (within ${m.full})`}: ${note}`, [r.cite]);
    }
    out.push(...lx7402(ctx, "STA"));
    if (staPara(eccn)) add("warn", `${eccn.c} has its own Special Conditions for STA (shown above). Confirm they do not exclude ${code} or this destination.`, ["740.20(b)(3)(i)"]);

    // reasons for control (§ 740.20(b)(1)(i), (b)(2)(iii), (c))
    const R = [...rfc];
    if (!R.length) add("info", "No reason for control is ticked. If no Part 742 reason imposes a license requirement for this destination, no license is needed (NLR) and STA is not required.", ["740.20(a)"]);
    for (const r of R.filter(r => STA_BARRED.has(r))) add("block", `${r} controls cannot be authorized by STA.`, ["740.20(b)(2)(iii)"]);
    if (R.includes("MT")) {
      if (STA_MT_OK.has(eccn.c) && !A6.has(dest)) add("warn", "MT: only UAVs and unmanned “airships” in 9A012, 9A120 or 9A610 that cannot deliver at least a 500 kg payload to at least 300 km, to Country Group A:5 (9A610.a also needs § 740.20(g) approval).", ["740.20(c)(1)(ii)(A)", "740.2(a)(5)(i)(G)"]);
      else add("block", "MT-controlled items are not eligible for STA except the UAVs and unmanned airships in § 740.20(c)(1)(ii) going to Country Group A:5.", ["740.20(b)(2)(iii)", "740.20(c)(1)(ii)(A)"]);
      if (is600(eccn.c) && !eccn.c.startsWith("9A610")) add("block", "“600 series” items controlled for MT reasons cannot use STA (except 9A610.a).", ["740.2(a)(13)"]);
      if (is515(eccn.c)) add("block", "9x515 items controlled for MT reasons cannot use STA.", ["740.2(a)(18)"]);
    }
    const unaddressed = R.filter(r => !STA_C1.has(r) && !STA_BARRED.has(r) && r !== "MT");
    if (unaddressed.length) add("block", `${unaddressed.join(", ")} ${unaddressed.length > 1 ? "are" : "is"} not addressed by any STA authorizing paragraph. Every reason for control that imposes a license requirement must be (AT and UN normally do not apply to A:5 / A:6 destinations; untick them if the Country Chart shows no license requirement).`, ["740.20(b)(1)(i)", "740.20(c)(1)(i)"]);

    // destination (§ 740.20(c), Supp. No. 1 to Part 740)
    const para = staPara(eccn);
    if (!dest) add("info", "Choose the destination (for releases: the foreign national's country) to check the authorizing paragraph.");
    else if (dest === "other") add("block", "The destination is not in Country Group A:5 or A:6. STA is only available for A:5 and A:6 destinations.", ["740.20(c)(1)(i)", "740.20(c)(2)"]);
    else if (A5.has(dest)) {
      if (R.length && R.every(r => STA_C1.has(r) || r === "MT")) add("ok", `${dest} is in Country Group A:5. § 740.20(c)(1) can cover ${R.join(", ")}.`, ["740.20(c)(1)(i)"]);
      if (STA.gnotes[dest]) add("warn", STA.gnotes[dest], ["740.2(a)(26)"]);
    } else if (A6.has(dest)) {
      if (is600(eccn.c) || is515(eccn.c)) add("block", `${dest} is in Country Group A:6. “600 series” items may only go to persons in (and, for natural persons, nationals of) Country Group A:5 or the United States.`, ["740.20(b)(3)(ii)"]);
      else if (R.length && R.some(r => r !== "NS")) add("block", `${dest} is in Country Group A:6, where STA (§ 740.20(c)(2)) only covers items whose sole reason for control is NS.`, ["740.20(c)(2)"]);
      else if (R.length) add(para ? "warn" : "ok", `${dest} is in Country Group A:6. § 740.20(c)(2) covers NS-only items${para ? " that are not designated in this ECCN's STA paragraph — check it above" : ". This ECCN has no STA paragraph"}.`, ["740.20(c)(2)"]);
    }
    if (is600(eccn.c) && STA_G_ITEMS.some(x => x.startsWith(eccn.c + ".") && (code === eccn.c || x.startsWith(code + ".") || code === x || code.startsWith(x + "."))))
      add("warn", `${STA_G_ITEMS.filter(x => x.startsWith(eccn.c)).join(", ")} end items need BIS approval of STA eligibility under § 740.20(g) first.`, ["740.20(b)(3)(iii)", "740.20(g)(1)"]);
    if (is515(eccn.c) && STA_G_ITEMS.some(x => x.startsWith(eccn.c)))
      add("warn", `${STA_G_ITEMS.filter(x => x.startsWith(eccn.c)).join(", ")}: check the ECCN's STA paragraph; STA eligibility for these can be requested under § 740.20(g).`, ["740.20(g)(1)"]);
    return out;
  }

  /* The checklist: [section, [[id, text, cites, show?]]] */
  function staItems(ctx) {
    const { code, eccn, dest, flow } = ctx;
    const s600 = is600(eccn.c), s515 = is515(eccn.c), para = staPara(eccn);
    const tangible = flow === "goods", release = flow === "release";
    return [
      ["1. Item and classification", [
        ["juris", "The item is subject to the EAR and is not under the exclusive export control jurisdiction of another agency (State/ITAR, Energy, NRC).", ["740.20(b)(2)(iv)"]],
        ["class", `The classification is confirmed at paragraph level (${code}), and every reason for control that imposes a Part 742 license requirement for this destination has been identified from the Commerce Country Chart (Supp. No. 1 to Part 738).`, ["740.20(b)(1)(i)"]],
        ["rfc", "No applicable reason for control is EI, SS, SL or CW. MT applies only for the UAVs and unmanned airships covered by (c)(1)(ii).", ["740.20(b)(2)(iii)", "740.20(c)(1)(ii)(A)"]],
        ["excl", "The item is not in an ECCN or paragraph excluded by § 740.20(b)(2)(ii)–(xi) or § 740.2 (see the pre-screen).", ["740.20(b)(2)", "740.20(b)(3)(i)"]],
        ["para", "This ECCN's “Special Conditions for STA” paragraph has been read and does not exclude this item, paragraph or destination.", ["740.20(b)(3)(i)", "740.20(c)(2)"], !!para],
      ]],
      ["2. Destination, parties and authorizing paragraph", [
        ["dest", "The destination (for a release: the foreign national's country, and for natural persons their nationality) is in Country Group A:5, or in A:6 for an item whose only reason for control is NS and that is not designated in the ECCN's STA paragraph.", ["740.20(c)(1)(i)", "740.20(c)(2)"]],
        ["uae", "The ultimate consignee and every end user in the UAE are approved entities listed in Supp. No. 8 to Part 740 as approved for STA.", ["740.2(a)(26)"], dest === "United Arab Emirates"],
        ["p744", "No Part 744 (end-use / end-user, e.g. Entity List, military end use or user, WMD end uses) or Part 746 (embargo) license requirement applies. All parties have been screened.", ["740.20(b)(2)(i)"]],
        ["uvl", "No party to the transaction is on the Unverified List (Supp. No. 6 to Part 744).", ["740.2(a)(17)"]],
        ["gen", "No other restriction on all license exceptions applies (authorization suspended or revoked, General Prohibitions, sanctioned destinations and the others listed in § 740.2(a)).", ["740.2(a)(1)", "740.2(a)(2)", "740.2(a)(6)"]],
      ]],
      ["3. “600 series” and 9x515 items", [
        ["g600", "Every party is in (and, for natural persons, a national of) Country Group A:5 or the United States.", ["740.20(b)(3)(ii)"], s600],
        ["eu600", "The ultimate end user is an A:5 or U.S. government agency named in (b)(3)(ii)(A), or the end use is one in (b)(3)(ii)(B), or the U.S. Government has otherwise authorized the end use and the consignee has confirmed this in writing with the license or approval identifier (C).", ["740.20(b)(3)(ii)"], s600],
        ["prior600", "The purchaser, intermediate consignee, ultimate consignee and end user have previously been approved on a license or other approval (BIS license; DDTC MLA, TAA, WDA or GC).", ["740.20(c)(1)(i)"], s600],
        ["g", "End items in 0A606.a, 8A609.a, 8A620.a or .b, 9A610.a (and the 9x515 items in § 740.20(g)(1)) have been approved by BIS as STA-eligible under § 740.20(g).", ["740.20(b)(3)(iii)", "740.20(g)(1)"], STA_G_ITEMS.some(x => x.startsWith(eccn.c))],
        ["mde", "If the items are “600 Series Major Defense Equipment”, their value in the contract is not more than $25,000,000.", ["740.20(b)(3)(iv)", "740.2(a)(16)"], s600],
        ["mt600", "The items are not controlled for MT reasons (except 9A610.a for “600 series”).", ["740.2(a)(13)", "740.2(a)(18)"], s600 || s515],
        ["chain", "The consignee understands that the item must stay within the original authorization and ultimately reach an eligible end user (“completing the chain”).", ["740.20(b)(3)(iv)~note|Note 1 to § 740.20(b)(2) and (b)(3)"], s600],
      ]],
      [release ? "4. Before the release (§ 740.20(d)(4))" : "4. Before shipment (§ 740.20(d))", release ? [
        ["d4", "The recipient has been notified in writing of the EAR's limits on further release, or has signed an agreement (such as an NDA) with equal or stricter limits that do not expire. Both parties keep a copy.", ["740.20(d)(4)"]],
      ] : [
        ["d1", "The ECCN of each item has been given to the consignee. It need not be given again for the same item to the same consignee while it stays accurate.", ["740.20(d)(1)(i)", "740.20(d)(1)(ii)"]],
        ["d2", `A signed and dated prior consignee statement covering paragraphs (d)(2)(i)–(vi)${s600 ? ", (vii)" : ""}${s600 || s515 ? " and (viii) (end-use checks" + (s600 ? "; for “600 series” only if the consignee is not an A:5 government" : "") + ")" : ""} was obtained in writing before the transaction. Country Group A:5 and A:6 government consignees do not have to provide one.`, ["740.20(d)(2)"]],
        ["log", "A log or other record links each shipment to its consignee statement.", ["740.20(d)(2)"], tangible],
        ["d3", "Each shipment carries a written notice that it is made under License Exception STA, naming the items covered (or saying the whole shipment is) and identifying the shipment.", ["740.20(d)(3)"], tangible],
      ]],
      ["5. Records and after the transaction", [
        ["apr", "The items will not later be reexported under License Exception APR paragraphs (a) or (b).", ["740.20(e)"], tangible],
        ["wa", "Wassenaar Arrangement reporting under § 743.1 has been checked and, if required, made.", ["740.20(f)"]],
        ["rec", "The consignee statement, notices and logs are kept under Part 762.", ["740.20(d)(2)"]],
      ]],
    ].map(([h, rows]) => [h, rows.filter(r => r[3] === undefined || r[3])]).filter(([, rows]) => rows.length);
  }

  let staCtx = null;
  const staKey = c => "sta:" + c;
  const staLoad = c => { try { return JSON.parse(localStorage.getItem(staKey(c))) || null; } catch { return null; } };
  const staSave = () => { try { localStorage.setItem(staKey(staCtx.code), JSON.stringify({ dest: staCtx.dest, flow: staCtx.flow, rfc: [...staCtx.rfc], done: staCtx.done })); } catch { /* storage unavailable */ } };

  function openSta(id) {
    const n = byId.ccl.get(id);
    if (!n || !dlg) return;
    const eccn = n.y === "eccn" ? n : ancestors("ccl", n).find(a => a.y === "eccn");
    if (!eccn) return;
    const all = reasons(eccn), scopes = rfcScopes(eccn);
    const saved = staLoad(n.c) || {};
    staCtx = { code: n.c, node: n, eccn, all, dest: saved.dest || "", flow: saved.flow || "goods",
               rfc: new Set(saved.rfc || rfcDefault(all, scopes, n.c, eccn.c)), done: saved.done || {} };
    const para = staPara(eccn);
    const opt = list => list.map(c => `<option${c === staCtx.dest ? " selected" : ""}>${esc(c)}</option>`).join("");
    dlg.innerHTML = `<form method="dialog" class="sta-in">
      <header class="sta-top">
        <div><div class="kicker"><span class="pill ccl">EAR · § 740.20</span><span class="pill">License Exception STA</span></div>
          <h2 id="sta-h">STA checklist <span class="code">${esc(n.c)}</span></h2>
          <div class="muted">${esc(trimWords(fullTitle(n), 160))}</div></div>
        <button class="btn" value="close" aria-label="Close">✕</button>
      </header>
      <div class="sta-body">
        <p class="chk-disc">${DISCLAIMER}</p>
        <p class="sta-intro">License Exception Strategic Trade Authorization (STA) authorizes exports, reexports and in-country transfers
          to Country Group A:5 and A:6 in place of a Part 742 license, if <b>every</b> reason for control is covered, no limitation in
          § 740.20(b) or § 740.2 applies and the conditions in § 740.20(d) are met. Fill in the transaction, review the pre-screen, then
          verify each item. Ticks are saved in this browser for ${esc(n.c)}.</p>
        <h3>ECCN ${esc(eccn.c)} — Special Conditions for STA</h3>
        <div class="card text sta-para">${para ? linkify(para, "ccl") : `<p class="muted">This ECCN has no “Special Conditions for STA” paragraph, so no ECCN-specific STA limits apply; § 740.20 still does.</p>`}</div>
        <h3>Transaction</h3>
        <div class="sta-form">
          <label>Country of ultimate destination
            <select name="dest"><option value="">Choose a country…</option>
              <optgroup label="Country Group A:5">${opt(STA.groups["A:5"])}</optgroup>
              <optgroup label="Country Group A:6">${opt(STA.groups["A:6"])}</optgroup>
              <option value="other"${staCtx.dest === "other" ? " selected" : ""}>Any other country (not A:5 or A:6)</option></select>
            ${releaseHint(eccn.c, STA.meta.date) || `<span class="hint">For a release in one country, choose the foreign national's country (and nationality).</span>`}</label>
          <fieldset><legend>Type of transaction</legend>${staFlows.map(([v, t]) =>
            `<label class="opt"><input type="radio" name="flow" value="${v}"${v === staCtx.flow ? " checked" : ""}> ${esc(t)}</label>`).join("")}</fieldset>
          <fieldset><legend>Reasons for control that impose a license requirement here</legend>
            ${all.length ? all.map(r => `<label class="opt rfcrow"><input type="checkbox" name="rfc" value="${esc(r)}"${staCtx.rfc.has(r) ? " checked" : ""}> <span class="pill rfc">${esc(r)}</span>
                <span class="scope-t">${esc(trimWords((scopes[r] || []).join(" · "), 300))}</span></label>`).join("")
                         : `<span class="muted">No reasons for control found in the ECCN text.</span>`}
            <span class="hint">From ${esc(eccn.c)}'s License Requirements table and the Commerce Country Chart. Pre-ticked from the table${n.y === "item" ? " for this paragraph" : " (reasons for the whole entry)"}; AT and UN are left unticked. Tick or untick so that exactly the reasons requiring a license for this item and destination are selected.</span></fieldset>
        </div>
        <h3>Pre-screen</h3><div id="sta-screen" aria-live="polite"></div>
        <h3>Checklist <span class="muted" id="sta-prog"></span></h3><div id="sta-list"></div>
        <p class="sta-foot muted">${DISCLAIMER}
          Text: eCFR ${esc(STA.meta.date)} (${esc(STA.meta.titles["740.20"])}).</p>
      </div>
      <footer class="sta-bot">
        <button type="button" class="btn" id="sta-reset">Clear ticks</button>
        <button type="button" class="btn" id="sta-print">Print</button>
        <a class="btn" href="https://www.ecfr.gov/current/title-15/part-740/section-740.20" target="_blank" rel="noopener">§ 740.20 on eCFR ↗</a>
        <button class="btn primary" value="close">Done</button>
      </footer></form>`;
    staRender();
    const f = dlg.querySelector("form");
    f.addEventListener("change", e => {
      const t = e.target;
      if (t.name === "dest") staCtx.dest = t.value;
      else if (t.name === "flow") staCtx.flow = t.value;
      else if (t.name === "rfc") t.checked ? staCtx.rfc.add(t.value) : staCtx.rfc.delete(t.value);
      else if (t.name === "chk") { staCtx.done[t.value] = t.checked; staSave(); staProgress(); return; }
      else return;
      staSave(); staRender();
    });
    f.querySelector("#sta-reset").onclick = () => { staCtx.done = {}; staSave(); staRender(); };
    f.querySelector("#sta-print").onclick = printDlg;
    showDlg();
  }

  function staRender() {
    const findings = staScreen(staCtx);
    const blocked = findings.some(f => f.level === "block"), warned = findings.some(f => f.level === "warn");
    const verdict = blocked ? ["block", "STA is not available for this transaction as described."]
      : !staCtx.dest || !staCtx.rfc.size ? ["info", "Complete the transaction details above."]
      : [warned ? "warn" : "ok", `STA may be available${warned ? " — resolve the points marked ! first" : ""}. Verify every item in the checklist.`];
    $("#sta-screen", dlg).innerHTML = findingsHtml(verdict, findings);
    $("#sta-list", dlg).innerHTML = checklistHtml(staItems(staCtx), staCtx.done);
    staProgress();
  }
  function staProgress() { $("#sta-prog", dlg).textContent = progressText(); }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-sta]");
    if (b) openSta(b.dataset.sta);
  });

  /* ------------------------------------------------------------------ List Based License Exceptions */
  // The panel in the Reason for Control result. It screens License Exceptions LVS (§ 740.3), GBS (§ 740.4) and TSR
  // (§ 740.6) for the item and destination, from the ECCN's own lines (node.lb, scripts/build_data.py), the Country
  // Groups and pinned country lists in data/part740.js and the RFC dialog's rows. The rules are numbered as in the
  // rule table of docs/designs/lble_panel.md. ✕ = ruled out by the text and the inputs; ! = check it yourself;
  // ✓ = only the conditions this tool can check are met.
  const LX_EX = [["LVS", "§ 740.3", "Shipments of limited value"], ["GBS", "§ 740.4", "Shipments to Country Group B countries"],
                 ["TSR", "§ 740.6", "Technology and software under restriction"]];
  const LX_SCOPE = { LVS: "740.3(a)", GBS: "740.4", TSR: "740.6(a)" };      // what the exception covers
  const LX_B_CITE = { LVS: "740.3(b)", GBS: "740.4", TSR: "740.6(a)" };     // its destinations
  const LX_CHART = new Set(P740 ? P740.chart_names : []);
  const LX_B = new Set(P740 ? P740.groups.B : []);
  const LX_LISTS = P740 ? P740.lists : { UN_746: [], CC_EXEMPT: [], CC_NATO_LATER: [] };
  const usd = n => "$" + n.toLocaleString("en-US");
  /* The net value as typed: "$1,500" -> 1500; null when blank, not a number or negative. */
  const lxValue = s => { const t = String(s || "").replace(/[$,\s]/g, ""); return /^\d+(?:\.\d+)?$/.test(t) ? +t : null; };
  const lxLink = (label, url) => `<a href="${url}" target="_blank" rel="noopener">${esc(label)}</a>`;
  const lxDate = () => P740.meta.date;

  // § 744.9 and § 744.23 name some codes directly: lx-enduse adds the sentence on the pages they name.
  const LX_744 = [
    { codes: ["3A001.z.1", "3A001.z.2", "3A001.z.3"], links: [["§ 744.23(a)(3)(i)(A)", 23, "(a)(3)(i)(A)"], ["§ 744.23(c)", 23, "(c)"]],
      text: "This item is named in § 744.23(a)(3)(i)(A): a license is required if the consignee or its ultimate parent is headquartered in Macau or a Country Group D:5 country, and only the § 740.2(a)(9)(ii) exceptions can overcome it (§ 744.23(c)); LVS, GBS and TSR are not among them." },
    { codes: ["0A504", "6A002", "6A003", "6A993.a", "8A002.d"], links: [["§ 744.9(a)", 9, "(a)"], ["§ 744.9(e)", 9, "(e)"]],
      text: "This item is named in § 744.9: if the end user is a military end user (national armed services, national guard, national police, government intelligence or reconnaissance organizations, or anyone supporting military end uses), or the item will be built into a 0A919 military commodity, a license is required outside Country Group A:1 (for 6A003.a.3, a.4 and a.6, and for 0A919 use, outside Australia, Canada and the United Kingdom). Only GOV can then be used (§ 744.9(e)). For 0A504 this applies when it incorporates 6A002 or 6A003 items, or 6A993.a items at 9 Hz or less; for 6A993.a, items at 9 Hz or less." },
  ];
  const LX_TRANSIT_URL = "https://www.ecfr.gov/current/title-15/part-736/section-736.2#p-736.2(b)(8)(ii)";

  /* "Before using any exception": facts about parties, end uses and route that the tool cannot know. */
  function lxGeneral(ctx) {
    const enduse = "No Part 744 end-use or end-user requirement applies (for example nuclear, missile, chemical or biological weapons, military, advanced-computing or data-center end uses, and cameras for military end users including national police, §§ 744.2–744.5, 744.9, 744.21, 744.23, 744.24), and BIS has not informed you that a license is required.";
    const extra = LX_744.map(r => [r, codeMatch(ctx.code, r.codes)]).filter(([, m]) => m).map(([r, m]) =>
      ` ${m.parts ? `${partsText(m.parts)}: ` : ""}${esc(r.text)} ${r.links.map(([l, n, p]) => lxLink(l, ecfrUrl(744, n, p, lxDate()))).join(", ")}`).join("");
    const transit = "If the shipment passes through a country listed in § 736.2(b)(8)(ii), the export is also authorized to that country (General Prohibition 8).";
    return [
      ["lx-party", "All parties (purchaser, intermediate and ultimate consignees, end user) have been screened against the Entity List, the Military End-User List, the Denied Persons List and the SDN list, including entities owned 50% or more by listed parties. None is listed.", ["740.2(a)(2)"]],
      ["lx-uvl", "No party to the transaction is on the Unverified List (Supp. No. 6 to Part 744).", ["740.2(a)(17)"]],
      ["lx-enduse", enduse, ["740.2(a)(2)"], undefined, esc(enduse) + extra],
      ["lx-transit", transit, ["740.2(a)(2)"], undefined, esc(transit).replace("§ 736.2(b)(8)(ii)", lxLink("§ 736.2(b)(8)(ii)", LX_TRANSIT_URL))],
    ];
  }

  /* Checklist rows for a shown exception. */
  function lxItems(ctx, k, line) {
    const sens = "If the item is on the Sensitive List (Supp. No. 6 to Part 774) and this is an export (not a reexport) to a country that is not a Wassenaar member (Supp. No. 1 to Part 743), report it to BIS twice a year (§ 743.1).";
    if (k === "LVS") return [
      ...(line && line.s === "usd" ? [
        ["lx-lvs-net", "The value entered is this order's net value for this ECCN: the selling price of the items in the same order under the same ECCN, less shipping and transport charges (§ 740.3(c)(2)).", ["740.3(c)(2)"]],
        ["lx-lvs-split", "The order is a real order. It has not been split, or adjusted, to fit under the limit. One order may be shipped in parts only if the whole order is within the limit.", ["740.3(d)(1)(ii)", "740.3(d)(1)(iii)"]],
        ["lx-lvs-annual", `This calendar year's LVS exports to this consignee under this ECCN, including this order, total no more than 12 times the limit (${usd(12 * line.n)}).`, ["740.3(d)(2)"]],
      ] : []),
      ["lx-lvs-743", sens, ["740.3(f)"]],
      ["lx-lvs-docs", "Export documents and records: the ECCN and “LVS” in the EEI filing where one is required (§ 758.1(g)(2)); EEI is required whatever the value for “600 series” and 9x515 items and the firearms entries in § 758.1(b)(9) (§ 758.1(b)(3)); the Destination Control Statement on the commercial invoice (§ 758.6). Records kept for 5 years (§ 762.6), including the order's net value and the yearly total to this consignee.", []],
    ];
    if (k === "GBS") return [
      ["lx-gbs-743", sens, ["740.4"]],
      ["lx-gbs-docs", "Export documents and records: the ECCN and “GBS” in the EEI filing where one is required (§ 758.1(g)(2)); EEI is required whatever the value for “600 series” and 9x515 items and the firearms entries in § 758.1(b)(9) (§ 758.1(b)(3)); the Destination Control Statement on the commercial invoice (§ 758.6). Records kept for 5 years (§ 762.6).", []],
    ];
    const t3e069 = "For 3E069, the assurance also covers § 740.6(a)(1)(iv): no reexport to, or release to nationals of, Country Group D:5, Macau or a destination under the RS control in 3A999.";
    return [
      ["lx-tsr-assure", "Written assurance received from the consignee before export, as this paragraph requires. The assurance continues to bind the consignee after export; direct products of the technology can themselves be subject to the EAR (§ 734.9(b)).",
        [ctx.eccn.c[1] === "D" ? "740.6(a)(2)" : "740.6(a)(1)"]],
      ...(codeMatch(ctx.code, ["3E069"]) ? [["lx-tsr-3e069", t3e069, ["740.6(a)(1)(iv)"], undefined, linkify(esc(t3e069), "ccl")]] : []),
      ["lx-tsr-deemed", "If this is a release to a foreign person, the destination chosen is that person's most recent country of citizenship or permanent residency (§ 734.13(b), § 734.14(b)).", []],
      ["lx-tsr-743", sens.replace(/\.$/, ". Releases to foreign nationals in the U.S. are not reported."), ["740.6(b)"]],
      ["lx-tsr-docs", "Export documents and records: the ECCN and “TSR” in the EEI filing where one is required (§ 758.1(g)(2)); for a tangible export that needs no EEI, “TSR” on the loading documents (§ 758.1(c)(5)); the Destination Control Statement for tangible shipments (§ 758.6). Records kept for 5 years (§ 762.6), including the written assurance.", []],
    ];
  }

  /* Each License Requirements row's class for the panel: applies, unresolved, conditional, overridden, scoped or
     excluded (docs/designs/lble_panel.md, "Terms used in the table"). */
  function lxRows(ctx) {
    const { rows, on, def, dest, node, code } = ctx;
    return rows.map((row, i) => {
      const res = on[i] ? rowResult(row, dest) : "";
      let cls;
      if (on[i] && def[i] && row.sc.conditional) cls = "conditional";
      // ticked by default, but the row excepts paragraphs under this page, or excepts some items in words: the item may be excepted
      else if (on[i] && def[i] && (row.sc.worded || row.sc.except.some(c => c.startsWith(code + ".")))) cls = "partial";
      else if (on[i]) cls = res === "x" || res === "none" ? "applies" : "unresolved";
      else if (def[i]) cls = "overridden";
      else if (node.y !== "item" || row.sc.described || row.sc.codes.some(c => c.startsWith(code + "."))) cls = "scoped";
      else cls = "excluded";
      return { row, cls, res };
    });
  }
  const LX_DOUBT = ["unresolved", "scoped", "overridden", "conditional", "partial"];
  const lxRowNote = ({ row, cls }) => cls === "unresolved" ? `${row.r} (${row.chart || row.scope}): not decided by a Country Chart column`
    : cls === "scoped" ? `${row.r}: confirm your item is not in: ${row.scope}`
    : cls === "overridden" ? `${row.r} (${row.scope}): you unticked this row; confirm it does not apply`
    : cls === "partial" ? `${row.r}: confirm your item is not one this row excepts: ${row.scope}`
    : `${row.r}: applies only if your item meets the condition “${row.sc.cond}”`;
  /* "If MT applies to your item (…), …" for rows of doubtful class; overridden rows are named as unticked. */
  const lxIf = (reason, xs, then) => {
    const un = xs.filter(x => x.cls === "overridden"), other = xs.filter(x => x.cls !== "overridden");
    return [un.length ? `You unticked ${reason} (${un.map(x => x.row.scope).join("; ")}); confirm it does not apply.` : "",
            `If ${reason} applies to your item${other.length ? ` (${other.map(x => x.cls === "conditional" ? x.row.sc.cond : x.row.scope).join("; ")})` : ""}, ${then}.`].filter(Boolean).join(" ");
  };

  /* {ex: {LVS|GBS|TSR: {line, status, findings, items}}, hidden: [{key, line, reason, cites}], none, nameOk} */
  function lxScreen(ctx) {
    const { eccn, dest } = ctx, lb = eccn.lb || {}, commodity = /^\d[ABC]/.test(eccn.c);
    const rows = lxRows(ctx), nameOk = LX_CHART.has(dest);
    const nameNote = `${dest} is not in the Country Chart the Country Group lists were built from; set CHART_DATE to the chart date build_rfc.py used and rebuild build_part740.py.`;
    const of = (reason, classes) => rows.filter(x => x.row.r === reason && classes.includes(x.cls));
    const ex = {}, hidden = [];
    if (!Object.keys(lb).length) {
      for (const [k] of LX_EX) hidden.push({ key: k, line: null, reason: "This entry has no List Based License Exceptions section.", cites: [LX_SCOPE[k]] });
      return { ex, hidden, none: true, nameOk };
    }
    for (const [k] of LX_EX) {
      const line = lb[k];
      // rule 2: item type; rule 1: "N/A"
      if (k !== "TSR" && !commodity) { hidden.push({ key: k, line, reason: "LVS and GBS cover commodities only; this entry is software or technology.", cites: [LX_SCOPE[k]] }); continue; }
      if (k === "TSR" && commodity) { hidden.push({ key: k, line, reason: "TSR covers software and technology only (§ 740.6(a)); this entry is a commodity.", cites: [LX_SCOPE[k]] }); continue; }
      if (line && line.s === "na") { hidden.push({ key: k, line, reason: `The entry's ${k} line is N/A.`, cites: [LX_SCOPE[k]] }); continue; }
      const f = [], add = (level, text, cites = [], links) => f.push({ level, text, cites, ...(links ? { links } : {}) });
      // the line itself (rules 3, 21–24, 26)
      if (!line) add("warn", `No ${k} line found; read the ECCN.`, [LX_SCOPE[k]]);
      else if (k === "LVS" && line.s === "usd") {
        const v = lxValue(ctx.nv);
        if (v === null) add("warn", `Enter the net value to compare it with the LVS limit of ${usd(line.n)}.`, ["740.3(c)(2)"]);
        else if (v > line.n) add("block", `${usd(v)} is over the ${usd(line.n)} limit.`, ["740.3(b)"]);
        else add("warn", `${usd(v)} is within the LVS limit of ${usd(line.n)}. Confirm the LVS items below before relying on it.`, ["740.3(c)(2)", "740.3(d)"]);
      } else if (k === "LVS") add("warn", "Read the LVS line quoted above: it has conditions or more than one figure, so the tool does not test the value against it.", ["740.3(a)"]);
      else if (line.s === "other") add("warn", `Read the ${k} line quoted above: its conditions decide whether ${k} covers your item.`, [LX_SCOPE[k]]);
      // § 740.2 code lists (rules 5, 12–14)
      f.push(...lx7402(ctx, k));
      // MT (rules 6–7)
      if (of("MT", ["applies", "unresolved"]).length) add("block", "The item is controlled for MT reasons; § 740.2(a)(5) does not list LVS, GBS or TSR.", ["740.2(a)(5)(i)", "740.2(a)(5)(ii)"]);
      else if (of("MT", LX_DOUBT).length) add("warn", lxIf("MT", of("MT", LX_DOUBT), "LVS, GBS and TSR are not available"), ["740.2(a)(5)(i)"]);
      // Part 746 regions of Ukraine (rule 9)
      if (dest === "Ukraine") add("warn", "If the item goes to the Crimea, Donetsk (DNR) or Luhansk (LNR) regions of Ukraine, LVS, GBS and TSR are not available.",
        ["740.2(a)(6)"], [["§ 746.6(c)", ecfrUrl(746, 6, "(c)", lxDate())]]);
      // “600 series” and 9x515 (rule 10)
      if (is600(eccn.c) || is515(eccn.c)) {
        if (inD5(dest)) add("block", `${dest} is in Country Group D:5: “600 series” and 9x515 items may not use ${k} there.`, ["740.2(a)(12)"]);
        else add("warn", `${k} is not available if the item is shipped from, or was made in, Country Group D:5 or Hong Kong.`, ["740.2(a)(12)"]);
      }
      // Country Groups (rules 16–17; rule 4 when the destination is not a chart name the lists were built from)
      if (!LX_B.has(dest)) add(nameOk ? "block" : "warn", nameOk ? `${dest} is not in Country Group B.` : nameNote, [LX_B_CITE[k]]);
      if (k !== "LVS" && (dest === "Sudan" || dest === "Ukraine")) add("block", `${k} may not be used for exports to ${dest}.`, [LX_SCOPE[k]]);
      // RFC rows (rules 18–20)
      if (k !== "LVS") {
        for (const x of rows) if (x.cls === "applies" && x.row.r !== "NS" && x.res === "x")
          add("block", `License required for ${x.row.r} (${x.row.col}), not NS only.`, x.row.r === "CC" ? [LX_SCOPE[k], "740.2(a)(4)"] : [LX_SCOPE[k]]);
        const doubt = rows.filter(x => LX_DOUBT.includes(x.cls));
        if (doubt.length) add("warn", `Rows to check before relying on ${k}: ${doubt.map(lxRowNote).join("; ")}.`, [LX_SCOPE[k]]);
        if (!rows.some(x => x.cls === "applies" && x.row.r === "NS" && x.res === "x"))
          add("warn", `No NS license requirement found; if no license is required, ${k} is not needed.`, [LX_SCOPE[k]]);
      }
      // UN arms embargoes (rules 28–29)
      if (LX_LISTS.UN_746.includes(dest)) {
        const link = [["§ 746.1(b)(4)", ecfrUrl(746, 1, "(b)(4)", lxDate())]];
        if (of("UN", ["applies", "unresolved"]).length) add("block", `UN arms embargo: items with a UN reason for control may use no license exception but GOV to ${dest}.`, [], link);
        else if (of("UN", LX_DOUBT).length) add("warn", lxIf("UN", of("UN", LX_DOUBT), `only GOV is available to ${dest}`), [], link);
      }
      // crime control (rules 30–31), LVS only
      if (k === "LVS" && !LX_LISTS.CC_EXEMPT.includes(dest)) {
        const later = LX_LISTS.CC_NATO_LATER.includes(dest), x = of("CC", ["applies"]).filter(y => y.res === "x"), doubt = of("CC", LX_DOUBT);
        const nato = `${dest} joined NATO after § 772.1's list was written; confirm whether § 740.2(a)(4)(i) exempts it.`;
        if (x.length && !later) add(nameOk ? "block" : "warn", nameOk ? `License required for crime control reasons (${x.map(y => y.row.col).join(", ")}); § 740.2(a)(4) allows only GOV, BAG and STA.` : nameNote, ["740.2(a)(4)", "740.2(a)(4)(i)"]);
        else if (x.length) add("warn", `${nato} If it does not, LVS is not available (crime control, ${x.map(y => y.row.col).join(", ")}).`, ["740.2(a)(4)", "740.2(a)(4)(i)"]);
        if (doubt.length) add("warn", `${lxIf("crime control", doubt, "LVS is not available (§ 740.2(a)(4))")}${later ? ` ${nato}` : ""}`, ["740.2(a)(4)", "740.2(a)(4)(i)"]);
      }
      // ✓ (rule 27): GBS or TSR "Yes" and nothing above gave ✕ or !
      if (k !== "LVS" && line && line.s === "yes" && !f.length)
        add("ok", "Conditions this tool could check are met — verify before relying on it, and complete Before using any exception.", [LX_SCOPE[k]]);
      const status = f.some(x => x.level === "block") ? "block" : f.some(x => x.level === "ok") && f.every(x => x.level === "ok") ? "ok" : "warn";
      ex[k] = { line, status, findings: f, items: lxItems(ctx, k, line) };
    }
    return { ex, hidden, none: false, nameOk };
  }

  const lxFindingsHtml = findings => `<ul class="sta-find">${findings.map(f => { const lv = f.level === "info" ? "warn" : f.level;
    return `<li class="${lv}"><span class="ico" aria-label="${lv}">${FIND_ICON[lv]}</span><div>${esc(f.text)}<div class="cites">${regCites(f.cites)}${(f.links || []).map(([l, u]) =>
      `<a class="sta-cite plain" href="${u}" target="_blank" rel="noopener">${esc(l)} ↗</a>`).join("")}</div></div></li>`; }).join("")}</ul>`;
  const LX_STATUS = { block: "Not available for this item and destination", warn: "Check the points marked ! before relying on it",
                      ok: "Conditions this tool could check are met — verify before relying on it, and complete Before using any exception" };

  function lxHtml(ctx, screen, heading) {
    const { eccn, dest } = ctx, lb = eccn.lb || {}, d = lxDate(), url = (p, n, para = "") => ecfrUrl(p, n, para, d);
    const quote = line => `<div class="lx-line text">${linkify(line.h, "ccl")}</div>`;
    const ss = ctx.rows.some(r => r.r === "SS");
    const sections = [["Before using any exception", lxGeneral(ctx),
      `License exceptions do not overcome General Prohibitions 4–10. For GP 5 see Part 744; for GP 6 see Part 746 (§ 732.4(a)).`]];
    const blocks = LX_EX.filter(([k]) => screen.ex[k]).map(([k, sec, title]) => {
      const e = screen.ex[k];
      return `<section class="lx-ex">
        <div class="lx-head ${e.status}"><span class="ico" aria-label="${e.status}">${FIND_ICON[e.status]}</span><b>${k}</b><span class="muted">${esc(sec)} ${esc(title)}</span><span class="lx-status">${esc(LX_STATUS[e.status])}</span></div>
        ${e.line ? quote(e.line) : ""}<p class="lx-src muted">From <a href="${href("ccl", eccn)}">${esc(eccn.c)}</a>, List Based License Exceptions.</p>
        ${lxFindingsHtml(e.findings)}
        ${checklistHtml([[`${k} checklist`, e.items]], ctx.lx, "lxchk")}
      </section>`;
    }).join("");
    const none = !screen.none ? "" : ss
      ? `<p class="lx-none">This entry is controlled for short supply (SS). Part 740 license exceptions are not used for it (${lxLink("§ 732.4(b)(4)(ii)", ecfrUrl(732, 4, "(b)(4)(ii)", d))}); Part 754 sets its license requirements and exceptions, for example WRC for unprocessed western red cedar (${lxLink("§ 754.4(c)", ecfrUrl(754, 4, "(c)", d))}).</p>`
      : `<p class="lx-none">This entry has no List Based License Exceptions section, so LVS, GBS and TSR are not available for it.</p>`;
    const hidden = screen.hidden.length ? `<details class="lx-hidden"><summary>Not shown: ${screen.hidden.map(h => h.key).join(", ")}</summary><ul>${screen.hidden.map(h =>
      `<li><b>${h.key}</b>: ${esc(h.reason)}${h.line ? quote(h.line) : ""}<div class="cites">${regCites(h.cites)}</div></li>`).join("")}</ul></details>` : "";
    return `<h3>${esc(heading)}</h3>
      <p class="lx-legend">✕ ruled out by the text and your inputs · ! check this yourself · ✓ conditions this tool could confirm</p>
      ${screen.nameOk ? "" : `<p class="lx-note">${esc(dest)} is not in the Country Chart the Country Group lists were built from; set <code>CHART_DATE</code> to the chart date <code>build_rfc.py</code> used and rebuild <code>build_part740.py</code>.</p>`}
      ${none}
      <p class="lx-file"><span class="muted" id="lx-prog"></span> These ticks are for this ECCN, not a record of a shipment. Print and file the dialog with the export records.
        <button type="button" class="btn" id="lx-reset">Clear panel ticks</button></p>
      ${checklistHtml(sections, ctx.lx, "lxchk")}
      ${blocks}
      ${hidden}
      <div class="lx-other"><h4>Other exceptions</h4><ul>
        ${lb.APP ? `<li><b>APP</b> (${lxLink("§ 740.7", url(740, 7))}): ${quote(lb.APP)}</li>` : ""}
        ${lb.ENC ? `<li>${lxLink("ENC (§ 740.17)", url(740, 17))}: Not screened here: some ENC uses need a classification request first (${lxLink("§ 748.3", url(748, 3))}).</li>` : ""}
        <li>${lxLink("TMP (§ 740.9)", url(740, 9))}, ${lxLink("RPL (§ 740.10)", url(740, 10))}: Not screened here: check if the transaction is temporary, or for servicing or replacement parts.</li></ul></div>
      <p class="lx-next">No exception fits? Apply for a license (${lxLink("§ 748.1", url(748, 1))}; not for items already shipped). Unsure of the classification? Ask BIS to classify the item (${lxLink("§ 748.3(b)", url(748, 3, "(b)"))}). Unsure how the EAR applies to this transaction? Ask for an advisory opinion (${lxLink("§ 748.3(c)", url(748, 3, "(c)"))}).</p>
      <details class="lx-limits"><summary>What this panel does not cover</summary><ul>
        <li>Screened here: LVS, GBS, TSR and STA. Not screened: all other Part 740 exceptions, and Authorization VEU (${lxLink("§ 748.15", url(748, 15))}); check them yourself.</li>
        <li>§ 740.2 paragraphs not screened here: (a)(1), (a)(15), (a)(16), (a)(19)–(a)(23). (a)(2) and (a)(17) are in Before using any exception.</li>
        <li>Hong Kong has no Country Chart row: choose China, and confirm that China's treatment applies to your export. China is in Country Group D:5, so § 740.2(a)(12) is applied. § 740.2(a)(19) and (a)(20), which apply only to Hong Kong, are not screened.</li>
        <li>STA judges reasons for control separately from this table.</li>
        <li>LVS, GBS and TSR authorize exports and reexports. Transfers within a country (${lxLink("§ 734.16", url(734, 16))}) are not screened.</li>
        <li>Items for a foreign vessel or aircraft: the exception must also cover the countries ${lxLink("§ 744.7", url(744, 7))} names (where it is, where it is registered, and who controls it).</li>
        <li>Using a license exception certifies that its terms are met (${lxLink("§ 740.1(b)", url(740, 1, "(b)"))}); a wrong claim can be a false statement (${lxLink("§ 764.2(g)", url(764, 2, "(g)"))}). If you find an error after export, see voluntary self-disclosure (${lxLink("§ 764.5", url(764, 5))}).</li>
        <li>A ✓ here is not the BIS finding that ends a license's conditions on reexport (${lxLink("§ 750.7(i)", url(750, 7, "(i)"))}).</li></ul></details>
      <p class="lx-dates muted">Sources: CCL eCFR ${esc(META.date)}, Part 740 eCFR ${esc(d)}, Country Chart eCFR ${esc(RFC.meta.date)}.</p>`;
  }

  function lxRender() {
    const el = $("#lx", dlg);
    if (!el) return;
    if (!P740) { el.innerHTML = `<p class="muted">License exception data (part740.js) is not loaded.</p>`; return; }
    if (!META.ccl.lb) { el.innerHTML = `<p class="muted">The CCL data has no license exception lines; rebuild with <code>build_data.py</code>.</p>`; return; }
    const xs = rfcCtx.rows.some((r, i) => rfcCtx.on[i] && rowResult(r, rfcCtx.dest) === "x");
    el.innerHTML = lxHtml(rfcCtx, lxScreen(rfcCtx), xs ? "List Based License Exceptions" : "If a license is required:");
    $("#lx-prog", dlg).textContent = progressText("lxchk");
  }

  /* ------------------------------------------------------------------ Reason for Control checklist */
  // License determination by Reason for Control and the Commerce Country Chart (15 CFR 738.4). The chart,
  // footnotes and the Part 738 text come from data/rfc.js (scripts/build_rfc.py); the row parsing and the
  // checklist below are written from §§ 738.2–738.4.
  const RFC_COLS = RFC ? RFC.columns : [];
  // § 738.3(a)(1): a license is required for all destinations for these entries
  const RFC_ALL_DEST = ["0A983", "5A001.f.1", "5A980", "5D980", "5E980"];
  const RFC_ALL_DEST_FOR = ["5D001", "5E001"];          // only the software / technology "for 5A001.f.1"

  /* The ECCN's License Requirements section (stored HTML up to "List Based License Exceptions"). */
  function licSection(eccn) {
    const h = eccn.h || "";
    const end = h.search(/<b>\s*List Based License Exceptions/i);
    return end < 0 ? h : h.slice(0, h.lastIndexOf("<p", end));
  }
  /* Rows of the License Requirements: [{r, scope, chart, col}] where col is a Country Chart column such as "NS 2". */
  function licRows(eccn) {
    const sec = licSection(eccn), rows = [];
    const colOf = (r, txt) => {
      const m = txt.match(/\b([A-Z]{2})\s+Column\s+(\d)\b/) || txt.match(/^\s*()Column\s+(\d)\b/);
      const k = m && `${m[1] || r} ${m[2]}`;
      return k && RFC_COLS.includes(k) ? k : null;
    };
    for (const tr of sec.matchAll(/<tr>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>\s*<\/tr>/g)) {
      const left = plain(tr[1]), right = plain(tr[2]);
      const m = left.match(/^([A-Z]{2})\b/);
      if (m) rows.push({ r: m[1], scope: left.replace(/^[A-Z]{2}\s*/, ""), chart: right, col: colOf(m[1], right) });
    }
    // controls stated in running text instead of the table, e.g. "CW applies to 1C351.d.15 ..."
    const outsideTables = sec.replace(/<table[\s\S]*?<\/table>/g, "");
    for (const p of outsideTables.matchAll(/<p class="(?:p|fp-1)">([\s\S]*?)<\/p>/g)) {
      const t = plain(p[1]).replace(/^Control\(s\):?\s*/, "");
      const m = t.match(/^([A-Z]{2})\s+appl(?:y|ies)\b/);
      if (m && RFC.reasons[m[1]]) rows.push({ r: m[1], scope: t.replace(/^[A-Z]{2}\s*/, ""), chart: t, col: colOf(m[1], t) });
    }
    // n: the row's position among that reason's rows, as in build_data.py's row census key "<ECCN> <reason> <n>"
    const seen = {};
    for (const row of rows) { row.n = seen[row.r] = (seen[row.r] || 0) + 1; row.sc = rowScope(row, eccn.c); }
    for (const r of reasons(eccn)) if (!rows.some(x => x.r === r))
      rows.push({ r, scope: "No row for this reason in the License Requirements table: read the ECCN text.", chart: "", col: null, norow: true,
        sc: { entire: true, codes: [], except: [], worded: false, described: false, conditional: false } });
    return rows;
  }
  /* Read a row's scope once: {entire, codes, except, described, conditional, cond}. Shorthand after a full code
     (".c", ".16", "a.2") is expanded. In "(except …)" and later "except" parts, each clause that starts with a code
     gives exceptions; one that starts with words ("except those … items exported for …") is a description. The main part
     is read clause by clause (split at ";" and sentence ends), each clause up to its first condition word
     (meta.ccl.qualifiers), so codes inside a condition never tick a row. A scope that names no code of the ECCN, or
     holds a range, a bare list letter or a worded exception, is described; one that names codes and then a condition
     word is conditional, and cond is the scope text from that word. Rules: docs/designs/lble_panel.md, "Reading a
     row's scope"; build_data.py's row census reads rows the same way. */
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const QUAL_RE = (META.ccl.qualifiers || []).length
    ? new RegExp(`\\b(?:${META.ccl.qualifiers.map(reEsc).join("|")})\\b`, "i") : null;
  const COND_EXTRA = new Set(META.ccl.cond_extra || []);
  const CLAUSE_RE = /;|\.\s+(?=[A-Z])/;
  function rowScope(row, eccnCode) {
    const code = `${reEsc(eccnCode)}(?:\\.[0-9a-z]+)*|\\.[0-9a-z]+(?:\\.[0-9a-z]+)*|[a-z]\\.\\d+(?:\\.[0-9a-z]+)*`;
    const tokRe = new RegExp(`(?<![\\w.])(?:${code})`, "g"), startsCode = new RegExp(`^[\\s,:]*(?:(?:and|or|for)\\s+)?(?:${code})(?![\\w])`);
    const loose = /\b[a-z](?:\.[0-9a-z]+)*\s+(?:to|through)\s+\.?[a-z](?:\.\d|\b)|(?:,|\band|\bor)\s+[a-z]\b(?!\.)/;
    const upTo = t => { const q = QUAL_RE && t.match(QUAL_RE); return q ? t.slice(0, q.index) : t; };
    const clauses = t => t.split(CLAUSE_RE).map(upTo);              // the text read for codes
    /* codes in some texts; alone: the ECCN's code appeared on its own. An exception part follows a full code in the
       main part, so its shorthand (".b.5") is read from the ECCN's code (ex). */
    const read = (texts, ex) => {
      const codes = []; let prev = ex ? eccnCode : null, alone = false;
      for (const t of texts) for (const [tok] of t.matchAll(tokRe)) {
        let c;
        if (tok === eccnCode) { alone = true; prev = tok; continue; }
        if (tok.startsWith(eccnCode)) c = tok;
        else if (!prev) continue;                                  // shorthand with no full code before it
        else if (/^\.\d+$/.test(tok) && prev !== eccnCode) c = prev.slice(0, prev.lastIndexOf(".")) + tok;
        else c = eccnCode + (tok[0] === "." ? "" : ".") + tok;
        codes.push(c); prev = c;
      }
      return { codes, alone };
    };
    const exParts = [];
    // cut out "(except …)", keeping the indexes of the rest in step with the scope
    const text = row.scope.replace(/\(\s*except\b([^)]*)\)/gi, (m, inner) => { exParts.push(inner); return " ".repeat(m.length); });
    const [main, ...rest] = text.split(/\bexcept\b/i);
    exParts.push(...rest);
    // a "Note: …" clause after the exceptions adds to the row; it does not except anything
    const exClauses = exParts.flatMap(t => t.split(CLAUSE_RE)).filter(t => t.trim() && !/^\s*Note\b/.test(t));
    const listed = exClauses.filter(t => startsCode.test(t)).map(upTo), worded = exClauses.length > listed.length;
    const mainText = clauses(main), m = read(mainText);
    // in a listed exception, a bare letter after a comma, "and" or "or" is a paragraph of the ECCN ("except 1B001.d.4, e and f")
    const except = [...read(listed, true).codes, ...listed.flatMap(t => [...t.matchAll(/(?:,|\band|\bor)\s+([a-z])\b(?!\.)/g)].map(x => `${eccnCode}.${x[1]}`))];
    const all = /entire entry/i.test(mainText[0]);
    const entire = all || (m.alone && !m.codes.length);
    const described = (!entire && !m.codes.length) || worded || [...mainText, ...listed].some(t => loose.test(t));
    // the first condition word after the first code named
    const first = main.search(new RegExp(`(?<![\\w.])${reEsc(eccnCode)}`)), q = first < 0 || !QUAL_RE ? null : main.slice(first).match(QUAL_RE);
    const named = m.codes.length || m.alone;
    const conditional = !all && (!!(named && q) || COND_EXTRA.has(`${eccnCode} ${row.r} ${row.n}`));
    return { entire, codes: m.codes, except, worded, described, conditional, cond: q ? row.scope.slice(first + q.index).trim().replace(/\.$/, "") : "" };
  }
  /* Does a row apply to this paragraph? Rows for the entire entry do (unless an exception names this paragraph or a
     parent); rows naming this paragraph or a parent do. At ECCN level, rows for only some paragraphs start unticked. */
  function rowApplies(row, code, eccnCode) {
    if (row.norow) return true;
    const chain = [];
    for (let c = code; c && c !== eccnCode; c = c.slice(0, c.lastIndexOf("."))) chain.push(c);
    const { entire, codes, except } = row.sc, excepted = chain.some(c => except.includes(c));
    return !excepted && (entire || chain.some(c => codes.includes(c)));
  }

  let rfcCtx = null;
  const rfcKey = c => "rfc:" + c;
  const rfcLoad = c => { try { return JSON.parse(localStorage.getItem(rfcKey(c))) || null; } catch { return null; } };
  const rfcSave = () => { try { localStorage.setItem(rfcKey(rfcCtx.code), JSON.stringify({ dest: rfcCtx.dest, on: rfcCtx.on, done: rfcCtx.done, nv: rfcCtx.nv, lx: rfcCtx.lx })); } catch { /* storage unavailable */ } };
  const chartRow = c => { const v = RFC.chart[c]; return v && /^[X.]+$/.test(v) && v.length === RFC_COLS.length ? v : null; };

  /* Result of one row for the destination: "x" (license required), "none", "manual" (not on the chart), "" (no destination) */
  function rowResult(row, dest) {
    if (!row.col) return "manual";
    const cr = dest && chartRow(dest);
    if (!cr) return "";
    return cr[RFC_COLS.indexOf(row.col)] === "X" ? "x" : "none";
  }

  function rfcScreen(ctx) {
    const out = [], { code, eccn, dest, rows } = ctx;
    const add = (level, text, cites = []) => out.push({ level, text, cites });
    if (/subject to the ITAR/i.test(eccn.t || "")) add("block", "This entry is a cross-reference to the ITAR: the item is controlled by the State Department, not by the Country Chart.", ["738.3(a)"]);
    const all = codeMatch(code, RFC_ALL_DEST);
    if (all && all.full) add("block", `${all.full}: a license is required for all destinations, whatever the Country Chart shows.`, ["738.3(a)(1)"]);
    else if (all) add("warn", `${all.parts.join(", ")}: a license is required for all destinations for ${all.parts.length > 1 ? "these paragraphs" : "this paragraph"}.`, ["738.3(a)(1)"]);
    if (RFC_ALL_DEST_FOR.includes(eccn.c)) add("warn", `${eccn.c} items “for 5A001.f.1” need a license for all destinations.`, ["738.3(a)(1)"]);
    if (!dest) { add("info", "Choose the destination to read the Country Chart."); return out; }
    const cr = chartRow(dest);
    if (!cr) add("block", `${dest}: ${RFC.chart[dest]}`, ["738.3(b)"]);
    for (const n of RFC.cnotes[dest] || []) add("warn", `Country Chart footnote ${n} (${dest}): ${RFC.notes[n]}`);
    const on = rows.filter((r, i) => ctx.on[i]);
    if (!on.length) add("info", "No control row is ticked as applying to this item. Tick the rows whose scope covers your paragraph.", ["738.4(a)(2)(i)"]);
    if (cr) rows.forEach((r, i) => {
      if (!ctx.on[i]) return;
      const res = rowResult(r, dest);
      if (res === "x") {
        add("block", `${r.col}: “X” for ${dest}. A license is required for ${r.r} reasons unless a License Exception applies.`, ["738.4(a)(2)(ii)(A)"]);
        // a row ticked by default that covers this item only under a condition (see rowScope)
        if (ctx.def[i] && r.sc.conditional) add("warn", `${r.r} applies to this item only under this condition in its scope: “${r.sc.cond}”. Untick the row if your item does not meet it.`, ["738.4(a)(2)(i)"]);
      }
      else if (res === "none") add("ok", `${r.col}: no “X” for ${dest}. No license is required for ${r.r} reasons.`, ["738.4(a)(2)(ii)(B)"]);
      else add("warn", `${r.r} is not decided by a Country Chart column here: ${r.chart || r.scope}`, ["738.4(a)(1)", "738.3(a)"]);
    });
    return out;
  }

  function rfcItems(ctx) {
    const needs = ctx.dest && chartRow(ctx.dest) && ctx.rows.some((r, i) => ctx.on[i] && rowResult(r, ctx.dest) === "x");
    return [
      ["1. Classification and License Requirements", [
        ["class", `The item is classified at paragraph level (${ctx.code}): the heading and the “Items” paragraph of ${ctx.eccn.c} have been read.`, ["738.2(d)(2)(i)", "738.4(a)(1)"]],
        ["lr", "The whole License Requirements section has been read, including notes. Where it refers to another part of the EAR instead of the Country Chart, that provision has been followed.", ["738.4(a)(1)", "738.3(a)"]],
        ["ident", "Each Reason for Control that applies to this paragraph, and its Country Chart column identifier (e.g. NS Column 2), has been identified. Rows covering only other paragraphs have been left out.", ["738.4(a)(2)(i)", "738.4(b)(3)", "738.2(d)(2)(ii)(A)", "738.2(d)(2)(ii)(B)"]],
      ]],
      ["2. Country Chart", [
        ["dest", "The destination has been found on the Country Chart. A territory, possession or dependency uses the country it belongs to (e.g. Cayman Islands → United Kingdom; Liechtenstein → Switzerland).", ["738.3(b)"]],
        ["cells", "For each column identified, the cell for the destination has been checked. An “X” means a license is required for that reason.", ["738.4(a)(2)(ii)", "738.3(c)", "738.3(d)"]],
        ["fn", "The destination's Country Chart footnotes have been read (shown in the result above).", ["Supp. No. 1 to Part 738"], !!(ctx.dest && RFC.cnotes[ctx.dest])],
        ["each", "Every applicable Reason for Control has been worked through, not just the first that needs a license, to find the best License Exception and the scope of any license review.", ["738.4(a)(2)(ii)(B)"]],
      ]],
      ["3. Outcome", [
        ["lex", "Each “X” is overcome by a License Exception (the ECCN's list-based exceptions such as LVS, GBS or STA, or others in Part 740), or a license application will be submitted.", ["738.4(a)(2)(ii)(A)"], needs || !ctx.dest],
        ["gp", "Where no “X” applies: General Prohibitions Four to Ten do not apply (end-use and end-user controls, embargoes, the Entity List and others), and no other part of the EAR imposes a requirement, so the item can go NLR.", ["738.4(a)(2)(ii)(B)"]],
        ["clear", "Export clearance (Part 758) and recordkeeping (Part 762) requirements are met.", ["738.4(a)(2)(ii)(B)"]],
      ]],
    ].map(([h, rows]) => [h, rows.filter(r => r[3] === undefined || r[3])]).filter(([, rows]) => rows.length);
  }

  function openRfc(id) {
    const n = byId.ccl.get(id);
    if (!n || !dlg || !RFC) return;
    const eccn = n.y === "eccn" ? n : ancestors("ccl", n).find(a => a.y === "eccn");
    if (!eccn) return;
    const rows = licRows(eccn), saved = rfcLoad(n.c) || {};
    const def = rows.map(r => rowApplies(r, n.c, eccn.c));      // default ticks, never saved
    const on = saved.on && saved.on.length === rows.length ? saved.on : [...def];
    rfcCtx = { code: n.c, node: n, eccn, rows, def, on, dest: saved.dest || "", done: saved.done || {}, nv: saved.nv || "", lx: saved.lx || {} };
    const countries = Object.keys(RFC.chart);
    dlg.innerHTML = `<form method="dialog" class="sta-in">
      <header class="sta-top">
        <div><div class="kicker"><span class="pill ccl">EAR · § 738.4</span><span class="pill">Reason for Control</span></div>
          <h2 id="sta-h">Reason for Control checklist <span class="code">${esc(n.c)}</span></h2>
          <div class="muted">${esc(trimWords(fullTitle(n), 160))}</div></div>
        <button class="btn" value="close" aria-label="Close">✕</button>
      </header>
      <div class="sta-body">
        <p class="chk-disc">${DISCLAIMER}</p>
        <p class="sta-intro">Each ECCN lists its Reasons for Control and, for each, a Commerce Country Chart column. A license is
          required when the Country Chart has an “X” for the destination in the column of any reason that applies to your item,
          unless a License Exception covers it (15 CFR 738.4). Pick the destination, confirm which rows apply to ${esc(n.c)},
          then verify each step. Ticks are saved in this browser.</p>
        <h3>Destination</h3>
        <div class="sta-form"><label>Country of ultimate destination
          <select name="dest"><option value="">Choose a country…</option>${countries.map(c =>
            `<option${c === rfcCtx.dest ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>
          <span class="hint">Not listed? A territory, possession or dependency takes the country it belongs to (§ 738.3(b)).</span>
          ${releaseHint(eccn.c, (P740 || RFC).meta.date)}</label>
          <label>Net value (§ 740.3(c)(2)) of items under this ECCN in this order, US$
            <input name="nv" inputmode="decimal" autocomplete="off" value="${esc(rfcCtx.nv)}">
            <span class="hint">The selling price of the items in this order under this ECCN, less shipping and transport charges. Parts built into a machine count with the machine; spare parts count under their own ECCN (§ 770.2). Used for License Exception LVS.</span></label></div>
        <h3>${esc(eccn.c)} — License Requirements and the Country Chart</h3>
        <div class="card rfc-tbl-wrap"><table class="rfc-tbl"><thead><tr><th>Applies</th><th>Reason</th><th>Controls</th><th>Column</th><th id="rfc-dest-h">Result</th></tr></thead>
          <tbody id="rfc-rows"></tbody></table></div>
        <span class="hint">Pre-ticked: rows for the entire entry${n.y === "item" ? " and rows naming this paragraph or a parent" : ""}. Untick rows that do not cover your item.</span>
        <h3>Result</h3><div id="sta-screen" aria-live="polite"></div>
        <div id="rfc-next"></div>
        <h3>Checklist <span class="muted" id="sta-prog"></span></h3><div id="sta-list"></div>
        <details class="sta-cite rfc-full"><summary>Full License Requirements text of ${esc(eccn.c)}</summary><div class="text">${linkify(licSection(eccn), "ccl")}</div></details>
        <p class="sta-foot muted">${DISCLAIMER} Country Chart: eCFR ${esc(RFC.meta.date)}, Supp. No. 1 to Part 738.</p>
      </div>
      <footer class="sta-bot">
        <button type="button" class="btn" id="sta-reset">Clear ticks</button>
        <button type="button" class="btn" id="sta-print">Print</button>
        <a class="btn" href="https://www.ecfr.gov/on/${esc(RFC.meta.date)}/title-15/part-738/appendix-Supplement%20No.%201%20to%20Part%20738" target="_blank" rel="noopener">Country Chart on eCFR ↗</a>
        <button class="btn primary" value="close">Done</button>
      </footer></form>`;
    rfcRender();
    const f = dlg.querySelector("form");
    f.addEventListener("change", e => {
      const t = e.target;
      if (t.name === "dest") rfcCtx.dest = t.value;
      else if (t.name === "row") rfcCtx.on[+t.value] = t.checked;
      else if (t.name === "chk") { rfcCtx.done[t.value] = t.checked; rfcSave(); $("#sta-prog", dlg).textContent = progressText(); return; }
      else if (t.name === "lxchk") { rfcCtx.lx[t.value] = t.checked; rfcSave(); $("#lx-prog", dlg).textContent = progressText("lxchk"); return; }
      else return;
      rfcSave(); rfcRender();
    });
    // the net value field is outside every re-rendered element, so it keeps focus while typing
    // Enter in the net value field would submit the dialog form (and close it)
    f.addEventListener("keydown", e => { if (e.target.name === "nv" && e.key === "Enter") e.preventDefault(); });
    f.addEventListener("input", e => { if (e.target.name === "nv") { rfcCtx.nv = e.target.value; rfcSave(); rfcRender(); } });
    f.addEventListener("click", e => { if (e.target.id === "lx-reset") { rfcCtx.lx = {}; rfcSave(); lxRender(); } });
    f.querySelector("#sta-reset").onclick = () => { rfcCtx.done = {}; rfcSave(); rfcRender(); };
    f.querySelector("#sta-print").onclick = printDlg;
    showDlg();
  }

  function rfcRender() {
    const { rows, on, dest, eccn } = rfcCtx;
    const label = { x: "X — license required", none: "No X — NLR for this reason", manual: "Not on the chart: read the text", "": "—" };
    $("#rfc-dest-h", dlg).textContent = dest ? `Result for ${dest}` : "Result";
    $("#rfc-rows", dlg).innerHTML = rows.map((r, i) => {
      const res = on[i] ? rowResult(r, chartRow(dest) ? dest : "") : "";
      return `<tr class="${on[i] ? "" : "off"}"><td><input type="checkbox" name="row" value="${i}" aria-label="${esc(r.r)} applies"${on[i] ? " checked" : ""}></td>
        <td><span class="pill rfc" title="${esc(RFC.reasons[r.r] || "")}">${esc(r.r)}</span></td>
        <td>${esc(r.scope)}</td><td class="code">${esc(r.col || "—")}</td>
        <td class="res ${res}">${on[i] ? esc(label[res]) : "Does not apply"}</td></tr>`;
    }).join("");
    const findings = rfcScreen(rfcCtx);
    const cr = dest && chartRow(dest);
    const xs = rows.filter((r, i) => on[i] && rowResult(r, dest) === "x").map(r => r.col);
    const manual = findings.some(f => f.level === "warn");
    const verdict = !dest ? ["info", "Choose the destination."]
      : !cr ? ["block", `${dest} is not decided by the Country Chart: ${RFC.chart[dest]}`]
      : findings.some(f => f.level === "block") && !xs.length ? ["block", "A license is required for this item to all destinations (see below)."]
      : xs.length ? ["block", `License required: ${[...new Set(xs)].join(", ")} for ${dest}, unless a License Exception covers each one.`]
      : manual ? ["warn", `No Country Chart “X” for ${dest}, but resolve the points marked ! before deciding NLR.`]
      : ["ok", `No license required by the Country Chart for ${dest} (NLR), provided General Prohibitions 4–10 and other EAR requirements do not apply.`];
    $("#sta-screen", dlg).innerHTML = findingsHtml(verdict, findings);
    $("#rfc-next", dlg).innerHTML = (xs.length && STA
      ? `<p class="rfc-next">A license is required. Check whether a License Exception applies: <button type="button" class="btn sta-btn" data-sta="${esc(rfcCtx.node.i)}">STA checklist</button></p>` : "")
      + (LX_ON && dest && verdict[0] !== "ok" ? `<div id="lx"></div>` : "");
    lxRender();
    $("#sta-list", dlg).innerHTML = checklistHtml(rfcItems(rfcCtx), rfcCtx.done);
    $("#sta-prog", dlg).textContent = progressText();
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-rfc]");
    if (b) openRfc(b.dataset.rfc);
  });

  /* ------------------------------------------------------------------ routing */
  function route() {
    const h = location.hash.slice(1) || "/";
    const [path, qs] = h.split("?");
    const params = new URLSearchParams(qs || "");
    const parts = path.split("/").filter(Boolean);
    if (parts[0] === "search") {
      const q = params.get("q") || "";
      if (qInput.value !== q && document.activeElement !== qInput) qInput.value = q;
      viewSearch(q, params.get("s"), document.activeElement === qInput);
      return;
    }
    if (document.activeElement !== qInput) qInput.value = "";
    if (SRC[parts[0]] && DATA[parts[0]] && parts[1]) {
      viewNode(parts[0], decodeURIComponent(parts[1]), params.get("hl"));
      main.scrollTop = 0;
      if (!params.get("hl")) main.focus({ preventScroll: true });
      return;
    }
    if (SRC[parts[0]] && DATA[parts[0]]) renderTree(parts[0]);
    viewHome();
    main.scrollTop = 0;
  }
  window.addEventListener("hashchange", route);

  /* ------------------------------------------------------------------ search input */
  let tmr = 0;
  function setScope(s, rerun = true) {
    scope = s;
    document.querySelectorAll(".scope button").forEach(b => {
      b.classList.toggle("on", b.dataset.scope === s);
      b.setAttribute("aria-pressed", b.dataset.scope === s);
    });
    if (rerun && qInput.value.trim()) go(true);
  }
  function go(replace) {
    const q = qInput.value.trim();
    if (!q) { if (location.hash.startsWith("#/search")) location.hash = "#/"; return; }
    const target = `#/search?q=${enc(q)}${scope !== "all" ? "&s=" + scope : ""}`;
    if (location.hash === target) return;
    if (replace && location.hash.startsWith("#/search")) { history.replaceState(null, "", target); route(); }
    else location.hash = target;
  }
  qInput.addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(() => go(true), 90); });
  qInput.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); moveSel(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); moveSel(-1); }
    else if (e.key === "Enter") {
      e.preventDefault(); clearTimeout(tmr);
      const lis = document.querySelectorAll("#results li a");
      if (sel >= 0 && lis[sel]) { location.hash = lis[sel].getAttribute("href"); qInput.blur(); return; }
      if (window.__direct && location.hash.startsWith("#/search")) { location.hash = href(window.__direct[0], window.__direct[1]); qInput.blur(); return; }
      go(false);
    } else if (e.key === "Escape") { qInput.value = ""; qInput.blur(); }
  });
  document.querySelectorAll(".scope button").forEach(b => b.onclick = () => setScope(b.dataset.scope));
  document.addEventListener("keydown", e => {
    if (e.key === "/" && document.activeElement !== qInput && !/input|textarea/i.test(document.activeElement.tagName)) {
      e.preventDefault(); qInput.focus(); qInput.select();
    }
  });
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-copy]");
    if (!b) return;
    const t = b.dataset.copy;
    // The page is served over HTTPS (or file://), so the async Clipboard API is the only path.
    // A denied or missing clipboard shows "Copy failed" on the button instead of a prompt().
    const report = ok => {
      const msg = ok ? "Copied" : "Copy failed";
      if (!b.dataset.label) b.dataset.label = b.textContent;
      b.textContent = msg;
      announce.textContent = ok ? `Copied ${t}` : msg;
      clearTimeout(b._t);
      b._t = setTimeout(() => { b.textContent = b.dataset.label; announce.textContent = ""; }, 1500);
    };
    Promise.resolve().then(() => navigator.clipboard.writeText(t)).then(() => report(true), () => report(false));
  });
  const announce = $("#announce");

  renderTree("ccl");
  route();
})();
