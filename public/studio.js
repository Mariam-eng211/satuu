/* Photo studio, on the viewer's device: quality checks, U2-Net background removal, white 2000x2000 shot.
   Ported from satuu/photo.py. */
window.Studio = (() => {
  // ort.js, ort-loader.js and the .wasm file are onnxruntime-web 1.20.1 (MIT), unchanged.
  const at = f => new URL(f, document.baseURI).href;
  const PARTS = [["ort-wasm-simd-threaded.wasm", 11246032], ["u2netp.onnx.txt", 6099816]];
  const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = c => { const x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingQuality = "high"; return x; };

  async function load(src, maxSide) { // the browser applies the photo's own rotation
    const img = new Image(); img.src = src; await img.decode();
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = canvas(Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k))), x = ctx(c);
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    return { canvas: c, width: img.naturalWidth, height: img.naturalHeight };
  }
  const blob = (c, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("toBlob")), "image/jpeg", q));

  function quality(photo) {
    const w = 512, h = Math.max(3, Math.round(512 * photo.height / photo.width)), c = canvas(w, h), x = ctx(c);
    x.drawImage(photo.canvas, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
    let sum = 0, sq = 0;
    for (let i = 0; i < g.length; i++) { g[i] = .299 * d[4 * i] + .587 * d[4 * i + 1] + .114 * d[4 * i + 2]; sum += g[i]; sq += g[i] * g[i]; }
    const mean = sum / g.length, std = Math.sqrt(Math.max(0, sq / g.length - mean * mean));
    let ls = 0, l2 = 0, n = 0;
    for (let y = 1; y < h - 1; y++) for (let i = y * w + 1; i < y * w + w - 1; i++) {
      const v = g[i - 1] + g[i + 1] + g[i - w] + g[i + w] - 4 * g[i]; ls += v; l2 += v * v; n++;
    }
    const sharp = l2 / n - (ls / n) ** 2, out = [];
    if (Math.min(photo.width, photo.height) < 1000) out.push(`This photo is small (${photo.width} × ${photo.height}). Use at least 1000 pixels on the short side so buyers can zoom.`);
    if (mean < 80) out.push("The photo is dark. Shoot near a window in daylight."); else if (mean > 235) out.push("The photo is too bright. Move away from direct light.");
    if (std < 25) out.push("The photo looks flat. Use a plain background that contrasts with the product.");
    if (sharp < 60) out.push("The photo may be blurry. Hold the phone steady and tap to focus.");
    return out;
  }

  let session;
  function ready(progress) {
    return session ||= (async () => {
      if (!window.ort) await new Promise((ok, no) => {
        const s = Object.assign(document.createElement("script"), { src: at("ort.js"), onload: ok, onerror: () => no(new Error("runtime")) });
        document.head.append(s);
      });
      const total = PARTS.reduce((a, p) => a + p[1], 0); let got = 0;
      const [wasm, text] = await Promise.all(PARTS.map(async ([name]) => {
        const r = await fetch(name); if (!r.ok) throw new Error(name + " " + r.status);
        const rd = r.body.getReader(), chunks = [];
        for (let s; !(s = await rd.read()).done;) { chunks.push(s.value); got += s.value.length; progress(Math.min(99, Math.round(100 * got / total))); }
        return new Uint8Array(await new Blob(chunks).arrayBuffer());
      }));
      // The model file is stored as base64 text, because artifact pages do not serve .onnx files.
      const model = Uint8Array.from(atob(new TextDecoder().decode(text)), c => c.charCodeAt(0));
      ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = { mjs: at("ort-loader.js") }; ort.env.wasm.wasmBinary = wasm.buffer;
      return ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
    })().catch(e => { session = null; throw e; });
  }

  async function mask(photo, progress) {
    const s = await ready(progress), N = 320, c = canvas(N, N), x = ctx(c);
    progress(100); await new Promise(r => setTimeout(r, 40)); // let the message paint before the heavy step
    x.drawImage(photo.canvas, 0, 0, N, N);
    const d = x.getImageData(0, 0, N, N).data, t = new Float32Array(3 * N * N);
    let max = 1; for (let i = 0; i < d.length; i++) if (i % 4 < 3 && d[i] > max) max = d[i];
    [[.485, .229], [.456, .224], [.406, .225]].forEach(([m, sd], k) => { for (let i = 0; i < N * N; i++) t[k * N * N + i] = (d[4 * i + k] / max - m) / sd; });
    const r = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", t, [1, 3, N, N]) }), o = r[s.outputNames[0]].data;
    let lo = Infinity, hi = -Infinity; for (let i = 0; i < N * N; i++) { lo = Math.min(lo, o[i]); hi = Math.max(hi, o[i]); }
    const im = x.createImageData(N, N); let area = 0;
    for (let i = 0; i < N * N; i++) {
      let a = Math.min(1, Math.max(0, ((o[i] - lo) / (hi - lo || 1) - .25) / .5)); a = a * a * (3 - 2 * a); // firm edge, no halo
      im.data[4 * i + 3] = 255 * a; area += a;
    }
    x.putImageData(im, 0, 0);
    return { canvas: c, area: area / (N * N) };
  }

  async function shot(photo, progress) {
    const m = await mask(photo, progress);
    if (m.area < .01) throw Object.assign(new Error("empty"), { empty: true });
    const w = photo.canvas.width, h = photo.canvas.height, cut = canvas(w, h), x = ctx(cut);
    x.drawImage(m.canvas, 0, 0, w, h); x.globalCompositeOperation = "source-in"; x.drawImage(photo.canvas, 0, 0);
    const N = m.canvas.width, a = ctx(m.canvas).getImageData(0, 0, N, N).data;
    let x0 = N, y0 = N, x1 = 0, y1 = 0;
    for (let i = 0; i < N * N; i++) if (a[4 * i + 3] > 20) { const px = i % N, py = (i / N) | 0; x0 = Math.min(x0, px); x1 = Math.max(x1, px + 1); y0 = Math.min(y0, py); y1 = Math.max(y1, py + 1); }
    const bx = x0 / N * w, by = y0 / N * h, bw = (x1 - x0) / N * w, bh = (y1 - y0) / N * h;
    const S = 2000, k = S * .84 / Math.max(bw, bh), out = canvas(S, S), o = ctx(out);
    o.fillStyle = "#fff"; o.fillRect(0, 0, S, S);
    o.shadowColor = "rgba(0,0,0,.28)"; o.shadowBlur = 50; o.shadowOffsetX = 16; o.shadowOffsetY = 33;
    o.drawImage(cut, bx, by, bw, bh, (S - bw * k) / 2, (S - bh * k) / 2, bw * k, bh * k);
    return { blob: await blob(out, .92), full: m.area > .97 };
  }
  return { load, blob, quality, shot };
})();
