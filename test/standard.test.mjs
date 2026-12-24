// The family's must-have list for a package (kazoku-ui docs/package-standard.md), as a check that fails when an item is missing.
// scripts/check-standard.mjs is kazoku-ui's templates/check-standard.mjs, copied unchanged and held to one recorded hash.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { STANDARD_VERSION, standardOf } from "../scripts/check-standard.mjs";

const RECORDED = { version: "2026-12-23b", sha256: "f27d1ab174c0f1a7dc392af75ff21e7f82b2b0256fe6b78b6af66ade83280931" };

/** Items still to come. This list only gets shorter. */
const TO_COME = [];

test("the check is kazoku-ui's, byte for byte", () => {
  expect(STANDARD_VERSION).toBe(RECORDED.version);
  const text = readFileSync("scripts/check-standard.mjs", "utf8").replace(/\r\n/g, "\n");
  expect(createHash("sha256").update(text).digest("hex")).toBe(RECORDED.sha256);
});

test("this package has every item of the family's must-have list but the ones still to come", () => {
  expect(standardOf(".").missing.map((one) => one.item)).toEqual(TO_COME);
});
