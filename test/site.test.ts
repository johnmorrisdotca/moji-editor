import { crc32 } from "node:zlib";
import { expect, test } from "vitest";
import { readChosen } from "../demo/read-font.ts";
import { zip } from "../demo/zip.ts";
import { fontBytes } from "./made-up-font.ts";

const buffer = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

test("a chosen font gives its family and its weight, with nothing odd in the weight", () => {
  const got = readChosen(buffer(fontBytes("Sample <b>", 'Extra "Bold"')), "a.otf");
  expect(got).toMatchObject({ family: "Sample <b>", weight: "ExtraBold" });
  expect(got.loaded.keyOfCp.get(65)).toBe("0041");
});

test("a file that is not a whole font is refused", () => {
  const real = fontBytes("Sample", "Regular");
  for (const bad of [Buffer.alloc(0), Buffer.from("not a font at all"), real.subarray(0, 120)])
    expect(() => readChosen(buffer(bad), "a.ttf")).toThrow();
});

test("a ZIP names each file and ends with its directory", () => {
  const out = Buffer.from(zip([{ name: "moji-editor/a.json", bytes: new TextEncoder().encode("{}\n") }]));
  expect(out.readUInt32LE(0)).toBe(0x04034b50);
  expect(out.toString("utf8", 30, 48)).toBe("moji-editor/a.json");
  expect(out.readUInt32LE(14)).toBe(crc32(new TextEncoder().encode("{}\n")));
  expect(out.readUInt32LE(out.length - 22)).toBe(0x06054b50);
});
