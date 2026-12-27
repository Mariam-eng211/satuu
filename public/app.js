/* Satuu page: form, listing steps (read product, write, check, fix), results. Prompts are in lib/prompts.js. */
{
const R = window.Rules, $ = id => document.getElementById(id), KEY = "satuu-mvp-1", MAX_LANGS = 5, FIX_ROUNDS = 2;
const LANGS = ["English", "Spanish", "Russian", "Kyrgyz", "French", "German", "Portuguese", "Turkish", "Arabic", "Chinese", "Japanese"];
const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; };
const clone = v => JSON.parse(JSON.stringify(v));
const pack = l => ({ marketplace: l.marketplace, language: l.language, title: l.title, bullets: l.bullets, description: l.description, tags: l.tags });
let S, photo = null, photoData = null, studioBlob = null, photoTurn = 0, sample, downloads = Backend, problem = null, ctl = null;

// ---------- state ----------
const fresh = () => ({ form: { notes: "", original: "", prices: "", brand: "", markets: ["etsy", "amazon"], langs: ["English", "Spanish"], extra: [] },
  facts: null, answers: {}, results: [], used: null, example: false, sel: 0, own: false });
function exampleState() {
  const x = clone(window.EXAMPLE);
  return { ...fresh(), form: { ...x.form, extra: [] }, facts: x.facts, results: x.results.map(l => ({ ...l, base: pack(l) })),
    used: { original: x.form.original, prices: x.form.prices, brand: "", market: "etsy" }, example: true };
}
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {}
  }, 250);
}
function savePhoto() { try { photoData ? localStorage.setItem(KEY + "-photo", photoData) : localStorage.removeItem(KEY + "-photo"); } catch {} }
function restore() {
  let s; try { s = JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (!s || !s.form || !Array.isArray(s.results)) return exampleState();
  const f = fresh(); return { ...f, ...s, form: { ...f.form, ...s.form } };
}

// ---------- form ----------
function drawForm() {
  for (const k of ["notes", "original", "prices", "brand"]) $(k).value = S.form[k];
  const chip = (group, value, label, on) => { const i = el("input", { type: "checkbox", value, checked: on, id: group + "-" + value.replace(/\W/g, "") }); i.dataset.g = group; return el("label", {}, i, el("span", { textContent: label })); };
  $("markets").replaceChildren(...Object.entries(R.MARKETS).map(([k, m]) => chip("markets", k, m.name, S.form.markets.includes(k))));
  $("langs").replaceChildren(...[...LANGS, ...S.form.extra].map(l => chip("langs", l, l, S.form.langs.includes(l))));
  formState();
}
function formState() {
  const n = S.form.markets.length * S.form.langs.length, full = S.form.langs.length >= MAX_LANGS;
  document.querySelectorAll('[data-g="langs"]').forEach(i => i.disabled = full && !i.checked);
  $("newlang").disabled = $("addlang").disabled = full;
  const p = R.parsePrices(S.form.prices);
  $("readas").textContent = p.length ? `Read as ${p.join(", ")}${p.length < 3 ? ". Add at least 3." : ""}` : "";
  const why = !photo ? "Choose a photo first." : !S.form.markets.length ? "Pick at least one marketplace." : !S.form.langs.length ? "Pick at least one language."
    : sample === undefined ? "Connecting to Claude…" : sample === null ? ($("codebox").hidden ? explain(problem) : "Enter your access code first.") : "";
  $("go").disabled = !!why || !!ctl;
  $("gohint").textContent = why || `Writes ${n} listing${n > 1 ? "s" : ""} with Claude. Usually takes one to three minutes.`;
  if ($("redo")) $("redo").disabled = !!why || !!ctl;
}
$("form").addEventListener("input", e => {
  const t = e.target;
  if (t.dataset.g) { const a = S.form[t.dataset.g].filter(v => v !== t.value); if (t.checked) a.push(t.value); S.form[t.dataset.g] = a; }
  else if (t.id in S.form) S.form[t.id] = t.value; else return;
  formState(); save();
});
function addLang() {
  const v = $("newlang").value.trim().replace(/\s+/g, " "); if (!v || S.form.langs.length >= MAX_LANGS) return;
  const known = [...LANGS, ...S.form.extra].find(l => l.toLowerCase() === v.toLowerCase());
  if (!known) S.form.extra.push(v);
  if (!S.form.langs.includes(known || v)) S.form.langs.push(known || v);
  $("newlang").value = ""; drawForm(); save(); $("newlang").focus();
}
$("addlang").onclick = addLang;
$("newlang").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); addLang(); } };
$("reset").onclick = () => {
  if (S.own && !$("reset").dataset.sure) { $("reset").dataset.sure = 1; $("reset").textContent = "Press again to clear this product"; setTimeout(resetLabel, 4000); return; }
  ctl?.abort(); const keep = S.example ? {} : { markets: S.form.markets, langs: S.form.langs, extra: S.form.extra, brand: S.form.brand };
  S = fresh(); Object.assign(S.form, keep); photoTurn++; photo = photoData = studioBlob = null; savePhoto(); save(); resetLabel(); showError(""); drawForm(); drawPhoto(); draw(); $("photo").focus();
};
function resetLabel() { delete $("reset").dataset.sure; $("reset").textContent = S.own ? "Clear and start a new product" : "Start with my own product"; }

