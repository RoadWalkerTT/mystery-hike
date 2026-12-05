import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(root, "public");
const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || "127.0.0.1";

function typeFor(file) {
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".json")) return "application/json; charset=utf-8";
  return "text/html; charset=utf-8";
}

function send(res, status, body, type) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(body);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${host}`);
  const requested = url.pathname === "/" ? "/index.html" : url.pathname;
  const full = path.normalize(path.join(publicDir, requested));
  if (!full.startsWith(publicDir + path.sep)) {
    send(res, 404, "Not found", "text/plain; charset=utf-8");
    return;
  }
  try {
    const body = await readFile(full);
    send(res, 200, body, typeFor(full));
  } catch {
    send(res, 404, "Not found", "text/plain; charset=utf-8");
  }
});

server.listen(port, host, () => {
  console.log(`Hiking Adventure demo http://${host}:${port}`);
});
