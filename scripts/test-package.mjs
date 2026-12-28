// Packs the package, installs it in an empty folder outside the repository and starts it as a person would.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import process from "node:process";
import { setTimeout as wait } from "node:timers/promises";

const root = resolve(import.meta.dirname, "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const port = Number(process.env.MOJI_PACKAGE_PORT ?? 9380);
const tmp = mkdtempSync(join(tmpdir(), "moji-package-"));
const same = (what, got, want) => {
  if (got !== want) throw new Error(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
  console.log(`ok: ${what}`);
};
let server;
try {
  const npm = (args, cwd) => execFileSync("npm", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  const [packed] = JSON.parse(npm(["pack", "--json", "--ignore-scripts", "--pack-destination", tmp], root));
  const strange = packed.files
    .map((f) => f.path)
    .filter((f) => !/^(dist\/(server|src|scripts)\/|package\.json$|README\.md$|LICENSE$|CHANGELOG\.md$)/.test(f));
  same("nothing else is in the package", strange.join(" "), "");
  writeFileSync(join(tmp, "package.json"), '{ "private": true }\n');
  npm(["install", "--no-audit", "--no-fund", "--ignore-scripts", join(tmp, packed.filename)], tmp);
  const command = join(tmp, "node_modules/.bin/moji-editor");
  const env = { ...process.env, XDG_CONFIG_HOME: join(tmp, "settings"), MOJI_HOSTS: "" };
  for (const name of ["MOJI_FONTS_LIST", "MOJI_DATA_DIR", "MOJI_EDITS_DIR"]) delete env[name];
  same("--version", execFileSync(command, ["--version"], { env, encoding: "utf8" }).trim(), version);
  server = spawn(command, [String(port)], { env, stdio: ["ignore", "inherit", "inherit"] });
  const at = `http://localhost:${port}`;
  const get = async (path) => {
    for (let i = 0; ; i++) {
      const got = await fetch(at + path).catch((e) => (i < 50 ? null : Promise.reject(e)));
      if (got) return got;
      await wait(100);
    }
  };
  same("the page", (await get("/")).status, 200);
  const { fonts, list } = await (await get("/api/fonts")).json();
  same("no font is built in", fonts.length, 0);
  same("the list is in the settings folder", list.endsWith("settings/moji-editor/fonts.json"), true);
  const seen = new Set();
  const follow = async (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    const got = await get(`/src/${name}`);
    if (got.status !== 200 || !/javascript/.test(got.headers.get("content-type"))) throw new Error(`/src/${name}: ${got.status}`);
    for (const [, next] of (await got.text()).matchAll(/from\s+"\.\/([^"]+)"/g)) await follow(next);
  };
  await follow("app.js");
  same("every module of the page loads", seen.size > 3 && [...seen].every((name) => name.endsWith(".js")), true);
  same(
    "nothing was written into the installed package",
    existsSync(join(tmp, "node_modules/@johnmorrisdotca/moji-editor/dist/data")),
    false,
  );
} finally {
  server?.kill();
  rmSync(tmp, { recursive: true, force: true });
}
