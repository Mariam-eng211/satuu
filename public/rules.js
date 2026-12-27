/* Marketplace rules, checks, score and price maths.
   Ported from satuu/marketplaces.py, satuu/checks.py and satuu/pricing.py. No page access here. */
(function (root) {
  const MARKETS = {
    etsy: { name: "Etsy", titleMax: 140, ideal: [60, 140], bullets: 0, tags: 13, tagMax: 20, words: [80, 300], tagLabel: "Tags",
      tagStyle: "multi-word phrases buyers type, each at most 20 characters",
      notes: "Title: what it is first, then material, style and who it is for. Exactly 13 tags. Warm, personal description. Say how it is made only if the facts say so." },
    amazon: { name: "Amazon", titleMax: 75, ideal: [40, 75], bullets: 5, tags: 7, tagMax: 0, words: [80, 300], tagLabel: "Search terms",
      tagStyle: "backend search terms, no brand names, no repeats from the title",
      notes: "Title: brand if given, product type, key feature, size or color. No ALL CAPS, no symbols like ! $ ?, no promotional words, no word more than twice. Details that do not fit go in the bullets. 5 bullets that start with the benefit." },
    ebay: { name: "eBay", titleMax: 80, ideal: [50, 80], bullets: 0, tags: 6, tagMax: 0, words: [80, 300], tagLabel: "Item specifics",
      tagStyle: "item specifics as 'Name: value'",
      notes: "Title packed with searchable words buyers use; condition and size matter, but only if known. Item specifics as tags." },
    shopify: { name: "Shopify", titleMax: 70, ideal: [30, 70], bullets: 4, tags: 8, tagMax: 0, words: [100, 300], tagLabel: "Tags",
      tagStyle: "keyword phrases",
      notes: "Product title is also the page title for search engines. The first line of the description is a meta description of about 155 characters." },
    instagram: { name: "Instagram", titleMax: 60, ideal: [20, 60], bullets: 0, tags: 5, tagMax: 0, words: [40, 150], tagLabel: "Hashtags",
      tagStyle: "hashtags starting with #",
      notes: "Short catchy title, a friendly caption with a call to action, and relevant hashtags (Instagram allows up to 5)." }
  };
  const RISKY = ["best", "#1", "number one", "guaranteed", "guarantee", "100%", "cure", "cures", "heals", "fda approved",
    "clinically proven", "doctor recommended", "eco-friendly", "non-toxic", "free shipping", "discount", "cheapest",
    "limited time", "buy now", "hot item", "authentic", "genuine", "replica", "inspired by"];
  const BRANDS = ["nike", "adidas", "gucci", "louis vuitton", "chanel", "apple", "iphone", "samsung", "disney", "lego", "rolex",
    "prada", "zara", "ikea", "marvel", "pokemon", "barbie", "starbucks"];

  const str = v => typeof v === "string" ? v : v == null ? "" : String(v);
  const list = v => (Array.isArray(v) ? v : []).map(str).filter(s => s.trim());
  const len = s => [...s].length;
  // Chinese, Japanese and Thai have no spaces between words, so they need a real word splitter.
  const NOSPACE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
  function words(text) {
    const t = str(text).toLowerCase();
    if (NOSPACE.test(t) && typeof Intl !== "undefined" && Intl.Segmenter)
      return [...new Intl.Segmenter(undefined, { granularity: "word" }).segment(t)].filter(s => s.isWordLike).map(s => s.segment);
    return t.match(/[\p{L}\p{N}\p{M}]+(?:['-][\p{L}\p{N}\p{M}]+)*/gu) || [];
  }
  function findPhrases(text, phrases) {
    const low = str(text).toLowerCase();
    return phrases.filter(p => new RegExp("(?:^|[^\\p{L}\\p{N}_#])" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}\\p{N}_])", "u").test(low));
  }

  function check(listing, ownBrands) {
    const m = MARKETS[listing.marketplace], out = [];
    const allowed = (ownBrands || []).map(b => b.toLowerCase().trim());
    const add = (field, severity, message) => out.push({ field, severity, message });
    const title = str(listing.title).trim(), bullets = list(listing.bullets), tags = list(listing.tags), desc = str(listing.description).trim();
    const n = len(title);
    if (!title) add("title", "error", "Title is missing.");
    else if (n > m.titleMax) add("title", "error", `Title is ${n} characters; ${m.name} allows ${m.titleMax}.`);
    else if (n * (NOSPACE.test(title) ? 2 : 1) < m.ideal[0]) add("title", "warning", `Title is short (${n} characters); aim for ${m.ideal[0]}-${m.ideal[1]}.`);
    if (n > 10 && title === title.toUpperCase() && title !== title.toLowerCase()) add("title", "error", "Title is in ALL CAPS.");
    if (listing.marketplace === "amazon" && /[!$?_{}^¬¦]/.test(title)) add("title", "error", "Amazon titles may not contain symbols like ! $ ?");
    const count = {};
    words(title).filter(w => len(w) > 3).forEach(w => count["_" + w] = (count["_" + w] || 0) + 1);
    const rep = Object.keys(count).filter(w => count[w] > 2).map(w => w.slice(1));
    if (rep.length) add("title", "warning", `Words repeated more than twice in the title: ${rep.join(", ")}.`);
    if (m.bullets && bullets.length < m.bullets) add("bullets", "warning", `${bullets.length} bullet points; ${m.name} listings use ${m.bullets}.`);
    const nw = words(desc).length;
    if (nw < m.words[0]) add("description", "warning", `Description has ${nw} words; aim for at least ${m.words[0]}.`);
    if (tags.length < m.tags) add("tags", "warning", `${tags.length} ${m.tagLabel.toLowerCase()}; use ${m.tags}.`);
    if ((listing.marketplace === "etsy" || listing.marketplace === "instagram") && tags.length > m.tags)
      add("tags", "error", `${m.name} allows at most ${m.tags} ${m.tagLabel.toLowerCase()}.`);
    if (m.tagMax) {
      const long = tags.filter(t => len(t) > m.tagMax);
      if (long.length) add("tags", "error", `Tags over ${m.tagMax} characters: ${long.join(", ")}.`);
    }
    if (new Set(tags.map(t => t.toLowerCase())).size < tags.length) add("tags", "warning", "Some tags are repeated.");
    const all = [title, desc, ...bullets, ...tags].join(" ");
    const risky = findPhrases(all, RISKY);
    if (risky.length) add("claims", "error", `Risky or restricted claims: ${risky.join(", ")}. Remove them unless you can prove them.`);
    const brands = findPhrases(all, BRANDS).filter(b => !allowed.includes(b));
    if (brands.length) add("claims", "error", `Brand names you may not have the right to use: ${brands.join(", ")}.`);
    return out;
  }

  const round = x => { const r = Math.round(x); return Math.abs(x % 1) === .5 && r % 2 ? r - 1 : r; }; // half to even, like Python
  // 0-100: title 30, details 25, tags 15, clean claims 20, keywords in the title 10.
  function score(listing, problems, keywords) {
    const m = MARKETS[listing.marketplace], has = (f, s) => problems.some(p => p.field === f && (!s || p.severity === s));
    const title = str(listing.title).trim(), n = len(title) * (NOSPACE.test(title) ? 2 : 1);
    let s = 0;
    if (title && !has("title", "error")) {
      s += round(20 * Math.min(1, n / m.ideal[0]));
      if (n >= m.ideal[0]) s += 10;
    }
    const nw = words(listing.description).length;
    s += Math.min(15, round(15 * nw / m.words[0]));
    if (m.bullets) s += Math.min(10, round(10 * list(listing.bullets).length / m.bullets));
    else s += nw >= m.words[0] ? 10 : nw ? 5 : 0;
    s += Math.min(15, round(15 * list(listing.tags).length / m.tags)) - (has("tags", "error") ? 5 : 0);
    if (!has("claims")) s += nw >= 20 ? 20 : 10;
    if (keywords && keywords.length) {
      const tw = new Set(words(title));
      s += Math.min(10, 4 * keywords.slice(0, 5).filter(k => words(k).some(w => tw.has(w))).length);
    } else s += 5;
    return Math.max(0, Math.min(100, s));
  }
  function evaluate(listing, keywords, brand) {
    const problems = check(listing, str(brand).split(",").filter(b => b.trim()));
    return { problems, score: score(listing, problems, keywords), errors: problems.filter(p => p.severity === "error").length };
  }
  function originalListing(text, marketplace) {
    const l = str(text).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    return { marketplace, language: "", title: l[0] || "", bullets: [], description: l.slice(1).join(" "), tags: [] };
  }

  // "18, 22, 24.5", "18,50 22,00" and "1,200" are all things people paste.
  function parsePrices(text) {
    let t = str(text).trim();
    if (/^[\d.,]+$/.test(t) && (t.match(/,/g) || []).length > 1) t = t.replace(/,/g, " ");
    return (t.match(/\d+(?:[.,]\d+)*/g) || []).map(raw => {
      if (/^\d{1,3}(?:[.,]\d{3})+$/.test(raw)) return +raw.replace(/[.,]/g, "");
      const cut = Math.max(raw.lastIndexOf("."), raw.lastIndexOf(","));
      return cut < 0 ? +raw : +(raw.slice(0, cut).replace(/[.,]/g, "") + "." + raw.slice(cut + 1));
    }).filter(v => v > 0 && isFinite(v));
  }
  function prices(values) {
    if (values.length < 3) return null;
    const p = [...values].sort((a, b) => a - b);
    const q = f => { const i = (p.length - 1) * f, lo = Math.floor(i); return p[lo] + (p[Math.min(lo + 1, p.length - 1)] - p[lo]) * (i - lo); };
    return { all: p, min: p[0], max: p[p.length - 1], low: q(.25), median: q(.5), high: q(.75), launch: q(.5) * .95 };
  }

  const api = { MARKETS, words, len, list, str, check, score, evaluate, originalListing, parsePrices, prices };
  if (typeof module !== "undefined") module.exports = api; else root.Rules = api;
})(typeof window !== "undefined" ? window : globalThis);
