// A small static server for ./site on the port it is told. This project's ports are 9375 to 9399.
//   node scripts/serve.mjs 9377
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import process from "node:process";

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 9377 || port > 9399) {
  console.error("Give a port from 9377 to 9399: node scripts/serve.mjs 9377");
  process.exit(1);
}
const root = resolve(import.meta.dirname, "..", "site");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
};
createServer((request, response) => {
  let file;
  try {
    file = join(root, decodeURIComponent(new URL(request.url ?? "/", "http://x").pathname));
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  } catch {
    file = "";
  }
  if (!file.startsWith(root + sep) || !existsSync(file)) {
    response.writeHead(404).end("not found");
    return;
  }
  response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
  createReadStream(file).pipe(response);
}).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/`));
