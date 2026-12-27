// Runs the site on this computer: node test/local.js, then open http://localhost:3000/#<your ACCESS_CODE>
const http = require("node:http"), fs = require("node:fs"), path = require("node:path"), api = require("../api/claude.js");
const root = path.join(__dirname, "../public"), types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".wasm": "application/wasm", ".jpg": "image/jpeg", ".txt": "text/plain" };
module.exports = port => http.createServer((q, r) => {
  const url = new URL(q.url, "http://x").pathname; if (url === "/api/claude") return api(q, r);
  const f = path.join(root, url === "/" ? "index.html" : path.normalize(url));
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.statusCode = 404; return r.end(); }
  r.setHeader("content-type", types[path.extname(f)] || "application/octet-stream"); fs.createReadStream(f).pipe(r);
}).listen(port);
if (require.main === module) { module.exports(3000); console.log("http://localhost:3000"); }
