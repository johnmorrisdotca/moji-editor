import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { fontFolder, freeId, type Places, readListFile, tilde, writeListFile } from "./store.ts";

/** How much of a repository is copied before the editor gives up, and for how long it tries. */
export const CLONE_LIMITS = { bytes: 300_000_000, ms: 120_000 };

/**
 * A git address the editor will copy from: https only, with no name or password in it, and nothing git could take
 * for an option or a path on this computer. `files` lets file:// through and is for the tests alone.
 */
export function cleanAddress(typed: unknown, files = false): { url: string } | { said: string } {
  if (typeof typed !== "string" || !typed.trim()) return { said: "Type the repository's https address." };
  const text = typed.trim();
  if (text.length > 500 || text.startsWith("-") || [...text].some((c) => c <= " " || c === "\\" || c === "\u007f"))
    return { said: "That is not an address the editor copies from. It must be one https:// address with no spaces." };
  const url = URL.canParse(text) ? new URL(text) : null;
  if (url?.protocol === "file:" && files) return { url: text };
  if (url?.protocol !== "https:") return { said: "Only https:// addresses are copied: not ssh, git@, http, file or a folder's path." };
  if (url.username || url.password)
    return { said: "Leave the name and the password out of the address. Only public repositories are copied." };
  if (!url.hostname || url.pathname.length < 2) return { said: "The address names no repository." };
  return { url: url.href };
}

const sizeOf = (dir: string): number => {
  let size = 0;
  try {
    for (const e of readdirSync(dir, { recursive: true, withFileTypes: true }))
      if (e.isFile()) size += statSync(join(e.parentPath, e.name), { throwIfNoEntry: false })?.size ?? 0;
  } catch {
    return size;
  }
  return size;
};

let busy = false;

/**
 * Copy a font's repository from a git address into the editor's own data folder and put it in the list as a font
 * that is only read. Git is told to run nothing of the repository's and nothing of this computer's set-up: no hooks,
 * no template, no submodules, no large-file filter, no links, no other protocol than https, no asking for a password.
 * Only the newest state is fetched. A copy that grows past the size limit or takes too long is stopped and removed.
 */
export async function cloneFont(
  typed: unknown,
  places: Places,
  limits = CLONE_LIMITS,
  files = process.env.MOJI_TEST_FILE_CLONES === "1",
): Promise<{ added: string } | { said: string }> {
  const clean = cleanAddress(typed, files);
  if ("said" in clean) return clean;
  const list = readListFile(places);
  const same = list.fonts.find((e) => e.git === clean.url);
  if (same) return { said: `That repository is already in the list, as ${same.id}.` };
  if (busy) return { said: "Another repository is being copied. Wait for it to finish." };
  const clones = join(places.data, "clones");
  mkdirSync(clones, { recursive: true });
  const name = new URL(clean.url).pathname.split("/").filter(Boolean).pop() ?? "font";
  const id = freeId(name, [...list.fonts.map((e) => e.id), ...readdirSync(clones)]);
  const dir = join(clones, id);
  const settings = [
    "core.hooksPath=/dev/null",
    "core.fsmonitor=false",
    "core.symlinks=false",
    "protocol.allow=never",
    "protocol.https.allow=always",
    ...(clean.url.startsWith("file:") ? ["protocol.file.allow=always"] : []),
    "filter.lfs.smudge=",
    "filter.lfs.process=",
    "filter.lfs.required=false",
    "credential.helper=",
    "submodule.recurse=false",
  ];
  const args = [
    ...settings.flatMap((s) => ["-c", s]),
    "clone",
    "--depth",
    "1",
    "--single-branch",
    "--no-tags",
    "--no-recurse-submodules",
    "--template=",
    "--",
    clean.url,
    dir,
  ];
  const env = {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? "",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
    GIT_ASKPASS: "",
    SSH_ASKPASS: "",
    GIT_LFS_SKIP_SMUDGE: "1",
  };
  busy = true;
  let stopped = "";
  let errors = "";
  const megabytes = Math.round(limits.bytes / 1_000_000);
  const code = await new Promise<number | null>((done) => {
    const git = spawn("git", args, { env, stdio: ["ignore", "ignore", "pipe"] });
    const stop = (why: string) => {
      stopped = stopped || why;
      git.kill("SIGKILL");
    };
    const clock = setTimeout(() => stop(`it took longer than ${Math.round(limits.ms / 1000)} seconds`), limits.ms);
    const watch = setInterval(() => {
      if (sizeOf(dir) > limits.bytes) stop(`the repository is larger than ${megabytes} MB`);
    }, 500);
    git.stderr.on("data", (c: Buffer) => {
      errors = (errors + c.toString("utf8")).slice(-2000);
    });
    const end = (c: number | null) => {
      clearTimeout(clock);
      clearInterval(watch);
      done(c);
    };
    git.on("error", (e) => {
      errors = e.message.includes("ENOENT") ? "git was not found on this computer" : e.message;
      end(null);
    });
    git.on("close", end);
  });
  busy = false;
  if (!stopped && code === 0 && sizeOf(dir) > limits.bytes) stopped = `the repository is larger than ${megabytes} MB`;
  const failed = stopped
    ? `Stopped and removed: ${stopped}.`
    : code !== 0
      ? `Git could not copy it: ${(errors.split("\n").find((l) => /^(fatal|error): /.test(l)) ?? errors.trim().split("\n").pop() ?? "").replace(/^(fatal|error): /, "") || "no reason was given"}`
      : fontFolder(dir, places)
        ? ""
        : "It was copied, but no font files and no moji-editor/font.json were found in it, so the copy was removed.";
  if (failed) {
    if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
    return { said: failed };
  }
  const now = readListFile(places);
  writeListFile(places, { ...now, fonts: [...now.fonts, { id, path: tilde(dir), git: clean.url }] });
  return { added: id };
}
