import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { stripTypeScriptTypes } from "node:module";
import { join, resolve } from "node:path";
import { CLONE_LIMITS, cloneFont } from "./clone.ts";
import {
  fontDetail,
  fontPath,
  fontSummary,
  fonts,
  otherFile,
  outlines,
  placesFromEnv,
  ROOT,
  refreshSkeleton,
  storeNote,
  tilde,
} from "./fonts.ts";
import {
  addFolders,
  expandHome,
  fontFolder,
  KEY,
  lookIn,
  ownRequest,
  readGlyphs,
  readGuides,
  readListFile,
  rememberLookIn,
  removeEntry,
  removeGlyph,
  storeOf,
  writeGlyph,
  writeGuides,
  writeSettings,
  writeSheet,
} from "./store.ts";

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 9375 || port > 9399) {
  console.error("usage: moji-editor <port>, or node server/server.ts <port> in the source   (this project's ports are 9375 to 9399)");
  process.exit(1);
}

const names = (process.env.MOJI_HOSTS ?? "")
  .split(",")
  .map((name) => name.trim().toLowerCase())
  .filter(Boolean);
const wrong = names.find((name) => !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(name));
if (wrong !== undefined) {
  console.error(`MOJI_HOSTS holds names or addresses with commas between them, with no port and no http://: ${wrong}`);
  process.exit(1);
}

const places = placesFromEnv();
const TYPES: Record<string, string> = {
  html: "text/html",
  css: "text/css",
  ts: "text/javascript",
  js: "text/javascript",
  json: "application/json",
};
const scripts = new Map<string, { mtime: number; code: string }>();
// A last save on page close can reach disk before an earlier request from the same page.
const lastSave = new Map<string, number>();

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

async function api(req: IncomingMessage, res: ServerResponse, parts: string[], query: URLSearchParams) {
  const all = fonts(places);
  if (parts[0] === "fonts" && parts.length === 1)
    return json(res, {
      list: tilde(places.list),
      found: existsSync(places.list),
      lookIn: readListFile(places).lookIn ?? "",
      clones: {
        where: tilde(join(places.data, "clones")),
        megabytes: Math.round(CLONE_LIMITS.bytes / 1_000_000),
        seconds: Math.round(CLONE_LIMITS.ms / 1000),
      },
      fonts: all.map((f) => fontSummary(f, places)),
    });
  if (parts[0] === "list" && parts.length === 2) {
    if (req.method === "DELETE") {
      const gone = all.find((x) => x.id === parts[1]);
      return removeEntry(places, parts[1] as string)
        ? json(res, { removed: parts[1], left: gone ? tilde(gone.root) : "" })
        : json(res, { error: "not in the list" }, 404);
    }
    if (req.method !== "POST") return json(res, { error: "not found" }, 404);
    const body = JSON.parse(await readBody(req));
    const path = typeof body?.path === "string" ? body.path.trim().slice(0, 2048) : "";
    if (parts[1] === "look") {
      const got = lookIn(path, places);
      if (got.looked) rememberLookIn(places, got.folder);
      return json(res, got);
    }
    if (parts[1] === "check") {
      if (!path) return json(res, { found: null, said: "Type the font's folder." });
      const found = fontFolder(resolve(expandHome(path)), places);
      return json(res, { found, said: found ? "" : `${path}: no font files and no moji-editor/font.json were found there.` });
    }
    if (parts[1] === "add") return json(res, addFolders(places, body?.paths));
    if (parts[1] === "clone") return json(res, await cloneFont(body?.url, places));
    return json(res, { error: "not found" }, 404);
  }
  const f = all.find((x) => x.id === parts[1]);
  if (!f) return json(res, { error: "unknown font" }, 404);
  if (parts[0] === "fonts" && parts.length === 2) {
    const refresh = refreshSkeleton(f, places);
    const detail = fontDetail(f, places);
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
  const store = () => storeNote(f, places);
  if (parts[0] === "edits" && parts.length === 2 && req.method === "GET") return json(res, readGlyphs(f, places));
  if (parts[0] === "edits" && parts.length === 3 && KEY.test(parts[2] ?? "")) {
    const key = parts[2] as string;
    if (req.method === "PUT" || req.method === "DELETE") {
      const body = req.method === "PUT" ? JSON.parse(await readBody(req)) : undefined;
      const other = otherFile(f, places, key, body);
      if ((query.get("pair") ?? "") !== (other?.body.codepoint ?? "")) return json(res, { error: "the pair changed" }, 409);
      const order = /^(\d{1,10})-(\d{1,12})$/.exec(query.get("order") ?? "");
      const id = `${order?.[1]}/${f.id}/${key}`;
      const n = Number(order?.[2]);
      if (order && n <= (lastSave.get(id) ?? 0)) return json(res, { error: "a newer edit was saved" }, 409);
      const result =
        req.method === "PUT"
          ? { saved: tilde(writeGlyph(f, places, key, body, other)) }
          : { removed: tilde(removeGlyph(f, places, key, other?.key)) };
      if (order) {
        lastSave.delete(id);
        lastSave.set(id, n);
        if (lastSave.size > 4096) lastSave.delete(lastSave.keys().next().value as string);
      }
      return json(res, { ...result, store: store() });
    }
  }
  if (parts[0] === "guides" && parts.length === 2) {
    if (req.method === "GET") return json(res, { guides: readGuides(f, places) });
    if (req.method === "PUT") return json(res, { guides: writeGuides(f, places, JSON.parse(await readBody(req))), store: store() });
  }
  if (parts[0] === "settings" && parts.length === 2 && req.method === "PUT") {
    writeSettings(f, places, JSON.parse(await readBody(req)));
    return json(res, { store: store() });
  }
  if (parts[0] === "sheets" && parts.length === 2 && req.method === "POST")
    return json(res, { saved: tilde(writeSheet(f, places, JSON.parse(await readBody(req)))), store: store() });
  return json(res, { error: "not found" }, 404);
}

function page(res: ServerResponse, path: string) {
  const name = path === "/" ? "index.html" : path.replace(/^\/src\//, "");
  if (!/^[a-z-]+\.(html|css|ts|js)$/.test(name)) return send(res, 404, "not found", "text/plain");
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

for (const f of fonts(places)) {
  const lines = refreshSkeleton(f, places);
  console.log(`${f.name}: kept in ${tilde(storeOf(f, places).dir)}${lines ? `; centre lines: ${lines}` : ""}`);
  for (const p of f.problems) console.log(`  ${p}`);
}

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const changes = req.method !== "GET" && req.method !== "HEAD";
  if (!ownRequest(req.headers, port, changes, names)) return send(res, 403, JSON.stringify({ error: "not from this editor's own page" }));
  let parts: string[];
  try {
    parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return send(res, 400, JSON.stringify({ error: "bad address" }));
  }
  const work = parts[0] === "api" ? api(req, res, parts.slice(1), url.searchParams) : Promise.resolve(page(res, url.pathname));
  work.catch((e: Error) => json(res, { error: e.message }, 500));
})
  .on("error", (e: NodeJS.ErrnoException) => {
    if (e.code !== "EADDRINUSE") throw e;
    console.log(`Moji Editor is already running: http://localhost:${port}`);
  })
  .listen(port, names.length > 0 ? "0.0.0.0" : "127.0.0.1", () => {
    for (const name of names) console.log(`Open to the network, with no password: http://${name}:${port}`);
    console.log(
      `Moji Editor: http://localhost:${port}   (fonts are listed in ${tilde(places.list)}${existsSync(places.list) ? "" : ', which is made when the first font is added with "Add font" in the page'})`,
    );
  });
