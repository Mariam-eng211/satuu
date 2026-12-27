// Stand-in for the Claude API: checks each request's shape and answers from a script. Costs nothing.
const http = require("node:http");
module.exports = (state, port) => http.createServer(async (q, r) => {
  let b = ""; for await (const c of q) b += c; b = JSON.parse(b); state.calls.push({ url: q.url, headers: q.headers, body: b });
  const send = (s, o) => { r.statusCode = s; r.setHeader("content-type", "application/json"); r.setHeader("x-should-retry", "false"); r.end(JSON.stringify(o)); };
  const err = (s, type, message) => send(s, { type: "error", error: { type, message } });
  await new Promise(ok => setTimeout(ok, state.delay || 50));
  if (state.mode === "auth") return err(401, "authentication_error", "invalid x-api-key");
  if (state.mode === "credit") return err(400, "invalid_request_error", "Your credit balance is too low");
  if (state.mode === "rate") return err(429, "rate_limit_error", "slow down");
  const schema = b.output_config.format.schema, parts = b.messages[0].content, input = JSON.parse(parts.at(-1).text); let out;
  if (schema.properties.listings) {
    const fix = !!input.listings_to_fix;
    out = { listings: schema.properties.listings.items.properties.marketplace.enum.map(m => ({ marketplace: m,
      title: m === "amazon" && !fix ? "The best genuine cup for coffee and tea at home every day, really the very best one there is" : "Red porcelain espresso cup with saucer, small glossy cup for coffee",
      bullets: ["a", "b", "c", "d", "e"], description: "A small cup for good coffee at home. ".repeat(15), tags: Array.from({ length: m === "instagram" ? 5 : 13 }, (_, i) => "red cup " + i) })) };
  } else out = { product_name: "Red cup", category: "Cups", attributes: [{ name: "Color", value: "red", source: "photo" }], key_features: [], keywords: input.languages_for_keywords.map(language => ({ language, phrases: ["espresso cup"] })), needs_confirmation: ["Size?"], photo_tips: [] };
  send(200, { id: "msg_1", type: "message", role: "assistant", model: b.model, stop_reason: state.mode === "refusal" ? "refusal" : state.mode === "cut" ? "max_tokens" : "end_turn", stop_sequence: null,
    content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: JSON.stringify(out) }], usage: { input_tokens: 1, output_tokens: 1 } });
}).listen(port);
