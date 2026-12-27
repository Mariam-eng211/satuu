// Server tests with a stand-in for Claude: npm test
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
process.env.ANTHROPIC_BASE_URL = "http://127.0.0.1:3901"; process.env.CALLS_PER_DAY = "14"; delete process.env.ANTHROPIC_API_KEY; delete process.env.ACCESS_CODE;
const state = { calls: [] }, fake = require("./fake.js")(state, 3901), site = require("./local.js")(3900);
const img = fs.readFileSync(path.join(__dirname, "../public/example.jpg")).toString("base64"), facts = { product_name: "Cup", attributes: [] };
const get = code => fetch("http://127.0.0.1:3900/api/claude", { headers: { "x-satuu-code": code } }).then(r => r.json());
const post = (body, code = "tea-cup") => fetch("http://127.0.0.1:3900/api/claude", { method: "POST", headers: { "content-type": "application/json", "x-satuu-code": code }, body: JSON.stringify(body) }).then(r => r.json());
const read = { task: "read", langs: ["English"], notes: "n", image: img }, write = { task: "write", lang: "English", markets: ["etsy", "amazon"], facts, brand: "", original: "" };
(async () => {
  assert.deepEqual((await get("")).missing, ["ANTHROPIC_API_KEY", "ACCESS_CODE"]);
  process.env.ANTHROPIC_API_KEY = " \"sk-test\" "; assert.deepEqual((await get("")).missing, ["ACCESS_CODE"]); // never open without a code
  process.env.ACCESS_CODE = "tea-cup";
  for (const c of ["", "wrong", "tea-cu"]) { assert.equal((await get(c)).error, "bad_code"); assert.equal((await post(read, c)).error, "bad_code"); }
  assert.deepEqual(await get("tea-cup"), { ready: true });
  for (const b of [{}, { task: "chat", prompt: "hi" }, { ...write, markets: ["constructor"] }, { ...write, markets: ["etsy", "etsy"] }, { ...write, lang: "x".repeat(41) }, { ...write, facts: { a: "x".repeat(31000) } }, { ...read, notes: "x".repeat(3001) }, { ...read, langs: [] }, { task: "fix", lang: "English", facts, listings: [] }])
    assert.equal((await post(b)).error, "bad_request", JSON.stringify(b).slice(0, 80));
  for (const image of ["nope", "https://example.com/a.jpg", undefined]) assert.equal((await post({ ...read, image })).error, "image_rejected");
  assert.equal(state.calls.length, 0); // nothing above reached Claude
  const r = await post(read); assert.deepEqual(r.result.keywords, { English: ["espresso cup"] });
  const c = state.calls[0]; assert.ok([c.headers["x-api-key"], c.headers.authorization].some(h => /^(Bearer )?sk-test$/.test(h))); assert.equal(c.body.model, "claude-opus-5-6"); assert.equal(c.body.fallbacks, "default"); assert.match(c.headers["anthropic-beta"], /server-side-fallback-2026-07-01/);
  assert.equal(c.body.messages[0].content[0].source.data, img); assert.ok(!JSON.stringify(r).includes("sk-test"));
  const w = await post(write); assert.equal(w.result.listings.length, 2);
  await post({ task: "fix", lang: "English", facts, brand: "", listings: [w.result.listings[1]] });
  assert.match(state.calls.at(-1).body.messages[0].content[0].text, /allows 75.*Risky/s);
  for (const [mode, code] of [["auth", "bad_key"], ["credit", "no_credit"], ["rate", "rate_limited"], ["refusal", "refused"], ["cut", "invalid_json"]]) { state.mode = mode; const x = await post(write); assert.deepEqual(x, { error: code }); }
  state.mode = ""; for (let i = 0; i < 6; i++) assert.ok((await post(write)).result);
  assert.equal((await post(write)).error, "site_limit"); assert.equal(state.calls.length, 14);
  console.log("All server checks passed."); 
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
