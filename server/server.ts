import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { stripTypeScriptTypes } from "node:module";
import { join } from "node:path";
import { config, fontConfig, fontDetail, fontList, fontPath, outlines, ROOT, refreshSkeleton } from "./fonts.ts";

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 9375 || port > 9399) {
  console.error("usage: node server/server.ts <port>   (this project's ports are 9375 to 9399)");
  process.exit(1);
}

const EDITS = process.env.MOJI_EDITS_DIR ?? join(ROOT, "edits");
const KEY = /^[0-9A-F]{4,6}-[A-Za-z0-9]+$/;
const TYPES: Record<string, string> = { html: "text/html", css: "text/css", ts: "text/javascript", json: "application/json" };
const scripts = new Map<string, { mtime: number; code: string }>();

function send(res: ServerResponse, status: number, body: string | Buffer, type = "application/json") {
  res.writeHead(status, {
    "content-type": type.startsWith("text/") || type.endsWith("json") ? `${type}; charset=utf-8` : type,
    "cache-control": "no-store",
  });
  res.end(body);
}

const json = (res: ServerResponse, value: unknown, status = 200) => send(res, status, JSON.stringify(value));

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((done, fail) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > 4_000_000) {
        fail(new Error("too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => done(Buffer.concat(chunks).toString("utf8")));
    req.on("error", fail);
  });
}

function editsOf(id: string): Record<string, unknown> {
  const dir = join(EDITS, id);
  const out: Record<string, unknown> = {};
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const key = name.replace(/\.json$/, "");
    if (!name.endsWith(".json") || !KEY.test(key)) continue;
    try {
      out[key] = JSON.parse(readFileSync(join(dir, name), "utf8"));
    } catch {
      console.error(`skipped unreadable edit file ${join(dir, name)}`);
    }
  }
  return out;
}

async function api(req: IncomingMessage, res: ServerResponse, parts: string[], query: URLSearchParams) {
  if (parts[0] === "fonts" && parts.length === 1) return json(res, fontList());
  const f = fontConfig(parts[1] ?? "");
  if (!f) return json(res, { error: "unknown font" }, 404);
  if (parts[0] === "fonts" && parts.length === 2) {
    const refresh = f.skeleton ? refreshSkeleton(f) : "";
    const detail = fontDetail(f);
    return detail ? json(res, { ...detail, refresh }) : json(res, { error: "font file not found" }, 404);
  }
  if (parts[0] === "fonts" && parts.length === 4) {
    const path = fontPath(f, parts[2] ?? "");
    if (!path || !existsSync(path)) return json(res, { error: "unknown weight" }, 404);
    if (parts[3] === "file") return send(res, 200, readFileSync(path), path.endsWith(".otf") ? "font/otf" : "font/ttf");
    if (parts[3] === "outlines") {
      const keys = (query.get("keys") ?? "").split(",").filter((k) => /^[0-9A-F]{4,6}$/.test(k));
      return json(res, outlines(f, parts[2] as string, keys, Number(query.get("baseline")) || 0));
    }
  }
  if (parts[0] === "edits" && parts.length === 2 && req.method === "GET") return json(res, editsOf(f.id));
  if (parts[0] === "edits" && parts.length === 3 && KEY.test(parts[2] ?? "")) {
    const file = join(EDITS, f.id, `${parts[2]}.json`);
    if (req.method === "PUT") {
      const body = JSON.parse(await readBody(req));
      mkdirSync(join(EDITS, f.id), { recursive: true });
      writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
      return json(res, { saved: file });
    }
    if (req.method === "DELETE") {
      rmSync(file, { force: true });
      return json(res, { removed: file });
    }
  }
  return json(res, { error: "not found" }, 404);
}

function page(res: ServerResponse, path: string) {
  const name = path === "/" ? "index.html" : path.replace(/^\/src\//, "");
  if (!/^[a-z-]+\.(html|css|ts)$/.test(name)) return send(res, 404, "not found", "text/plain");
  const file = join(ROOT, "src", name);
  if (!existsSync(file)) return send(res, 404, "not found", "text/plain");
  const ext = name.split(".").pop() as string;
  if (ext !== "ts") return send(res, 200, readFileSync(file), TYPES[ext]);
  const mtime = statSync(file).mtimeMs;
  let hit = scripts.get(file);
  if (!hit || hit.mtime !== mtime) {
    hit = { mtime, code: stripTypeScriptTypes(readFileSync(file, "utf8")) };
    scripts.set(file, hit);
  }
  return send(res, 200, hit.code, TYPES.ts);
}

process.removeAllListeners("warning");
process.on("warning", (w) => {
  if (w.name !== "ExperimentalWarning") console.warn(w);
});

for (const f of config) if (f.skeleton) console.log(`${f.name} centre lines: ${refreshSkeleton(f)}`);

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const work = parts[0] === "api" ? api(req, res, parts.slice(1), url.searchParams) : Promise.resolve(page(res, url.pathname));
  work.catch((e: Error) => json(res, { error: e.message }, 500));
})
  .on("error", (e: NodeJS.ErrnoException) => {
    if (e.code !== "EADDRINUSE") throw e;
    console.log(`Moji Editor is already running: http://localhost:${port}`);
  })
  .listen(port, "127.0.0.1", () => {
    console.log(`Moji Editor: http://localhost:${port}   (edits are saved in ${EDITS})`);
  });
