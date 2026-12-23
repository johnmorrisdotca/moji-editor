// The family's must-have list for a package (kazoku-ui docs/package-standard.md), as a check that fails when an item is missing.
// scripts/check-standard.mjs is kazoku-ui's templates/check-standard.mjs, copied unchanged and held to one recorded hash.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { STANDARD_VERSION, standardOf } from "../scripts/check-standard.mjs";

const RECORDED = { version: "2026-12-23", sha256: "36c90330c484c04fa4d332658c21e90c9310f9397bc4fa823e325de34eab97ec" };

/** The items that wait for the hosted demo and the documentation site. This list only gets shorter. */
const TO_COME = ["demo", "pages", "homepage", "family-files", "docs-site"];

test("the check is kazoku-ui's, byte for byte", () => {
  expect(STANDARD_VERSION).toBe(RECORDED.version);
  const text = readFileSync("scripts/check-standard.mjs", "utf8").replace(/\r\n/g, "\n");
  expect(createHash("sha256").update(text).digest("hex")).toBe(RECORDED.sha256);
});

test("this package has every item of the family's must-have list but the ones still to come", () => {
  expect(standardOf(".").missing.map((one) => one.item)).toEqual(TO_COME);
});