// ---------- photo ----------
let problems = [], studioUrl = "";
function drawPhoto() {
  $("photosec").hidden = !photo; $("thumb").hidden = !photo; $("drop").style.gridTemplateColumns = photo ? "" : "minmax(0,1fr)";
  if (photo) $("thumb").src = $("before").src = photoData;
  $("beforecap").textContent = photo ? `Your photo, ${photo.width} × ${photo.height}` : "";
  $("photoname").textContent = photo ? "Choose another photo to replace it." : "Drop a photo here or choose one.";
  drawTips(); formState();
}
function drawTips() { $("tips").replaceChildren(...[...problems, ...((S.facts && S.facts.photo_tips) || [])].map(t => el("li", { textContent: t }))); }
async function usePhoto(src, own) {
  const turn = ++photoTurn; let p;
  try { p = await Studio.load(src, 2400); } catch { if (turn === photoTurn) showError("This photo could not be opened. Try a JPEG, PNG or WebP file."); return false; }
  if (turn !== photoTurn) return false;
  photo = p; problems = Studio.quality(p); studioBlob = null;
  const k = Math.min(1, 1600 / Math.max(p.canvas.width, p.canvas.height)), c = el("canvas", { width: Math.round(p.canvas.width * k), height: Math.round(p.canvas.height * k) });
  c.getContext("2d").drawImage(p.canvas, 0, 0, c.width, c.height); photoData = c.toDataURL("image/jpeg", .86);
  if (own) savePhoto();
  drawPhoto(); cleanPhoto(); return true;
}
async function cleanPhoto() {
  const turn = photoTurn, msg = t => { if (turn === photoTurn) $("studiomsg").textContent = t; };
  $("after").hidden = $("savephoto").hidden = $("retry").hidden = true; msg("Loading the photo clean-up…");
  try {
    const r = await Studio.shot(photo, n => msg(n < 100 ? `Loading the photo clean-up, ${n}%` : "Removing the background…"));
    if (turn !== photoTurn) return;
    studioBlob = r.blob; URL.revokeObjectURL(studioUrl); $("after").src = studioUrl = URL.createObjectURL(r.blob); $("after").hidden = false;
    msg(""); $("savephoto").hidden = !downloads;
  } catch (e) {
    if (turn !== photoTurn) return; console.warn("studio", e);
    msg(e.empty ? "No clear product found. Try a photo with a plainer background." : "The clean-up could not load here. Your listings are not affected."); $("retry").hidden = !!e.empty;
  }
}
$("retry").onclick = cleanPhoto;
async function pick(file) {
  if (!file) return; showError("");
  const url = URL.createObjectURL(file), wasExample = S.example;
  if (await usePhoto(url, true)) {
    if (wasExample) { // keep what the seller already typed over the example
      const f = S.form, x = window.EXAMPLE.form; S = fresh();
      for (const k of ["notes", "original", "prices", "brand"]) if (f[k] !== x[k]) S.form[k] = f[k];
      Object.assign(S.form, { markets: f.markets, langs: f.langs, extra: f.extra }); drawForm(); } else { S.facts = null; S.results = []; S.answers = {}; S.used = null; S.sel = 0; }
    S.own = true; resetLabel(); drawTips(); draw(); save();
  }
  URL.revokeObjectURL(url); $("photo").value = "";
}
$("photo").onchange = e => pick(e.target.files[0]);
for (const t of ["dragover", "dragleave", "drop"]) $("drop").addEventListener(t, e => { e.preventDefault(); $("drop").classList.toggle("over", t === "dragover"); if (t === "drop") pick(e.dataTransfer.files[0]); });
addEventListener("dragover", e => e.preventDefault()); addEventListener("drop", e => e.preventDefault());

