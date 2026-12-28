// The only server code: checks the access code, limits use, asks Claude, returns JSON.
// Settings: ANTHROPIC_API_KEY and ACCESS_CODE (required), CLAUDE_MODEL and CALLS_PER_DAY (optional).
const crypto = require("node:crypto");
const sdk = require("@anthropic-ai/sdk");
const Anthropic = sdk.default || sdk;
const R = require("../public/rules.js");
const P = require("../lib/prompts.js");

const MAX_BODY = 4_000_000, PER_VISITOR_HOUR = 60;
const fail = code => Object.assign(new Error(code), { code });
const env = k => (process.env[k] || "").trim().replace(/^["']|["']$/g, "");
const hash = s => crypto.createHash("sha256").update(s).digest();
const codeOk = given => !!env("ACCESS_CODE") && crypto.timingSafeEqual(hash(String(given || "").trim()), hash(env("ACCESS_CODE")));

// Kept in memory, so each server instance counts for itself. The hard limit is the prepaid credit on the API account.
let day = "", total = 0; const visitors = new Map();
function limit(ip) {
  const now = Date.now(), today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; total = 0; visitors.clear(); }
  const mine = (visitors.get(ip) || []).filter(t => now - t < 3600e3);
  if (total >= (Number(env("CALLS_PER_DAY")) || 200) || mine.length >= PER_VISITOR_HOUR) throw fail("site_limit");
  total++; mine.push(now); visitors.set(ip, mine);
}

async function readBody(req) {
  if (Number(req.headers["content-length"]) > MAX_BODY) throw fail("image_rejected");
  let b; try { b = req.body; } catch { throw fail("bad_request"); }
  if (b === undefined) { let n = 0; const parts = []; for await (const c of req) { if ((n += c.length) > MAX_BODY) throw fail("image_rejected"); parts.push(c); } b = Buffer.concat(parts).toString("utf8"); }
  if (Buffer.isBuffer(b)) b = b.toString("utf8");
  if (typeof b === "string") try { b = JSON.parse(b); } catch { throw fail("bad_request"); }
  if (!b || typeof b !== "object") throw fail("bad_request");
  return b;
}
const text = (v, max) => { if (v == null) return ""; if (typeof v !== "string" || v.length > max) throw fail("bad_request"); return v; };
const lang = v => { v = text(v, 40).trim(); if (!v) throw fail("bad_request"); return v; };
const markets = v => { if (!Array.isArray(v) || !v.length || v.length > 5 || new Set(v).size !== v.length || !v.every(k => Object.hasOwn(R.MARKETS, k))) throw fail("bad_request"); return v; };
const data = v => { if (!v || typeof v !== "object" || JSON.stringify(v).length > 30000) throw fail("bad_request"); return v; };

function build(b) {
  if (b.task === "read") {
    if (!Array.isArray(b.langs) || !b.langs.length || b.langs.length > 5) throw fail("bad_request");
    const langs = [...new Set(b.langs.map(lang))];
    if (typeof b.image !== "string" || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(b.image)) throw fail("image_rejected"); // JPEG only
    return { system: P.READ, schema: P.factsSchema(langs), content: [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: b.image } },
      { type: "text", text: JSON.stringify({ languages_for_keywords: langs, seller_notes: text(b.notes, 3000).trim() || "(none)" }) }],
      shape: f => ({ ...f, keywords: Object.fromEntries((f.keywords || []).map(k => [k.language, k.phrases])) }) };
  }
  const language = lang(b.lang), brand = text(b.brand, 80).trim(), common = { language, product_facts: data(b.facts), seller_brand: brand || null };
  const make = (system, keys, body) => ({ system, schema: P.listingsSchema(keys), content: [{ type: "text", text: JSON.stringify(body) }], shape: x => x });
  if (b.task === "write") {
    const keys = markets(b.markets), original = text(b.original, 4000).trim();
    return make(P.WRITE(keys), keys, { ...common, marketplaces: keys, ...(original && { current_listing_for_reference_only: original }) });
  }
  if (b.task === "fix") {
    const list = Array.isArray(b.listings) ? b.listings.map(data) : [], keys = markets(list.map(l => l.marketplace));
    const own = brand.split(",").filter(x => x.trim());
    return make(P.FIX(keys), keys, { ...common, listings_to_fix: list.map(l => ({ listing: { marketplace: l.marketplace, title: R.str(l.title), bullets: R.list(l.bullets), description: R.str(l.description), tags: R.list(l.tags) }, problems: R.check(l, own).map(p => p.message) })) });
  }
  throw fail("bad_request");
}

let client;
async function ask(job, signal) {
  client ||= new Anthropic({ apiKey: env("ANTHROPIC_API_KEY"), timeout: 270_000 });
  const model = env("CLAUDE_MODEL") || "claude-opus-5-6";
  // A declined request is retried on a fallback model. Haiku models have no server-side fallback.
  const fallback = /haiku/.test(model) ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };
  const r = await client.beta.messages.create({
    model, max_tokens: 16000, system: job.system,
    messages: [{ role: "user", content: job.content }],
    output_config: { effort: "medium", format: { type: "json_schema", schema: job.schema } }, ...fallback
  }, { signal });
  if (r.stop_reason === "refusal") throw fail("refused");
  if (r.stop_reason !== "end_turn") throw fail("invalid_json");
  const t = r.content.filter(c => c.type === "text").pop();
  try { return job.shape(JSON.parse(t.text)); } catch { throw fail("invalid_json"); }
}
function codeFor(e) {
  if (typeof e.code === "string" && !(e instanceof Anthropic.APIError)) return e.code;
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return "bad_key";
  if (e instanceof Anthropic.NotFoundError) return "bad_model";
  if (e instanceof Anthropic.RateLimitError) return "rate_limited";
  if (e instanceof Anthropic.APIError && e.status >= 400 && e.status < 500 && /credit|billing/i.test(e.message)) return "no_credit";
  return "upstream_error";
}

module.exports = async (req, res) => {
  res.setHeader("content-type", "application/json; charset=utf-8"); res.setHeader("cache-control", "no-store");
  const end = (status, body) => { res.statusCode = status; res.end(JSON.stringify(body)); };
  const setup = [!env("ANTHROPIC_API_KEY") && "ANTHROPIC_API_KEY", !env("ACCESS_CODE") && "ACCESS_CODE"].filter(Boolean);
  if (setup.length) return end(200, { error: "setup", missing: setup });
  if (!codeOk(req.headers["x-satuu-code"])) return end(200, { error: "bad_code" });
  if (req.method === "GET") return end(200, { ready: true });
  if (req.method !== "POST") return end(405, { error: "bad_request" });
  let beat;
  try {
    const job = build(await readBody(req));
    limit(String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim());
    const stop = new AbortController();
    res.on("close", () => { if (!res.writableEnded) stop.abort(); });
    res.write(" "); beat = setInterval(() => res.write(" "), 10_000); // keeps slow answers from being cut off
    const result = await ask(job, stop.signal);
    clearInterval(beat); res.end(JSON.stringify({ result }));
  } catch (e) {
    clearInterval(beat); const code = codeFor(e);
    if (code !== "bad_request") console.error("satuu", code, e.status || "", e.name); // never the seller's text or the key
    if (!res.writableEnded) res.end(JSON.stringify({ error: code }));
  }
};
