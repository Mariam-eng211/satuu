/* Talks to /api/claude. The access code comes from the link (#code) or from the box on the page. */
window.Backend = (() => {
  const K = "satuu-code"; let code = "";
  const keep = v => { code = v.trim(); try { localStorage.setItem(K, code); } catch {} };
  const fromLink = () => { let h = ""; try { h = decodeURIComponent(location.hash.slice(1)); } catch {} if (h) keep(h); return !!h; };
  if (!fromLink()) try { code = localStorage.getItem(K) || ""; } catch {}
  async function call(init) {
    let r, b;
    try { r = await fetch("/api/claude", { ...init, headers: { ...init.headers, "x-satuu-code": encodeURIComponent(code) === code ? code : "" } }); b = JSON.parse(await r.text()); }
    catch (e) { throw { code: init.signal?.aborted ? "cancelled" : "upstream_error" }; }
    if (b.error) throw { code: b.error, missing: b.missing };
    return b;
  }
  return {
    keep, fromLink, hasCode: () => !!code,
    status: () => call({ method: "GET" }).then(() => null, e => e),
    ask: async (task, data, signal) => (await call({ method: "POST", signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ task, ...data }) })).result,
    save({ filename, data }) {
      const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])), a = Object.assign(document.createElement("a"), { href: url, download: filename });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  };
})();