// ---------- Claude ----------
const COPY = {
  bad_code: "This access code is not right. Ask the person who sent you the link for a new one.",
  setup: "This site is not set up yet. Its owner needs to add ANTHROPIC_API_KEY and ACCESS_CODE in the site settings, then redeploy.",
  bad_key: "Claude did not accept this site’s API key. Its owner needs to replace ANTHROPIC_API_KEY, then redeploy.",
  bad_model: "This site’s API key cannot use the chosen Claude model.", no_credit: "This site’s Claude credit has run out. Its owner needs to add more.",
  site_limit: "This test site has reached its limit for now. Try again later.", rate_limited: "Claude is busy right now. Wait a minute, then try again.",
  bad_request: "Something in the form is too long. Shorten your notes or current listing.", refused: "Claude declined this request. Try another photo or change the notes.",
  image_rejected: "Claude could not read this photo. Try another one.",
  invalid_json: "Claude’s answer came back incomplete. Please try again.", empty_completion: "Claude gave no answer. Please try again."
};
const explain = e => COPY[e && e.code] || "Something interrupted Claude. Please try again.";
function showError(t) { $("error").textContent = t; $("error").hidden = !t; }

let steps = [];
function step(id, text, state) { const s = steps.find(x => x.id === id); s ? Object.assign(s, { text, state }) : steps.push({ id, text, state });
  $("steps").replaceChildren(...steps.map(s => el("li", { textContent: s.text, className: s.state === "run" ? "spin" : s.state === "bad" ? "bad" : "ok" }))); }

function cleanFacts(f, langs) {
  if (!f || typeof f !== "object") throw { code: "invalid_json" };
  const kw = f.keywords && typeof f.keywords === "object" ? f.keywords : {};
  return { product_name: R.str(f.product_name) || "Your product", category: R.str(f.category),
    attributes: (Array.isArray(f.attributes) ? f.attributes : []).filter(a => a && R.str(a.value).trim()).map(a => ({ name: R.str(a.name), value: R.str(a.value), source: ["photo", "seller_notes"].includes(a.source) ? a.source : "guess" })),
    key_features: R.list(f.key_features), keywords: Object.fromEntries(langs.map(l => [l, R.list(kw[l])])),
    needs_confirmation: R.list(f.needs_confirmation).slice(0, 6), photo_tips: R.list(f.photo_tips).slice(0, 3) };
}
function cleanListings(data, lang, wanted) {
  const a = Array.isArray(data) ? data : data && data.listings, out = {};
  for (const l of Array.isArray(a) ? a : []) if (l && wanted.includes(l.marketplace) && !out[l.marketplace])
    out[l.marketplace] = { marketplace: l.marketplace, language: lang, title: R.str(l.title).trim(), bullets: R.list(l.bullets), description: R.str(l.description).trim(), tags: R.list(l.tags) };
  return out;
}
const kwFor = l => (S.facts && S.facts.keywords && S.facts.keywords[l.language]) || [];
const evalNow = l => R.evaluate(l, kwFor(l), S.used ? S.used.brand : "");
function factsForWriting() {
  const { product_name, category, attributes, key_features, keywords } = S.facts;
  return { product_name, category, attributes, key_features, keywords,
    seller_confirmed: Object.entries(S.answers).filter(([, a]) => a.trim()).map(([question, answer]) => ({ question, answer })) };
}

