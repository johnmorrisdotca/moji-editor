import { readFileSync } from "node:fs";

const version = process.argv[2];
const lines = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8").split(/\r?\n/);
const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
const rest = lines.slice(start + 1);
const end = rest.findIndex((line) => line.startsWith("## [") || /^\[[^\]]+\]: /.test(line));
const notes = (end === -1 ? rest : rest.slice(0, end)).join("\n").trim();
if (start === -1 || !notes) {
  console.error(`CHANGELOG.md has nothing written under ## [${version}]`);
  process.exitCode = 1;
} else {
  console.log(notes);
}