async function writeLanguage(lang, markets, signal, run) {
  const facts = factsForWriting(), brand = S.used.brand; facts.keywords = kwFor({ language: lang });
  const old = S.used.original.trim().slice(0, 4000);
  step(lang, `Writing in ${lang}`, "run");
  const got = cleanListings(await sample("write", { lang, markets, facts, brand, original: old }, signal), lang, markets);
  const missing = markets.filter(k => !got[k]);
  if (missing.length === markets.length) throw { code: "invalid_json" };
  const check = l => R.evaluate(l, kwFor(l), brand);
  try {
    for (let round = 1; round <= FIX_ROUNDS; round++) {
      const broken = Object.values(got).filter(l => check(l).errors);
      if (!broken.length) break;
      step(lang, `Fixing ${broken.length} listing${broken.length > 1 ? "s" : ""} in ${lang} that broke a rule`, "run");
      const fixed = cleanListings(await sample("fix", { lang, facts, brand, listings: broken }, signal), lang, broken.map(l => l.marketplace));
      for (const l of broken) { const f = fixed[l.marketplace]; if (f && check(f).score >= check(l).score && check(f).errors <= check(l).errors) { if (!check(f).errors) run.fixed++; got[l.marketplace] = f; } }
    }
  } catch (e) { if (signal.aborted) throw e; } // keep the drafts; their problems are shown on the card
  step(lang, `${lang} is ready${missing.length ? `, but ${missing.map(k => R.MARKETS[k].name).join(" and ")} is missing. Try again for it.` : ""}`, missing.length ? "bad" : "done");
  return markets.filter(k => got[k]).map(k => ({ ...got[k], base: pack(got[k]) }));
}

async function run(again) {
  if (ctl || !sample || !photo) return;
  const mine = ctl = new AbortController(), signal = mine.signal, langs = [...S.form.langs], markets = Object.keys(R.MARKETS).filter(k => S.form.markets.includes(k));
  const keep = { facts: S.facts, results: S.results, used: S.used, answers: S.answers, example: S.example, sel: S.sel }, info = { fixed: 0 };
  steps = []; showError(""); $("work").hidden = false; formState();
  $("work").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth", block: "start" });
  try {
    const needRead = !again || langs.some(l => !(S.facts.keywords[l] || []).length);
    let facts = S.facts;
    if (needRead) {
      step("read", "Reading the photo", "run");
      facts = cleanFacts(await sample("read", { langs, notes: S.form.notes, image: photoData.split(",")[1] }, signal), langs);
      if (again) facts = { ...S.facts, keywords: { ...S.facts.keywords, ...facts.keywords } };
      step("read", `Found: ${facts.product_name}`, "done");
    }
    if (signal.aborted) throw { code: "cancelled" };
    S.facts = facts; if (!again) S.answers = {};
    S.used = { original: S.form.original, prices: S.form.prices, brand: S.form.brand.trim(), market: markets[0] };
    S.example = false; S.own = true; S.results = []; S.sel = 0; draw(); drawTips(); resetLabel();
    const parts = {}, errors = [];
    await Promise.all(langs.map(async l => {
      try { parts[l] = await writeLanguage(l, markets, signal, info); if (signal.aborted) return; S.results = langs.flatMap(x => parts[x] || []); draw(); }
      catch (e) { if (!signal.aborted) { errors.push(e); step(l, `${l} did not finish`, "bad"); } }
    }));
    if (signal.aborted) throw { code: "cancelled" };
    if (!S.results.length) throw errors[0];
    S.fixed = info.fixed;
    if (errors.length) showError(explain(errors[0]) + " The other listings are ready below.");
    $("work").hidden = !steps.some(s => s.state === "bad");
    draw(); save();
  } catch (e) {
    $("work").hidden = true;
    if (ctl === mine) {
      if (!S.results.length) { Object.assign(S, keep); draw(); drawTips(); resetLabel(); }
      if (!(e && e.code === "cancelled") && !signal.aborted) { console.warn("run", e); showError(explain(e)); }
      save();
    }
  } finally { if (ctl === mine) { ctl = null; $("stop").hidden = true; formState(); } }
}
$("form").onsubmit = e => { e.preventDefault(); $("stop").hidden = false; run(false); };
$("stop").onclick = () => ctl?.abort();

// ---------- results ----------
function draw() {
  $("exnote").hidden = !S.example;
  drawScores(); drawFacts(); drawTabs(); drawCard(); drawPrices();
}
function drawScores() {
  const old = S.used && S.used.original.trim() ? R.evaluate(R.originalListing(S.used.original, S.used.market), S.facts ? Object.values(S.facts.keywords).flatMap(k => k.slice(0, 5)).slice(0, 5) : [], S.used.brand) : null;
  $("scoresec").hidden = !S.results.length; if (!S.results.length) return;
  const avg = Math.round(S.results.reduce((a, l) => a + evalNow(l).score, 0) / S.results.length);
  const bar = (label, v, cls) => { const b = el("b", { textContent: v }); b.style.width = v + "%"; return el("div", { className: "bar " + cls }, el("span", { textContent: label }), el("i", {}, b)); };
  $("bars").replaceChildren(...(old ? [bar("Current listing", old.score, "old")] : []), bar(S.results.length > 1 ? "Satuu average" : "Satuu", avg, ""),
    el("p", { className: "hint", textContent: "Out of 100. Code scores the title, details, tags, keywords and risky claims. It measures fit with the rules, not sales." + (S.fixed ? ` ${S.fixed} rule problem${S.fixed > 1 ? "s were" : " was"} fixed automatically.` : "") }));
  $("bars").style.cssText = "display:grid;gap:8px";
  $("oldwrap").hidden = !old || !old.problems.length;
  $("oldproblems").replaceChildren(...(old ? old.problems : []).map(p => el("li", { textContent: p.message })));
}
function drawFacts() {
  const f = S.facts; $("factsec").hidden = !f; if (!f) return;
  $("pname").textContent = f.product_name;
  const from = { photo: "seen in the photo", seller_notes: "from the seller’s notes", guess: "a guess, left out of the listings" };
  $("facts").replaceChildren(...f.attributes.map(a => el("div", {}, el("small", { textContent: a.name }), el("strong", { textContent: a.value }), el("small", { textContent: from[a.source] }))));
  $("asks").hidden = !f.needs_confirmation.length;
  $("asks").replaceChildren(el("div", {}, el("h3", { textContent: "Buyers will ask about these" }), el("p", { textContent: "The photo doesn’t show them, so they are not in the listings. Answer what you know and Satuu will add it." })),
    ...f.needs_confirmation.map((q, i) => { const inp = el("input", { type: "text", id: "ask" + i, maxLength: 300, value: S.answers[q] || "" }); inp.oninput = () => { S.answers[q] = inp.value; save(); }; return el("label", {}, q, inp); }),
    (() => { const b = el("button", { type: "button", id: "redo", textContent: "Rewrite listings with my answers" }); b.onclick = () => {
      if (!Object.values(S.answers).some(a => a.trim())) { showNote(b, "Answer at least one question first."); $("ask0").focus(); return; } $("stop").hidden = false; run(true); }; return el("div", { className: "row" }, b); })());
  formState();
}
function showNote(after, text) { let n = after.parentNode.querySelector(".said"); if (!n) { n = el("span", { className: "hint said" }); n.setAttribute("role", "status"); after.parentNode.append(n); } n.textContent = text; }
const tabName = l => `${R.MARKETS[l.marketplace].name}, ${l.language}`;
function drawTabs() {
  $("listsec").hidden = !S.results.length; S.sel = Math.min(S.sel, Math.max(0, S.results.length - 1));
  $("tabs").replaceChildren(...S.results.map((l, i) => { const b = el("button", { type: "button", id: "tab" + i }, tabName(l), el("b", { textContent: evalNow(l).score }));
    b.setAttribute("role", "tab"); b.setAttribute("aria-selected", i === S.sel); b.setAttribute("aria-controls", "card"); b.tabIndex = i === S.sel ? 0 : -1;
    b.onclick = () => { S.sel = i; drawTabs(); drawCard(); save(); };
    b.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { S.sel = (i + d + S.results.length) % S.results.length; drawTabs(); drawCard(); $("tab" + S.sel).focus(); } };
    return b; }));
}
const grow = t => { if (!CSS.supports("field-sizing", "content")) { t.style.height = "auto"; t.style.height = t.scrollHeight + 2 + "px"; } };
async function copy(text, btn) {
  const was = btn.dataset.t ||= btn.textContent; let ok = true;
  try { await navigator.clipboard.writeText(text); }
  catch { const t = el("textarea", { value: text }); t.style.cssText = "position:fixed;opacity:0"; document.body.append(t); t.select(); try { ok = document.execCommand("copy"); } catch { ok = false; } t.remove(); btn.focus(); }
  btn.textContent = ok ? "Copied" : "Select and copy by hand"; setTimeout(() => btn.textContent = was, 1800);
}
const asText = l => [l.title, l.bullets.map(b => "• " + b).join("\n"), l.description, l.tags.join(l.marketplace === "instagram" ? " " : l.marketplace === "ebay" ? "\n" : ", ")].filter(Boolean).join("\n\n");
function drawCard() {
  const l = S.results[S.sel], card = $("card"); if (!l) return card.replaceChildren();
  const m = R.MARKETS[l.marketplace], status = el("div", { id: "status" });
  card.setAttribute("aria-labelledby", "tab" + S.sel);
  const field = (key, label, count, get, set, joined, rows) => {
    const t = el("textarea", { id: "f-" + key, rows, value: get(), dir: "auto" }), c = el("span", { className: "hint" }), b = el("button", { type: "button", textContent: "Copy" });
    const upd = () => c.textContent = count(); upd();
    const lab = el("label", { htmlFor: t.id }, label + " ", c); b.setAttribute("aria-label", "Copy " + label.toLowerCase());
    t.oninput = () => { set(t.value); grow(t); upd(); refresh(); };
    b.onclick = () => copy(joined ? joined() : t.value, b); requestAnimationFrame(() => grow(t));
    return el("div", {}, el("div", { className: "fh" }, lab, b), t);
  };
  const lines = v => v.split("\n").map(s => s.trim()).filter(Boolean);
  function refresh() {
    const r = evalNow(l), edited = JSON.stringify(pack(l)) !== JSON.stringify(l.base);
    status.replaceChildren(r.problems.length ? el("div", {}, el("strong", { textContent: r.errors ? "Fix before you publish" : "Worth a look" }), el("ul", {}, ...r.problems.map(p => el("li", { textContent: p.message, className: p.severity === "error" ? "bad" : "" }))))
      : el("p", { className: "ok", textContent: `Passes all ${m.name} checks in Satuu.` }));
    undo.hidden = !edited; const tb = $("tab" + S.sel); if (tb) tb.querySelector("b").textContent = r.score; drawScores(); save();
  }
  const undo = el("button", { type: "button", textContent: "Undo my edits" }), all = el("button", { type: "button", textContent: "Copy whole listing" });
  undo.onclick = () => { Object.assign(l, clone(l.base)); drawCard(); drawTabs(); }; all.onclick = () => copy(asText(l), all);
  card.replaceChildren(status,
    field("title", "Title", () => `${R.len(l.title.trim())} of ${m.titleMax} characters`, () => l.title, v => l.title = v.replace(/\n/g, " "), null, 1),
    ...(m.bullets ? [field("bullets", "Bullet points", () => `${l.bullets.length} of ${m.bullets}, one per line`, () => l.bullets.join("\n"), v => l.bullets = lines(v), null, 5)] : []),
    field("description", "Description", () => `${R.words(l.description).length} words`, () => l.description, v => l.description = v, null, 6),
    field("tags", m.tagLabel, () => `${l.tags.length} of ${m.tags}, one per line${m.tagMax ? `, up to ${m.tagMax} characters each` : ""}`, () => l.tags.join("\n"), v => l.tags = lines(v),
      () => l.tags.join(l.marketplace === "instagram" ? " " : l.marketplace === "ebay" ? "\n" : ", "), 4),
    el("div", { className: "row" }, all, undo));
  refresh();
}
function drawPrices() {
  const p = S.used && R.prices(R.parsePrices(S.used.prices)); $("pricesec").hidden = !p; if (!p) return;
  const f = v => v.toFixed(2), pos = v => (p.max === p.min ? 50 : (v - p.min) / (p.max - p.min) * 100) + "%", put = (e, v) => { e.style.left = pos(v); return e; };
  $("ptitle").textContent = `Start at about ${f(p.launch)}`;
  const rng = put(el("div", { className: "rng" }), p.low); rng.style.width = p.max === p.min ? "0" : (p.high - p.low) / (p.max - p.min) * 100 + "%";
  const lv = Math.max(p.min, Math.min(p.max, p.launch));
  $("track").replaceChildren(rng, ...p.all.map(v => put(el("div", { className: "dot" }), v)), put(el("div", { className: "tag", textContent: f(p.launch) }), lv),
    put(el("div", { className: "end", textContent: f(p.min) }), p.min), ...(p.max > p.min ? [put(el("div", { className: "end", textContent: f(p.max) }), p.max)] : []));
  $("ptext").textContent = `That is 5% below the middle of the ${p.all.length} prices you entered (${f(p.median)}), to win first sales and reviews. Then move toward ${f(p.median)}. Go above ${f(p.high)} only with better photos, reviews or materials.`;
}

// ---------- files ----------
async function offer(filename, data) {
  try { await downloads.save({ filename, data }); $("dlmsg").textContent = "Saved."; }
  catch (e) { $("dlmsg").textContent = e.code === "declined" ? "" : e.code === "rate_limited" ? "A download is already open. Try again in a moment." : "Files cannot be saved in this view. Use the Copy buttons instead."; }
}
const cell = v => { v = R.str(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
$("csv").onclick = () => offer("satuu-listings.csv", "\ufeff" + [["marketplace", "language", "score", "title", "bullets", "description", "tags"],
  ...S.results.map(l => [R.MARKETS[l.marketplace].name, l.language, evalNow(l).score, l.title, l.bullets.join(" | "), l.description, l.tags.join(", ")])].map(r => r.map(cell).join(",")).join("\r\n"));
$("json").onclick = () => offer("satuu-listings.json", JSON.stringify(S.results.map(pack), null, 2));
$("savephoto").onclick = () => studioBlob && offer("satuu-photo.jpg", studioBlob);
function fileButtons() { for (const id of ["csv", "json"]) $(id).hidden = !downloads; $("savephoto").hidden = !downloads || !studioBlob; }

// ---------- start ----------
async function start() {
  S = restore(); drawForm(); draw(); resetLabel(); fileButtons();
  let saved = null; try { saved = localStorage.getItem(KEY + "-photo"); } catch {}
  if (S.example || saved) usePhoto(S.example ? "example.jpg" : saved, false); else drawPhoto();
  connect();
}
async function connect() { // sample: undefined while connecting, null when it cannot be used
  sample = undefined; $("codebox").hidden = true; formState();
  problem = await Backend.status(); sample = problem ? null : Backend.ask;
  $("codebox").hidden = !(problem && problem.code === "bad_code"); $("codemsg").textContent = Backend.hasCode() ? COPY.bad_code : "";
  if (problem && problem.code !== "bad_code") showError(explain(problem)); formState();
}
$("usecode").onclick = () => { Backend.keep($("code").value); connect(); };
$("code").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); $("usecode").click(); } };
addEventListener("hashchange", () => { if (Backend.fromLink()) connect(); });
start();
}
