import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, type Page, type Request, test } from "@playwright/test";
import { tilde } from "../server/fonts.ts";
import {
  angleBetween,
  angleGap,
  gap,
  isLine,
  lineAngle,
  nearestOnContours,
  parsePath,
  pointOnSegment,
  segmentCount,
  segmentNodes,
  transformContours,
} from "../src/geometry.ts";
import { boldFit, docBounds, docFromEdit, docFromGlyph, docFromOutline, type GlyphData } from "../src/model.ts";
import { AMP, BOLD, DATA, EDITS, ENV, FIXTURE, folder, LIST, OUTSIDE, resetFixture, root } from "./fixture.ts";

/** Where the lines font's saved glyphs are kept: in the moji-editor folder of its own repository. */
const KEPT = join(folder("sample-lines"), "glyphs");
const SHOTS = process.env.MOJI_SHOTS ?? "test-results/shots";

async function client(page: Page, x: number, y: number) {
  return page.evaluate(
    ([px, py]) => {
      const svg = document.getElementById("canvas") as unknown as SVGSVGElement;
      const vb = svg.viewBox.baseVal;
      const r = svg.getBoundingClientRect();
      return { x: r.left + (((px as number) - vb.x) * r.width) / vb.width, y: r.top + (((py as number) - vb.y) * r.height) / vb.height };
    },
    [x, y],
  );
}

async function dragOn(page: Page, from: [number, number], to: [number, number]) {
  const a = await client(page, ...from);
  const b = await client(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2);
  await page.mouse.move(b.x, b.y);
  await page.mouse.up();
}

async function clickOn(page: Page, x: number, y: number, count = 1) {
  const p = await client(page, x, y);
  if (count === 2) await page.mouse.dblclick(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

/** The longest straight line of a ghost glyph: where its middle is on the canvas, its angle and its own end points. */
async function ghostLine(page: Page, nth: number) {
  const ghost = await page.evaluate((n) => {
    const g = document.querySelectorAll("#canvas g.ghost")[n] as SVGGElement;
    return { dx: g.transform.baseVal.getItem(0).matrix.e, paths: [...g.querySelectorAll("path.cl")].map((q) => q.getAttribute("d") ?? "") };
  }, nth);
  const lines = ghost.paths.flatMap((d) =>
    parsePath(d).flatMap((c) => Array.from({ length: segmentCount(c) }, (_, i) => segmentNodes(c, i)).filter(([a, b]) => isLine(a, b))),
  );
  const [a, b] = lines.sort(
    (q, r) => Math.hypot(r[1].x - r[0].x, r[1].y - r[0].y) - Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y),
  )[0] as (typeof lines)[0];
  return { x: (a.x + b.x) / 2 + ghost.dx, y: (a.y + b.y) / 2, angle: lineAngle(a, b), a, b };
}

/** Every file under a folder with what is in it, to see that nothing there changed. */
const files = (dir: string): Record<string, string> =>
  existsSync(dir)
    ? Object.fromEntries(
        readdirSync(dir, { recursive: true, withFileTypes: true })
          .filter((e) => e.isFile())
          .map((e) => [relative(dir, join(e.parentPath, e.name)), readFileSync(join(e.parentPath, e.name)).toString("base64")])
          .sort(([a], [b]) => (a as string).localeCompare(b as string)),
      )
    : {};

/** The guides a font with no font.json is given from its own heights: ascender, cap height, x-height, baseline, descender. */
const heights = (ascender: number, xHeight: number, baseline: number, descender: number) => [
  { y: ascender, label: "ascender" },
  { y: 0, label: "cap height" },
  { y: xHeight, label: "x-height" },
  { y: baseline, label: "baseline" },
  { y: descender, label: "descender" },
];

/** Show one part of the side bar: Selection, Glyph, Versions, Ghosts or Guides. */
const tab = (page: Page, name: string) => page.locator("#tabs").getByRole("tab", { name }).click();
const path = (page: Page, i = 0) => page.locator(`[data-k="d:${i}"]`).inputValue();
const shot = (page: Page, name: string) => page.screenshot({ path: join(SHOTS, name) });

async function openAmpersand(page: Page) {
  await page.goto("/#sample-lines/Regular/0041");
  await expect(page.locator("#glyph-title")).toContainText("U+0041");
  await page.locator('#grid .cell[title="U+0026"]').click();
  await expect(page.locator("#glyph-title")).toContainText("U+0026");
  await expect(page.locator("#glyph-title")).toContainText("Sample Lines Regular");
}

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

/** The changes the page has sent and the server has not answered yet. */
const owed = new Set<Request>();

test.beforeEach(({ page }) => {
  resetFixture();
  owed.clear();
  page.on("request", (r) => r.method() !== "GET" && owed.add(r));
  page.on("response", (r) => owed.delete(r.request()));
  page.on("requestfailed", (r) => owed.delete(r));
});

// A save the page still owes would otherwise land in the next test's new fixture.
test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.dispatchEvent(new Event("beforeunload")));
  await expect.poll(() => [...owed].map((r) => `${r.method()} ${r.url()}`)).toEqual([]);
});

test("edit the ampersand, save, reload, then open another font's outline", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);
  expect(await path(page)).toBe(AMP);
  await expect(page.locator("#canvas > path.ink")).toHaveCount(1);
  await expect(page.locator("#canvas g.ghost")).toHaveCount(3);
  await shot(page, "01-ampersand.png");

  await dragOn(page, [707, 653], [720, 640]);
  expect(await path(page)).toMatch(/^M720 640 L202 278 /);
  await shot(page, "02-anchor-dragged.png");

  await dragOn(page, [76, 182], [60, 170]);
  expect(await path(page)).toContain("L202 278 C60 170 155 49 307 49");
  await shot(page, "03-handle-dragged.png");

  await clickOn(page, 461, 459);
  await expect(page.locator("#sel")).toContainText("Straight line");
  await page.locator('[data-k="seg-a"]').fill("140");
  await page.locator('[data-k="seg-a"]').press("Enter");
  const first = parsePath(await path(page))[0]?.nodes ?? [];
  expect(first[0]).toMatchObject({ x: 720, y: 640 });
  expect(lineAngle(first[0] as { x: number; y: number }, first[1] as { x: number; y: number })).toBeCloseTo(140, 1);
  await expect(page.locator('[data-k="seg-a"]')).toHaveValue("140");
  await shot(page, "04-angle-typed.png");
  const edited = await path(page);

  await page.locator("#weights").getByRole("button", { name: "Bold" }).click();
  await expect(page.locator("#glyph-title")).toContainText("Sample Lines Bold");
  expect(await path(page)).toBe(edited);
  await expect(page.locator('[data-k="w:0"]')).toHaveValue("130");
  await shot(page, "05-bold.png");

  await expect(page.locator("#status")).toContainText("Saved");
  await shot(page, "06-saved.png");
  for (const w of ["Regular", "Bold"]) {
    const file = join(KEPT, `0026-${w}.json`);
    expect(existsSync(file)).toBe(true);
    const saved = JSON.parse(readFileSync(file, "utf8"));
    expect(saved.strokes[0].d).toBe(edited);
    expect(saved.original[0].d).toBe(AMP);
    expect(saved.strokes[0].width).toBe(w === "Bold" ? 130 : 105);
    copyFileSync(file, join(SHOTS, `example-edit-0026-${w}.json`));
  }

  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("Sample Lines Bold");
  await expect(page.locator("#glyph-title")).toContainText("U+0026");
  expect(await path(page)).toBe(edited);
  await expect(page.locator("#status")).toContainText("Edited");
  await expect(page.locator('#grid .cell[title="U+0026"]')).toHaveClass(/edited/);
  await shot(page, "07-reloaded-edit-restored.png");

  await page.getByRole("button", { name: "Sample Outline" }).click();
  await expect(page.locator("#glyph-title")).toContainText("Sample Outline Regular");
  await page.locator('#grid .cell[title="U+0052"]').click();
  await expect(page.locator("#glyph-title")).toContainText("U+0052");
  await expect(page.locator("#strokes-title")).toHaveText("Outline");
  const outline = await path(page);
  expect(outline).toMatch(/^M[\d.-]+ [\d.-]+ .*Z$/);
  const start = parsePath(outline)[0]?.nodes[0] as { x: number; y: number };
  await dragOn(page, [start.x, start.y], [start.x + 60, start.y - 40]);
  expect(await path(page)).toMatch(new RegExp(`^M${start.x + 60} ${start.y - 40} `));
  await expect(page.locator("#status")).toContainText("Saved");
  expect(JSON.parse(readFileSync(join(folder("sample-outline"), "glyphs", "0052-Regular.json"), "utf8")).mode).toBe("outline");
  await shot(page, "08-outline.png");
  expect(errors).toEqual([]);
});

test("undo, nudge, add and delete points, paste and copy a path, take an angle from a ghost, draw with the pen", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);

  await dragOn(page, [707, 653], [720, 640]);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowUp");
  expect(await path(page)).toMatch(/^M721 630 /);
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  expect(await path(page)).toBe(AMP);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  expect(await path(page)).toMatch(/^M720 640 /);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await path(page)).toBe(AMP);

  await clickOn(page, 454.5, 465.5, 2);
  expect(parsePath(await path(page))[0]?.nodes).toHaveLength(5);
  await page.keyboard.press("Backspace");
  expect(await path(page)).toBe(AMP);

  await clickOn(page, 202, 278);
  await page.locator('[data-k="x"]').fill("210");
  await page.locator('[data-k="x"]').press("Enter");
  expect(await path(page)).toContain("L210 278 C84 182");
  await page.getByRole("button", { name: "Undo" }).click();

  await tab(page, "Ghosts");
  await page.locator("#ghosts").fill("R");
  await page.getByRole("button", { name: "Behind" }).click();
  const stem = await ghostLine(page, 0);
  await clickOn(page, stem.x, stem.y);
  await expect(page.locator("#ref")).toContainText(`${Math.round(stem.angle * 100) / 100}°`);
  await expect(page.locator("#ref")).toContainText("R (straight line)");
  await clickOn(page, 454.5, 465.5);
  await tab(page, "Selection");
  await page.getByRole("button", { name: "Apply to selected line" }).click();
  const leg = parsePath(await path(page))[0]?.nodes ?? [];
  expect(lineAngle(leg[0] as { x: number; y: number }, leg[1] as { x: number; y: number })).toBeCloseTo(stem.angle, 1);
  await shot(page, "09-angle-from-ghost.png");
  await page.getByRole("button", { name: "Undo" }).click();

  await tab(page, "Glyph");
  await page.getByRole("button", { name: "Copy path" }).click();
  await expect(page.locator("#notice")).toContainText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(AMP);

  await page.getByRole("button", { name: "Paste a path…" }).click();
  await page.locator("#paste-text").fill("not a path");
  await page.getByRole("button", { name: "Replace the whole glyph" }).click();
  await expect(page.locator("#paste-error")).not.toBeEmpty();
  await page.locator("#paste-text").fill("M550 800 L429 501 Q410 455 375 420 L240 285 C120 175 150 75 270 75 H330");
  await page.getByRole("button", { name: "Replace the whole glyph" }).click();
  expect(await path(page)).toBe("M550 800 L429 501 Q410 455 375 420 L240 285 C120 175 150 75 270 75 H330");
  await page.locator('[data-k="trim:0"]').check();
  await page.locator('[data-k="t0:0"]').fill("-50");
  await page.locator('[data-k="t0:0"]').press("Enter");
  await page.locator('[data-k="w:0"]').fill("150");
  await page.locator('[data-k="w:0"]').press("Enter");
  await shot(page, "10-pasted-path.png");

  await page.getByRole("button", { name: "New line (pen)" }).click();
  await clickOn(page, 100, 100);
  await clickOn(page, 300, 100);
  await clickOn(page, 300, 300);
  await page.keyboard.press("Escape");
  expect(await path(page, 1)).toBe("M100 100 H300 V300");

  await expect(page.locator("#status")).toContainText("Saved");
  const saved = JSON.parse(readFileSync(join(KEPT, "0026-Regular.json"), "utf8"));
  expect(saved.strokes).toHaveLength(2);
  expect(saved.strokes[0]).toMatchObject({ width: 150, weight: 150, trim: [-50, 700] });
  expect(saved.strokes[1].d).toBe("M100 100 H300 V300");

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Revert glyph" }).click();
  await expect(page.locator('[data-k="d:1"]')).toHaveCount(0);
  expect(await path(page)).toBe(AMP);
  expect(existsSync(join(KEPT, "0026-Regular.json"))).toBe(false);
  expect(errors).toEqual([]);
});

test("line up two selected points, handles and all, in one undo step", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);
  await expect(page.locator('[data-a="align:middle"]')).toHaveCount(0);

  await clickOn(page, 202, 278);
  await expect(page.locator('[data-a="align:middle"]')).toHaveCount(0);
  const second = await client(page, 203, 284);
  await page.keyboard.down("Shift");
  await page.mouse.click(second.x, second.y);
  await page.keyboard.up("Shift");
  await expect(page.locator("#sel")).toContainText("2 points");
  await expect(page.locator("#sel").getByRole("button")).toHaveText([
    "Delete points",
    "Delete whole shape",
    "Lock",
    "Top",
    "Middle",
    "Bottom",
    "Left",
    "Centre",
    "Right",
  ]);
  await shot(page, "13-align-two-points.png");

  await page.getByRole("button", { name: "Middle" }).click();
  expect(await path(page)).toBe("M707 653 L202 281 C76 185 155 49 307 49 Q450 49 450 219 M203 281 C-37 338 8 650 270 650 Q524 650 652 330");
  const [a, b] = parsePath(await path(page));
  expect(a?.nodes[1]?.y).toBe(b?.nodes[0]?.y);
  await expect(page.locator("#status")).toContainText("Saved");
  const saved = JSON.parse(readFileSync(join(KEPT, "0026-Bold.json"), "utf8"));
  expect(saved.strokes[0].d).toContain("L202 281 C76 185");

  await page.getByRole("button", { name: "Undo" }).click();
  expect(await path(page)).toBe(AMP);
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();

  await clickOn(page, 202, 278);
  await page.keyboard.down("Shift");
  await page.mouse.click(second.x, second.y);
  await page.keyboard.up("Shift");
  await page.getByRole("button", { name: "Right", exact: true }).click();
  expect(await path(page)).toContain("L203 278 C77 182 155 49 307 49");
  await page.getByRole("button", { name: "Top", exact: true }).click();
  expect(await path(page)).toContain("M203 278 C-37 335");
  expect(errors).toEqual([]);
});

test("a locked point keeps its place while its handles and its neighbours move", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);
  const locks = page.locator("#canvas .pt.lock");
  const shiftClick = async (x: number, y: number) => {
    const p = await client(page, x, y);
    await page.keyboard.down("Shift");
    await page.mouse.click(p.x, p.y);
    await page.keyboard.up("Shift");
  };

  await clickOn(page, 202, 278);
  await page.getByRole("button", { name: "Lock", exact: true }).click();
  await expect(locks).toHaveCount(1);
  await expect(page.locator('[data-k="x"]')).toHaveAttribute("readonly", "");
  await expect(page.getByRole("button", { name: "Delete point" })).toBeDisabled();
  expect(await path(page)).toBe(AMP);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(locks).toHaveCount(0);
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(locks).toHaveCount(1);

  await clickOn(page, 202, 278);
  await shiftClick(203, 284);
  await expect(page.locator("#sel")).toContainText("2 points");
  await expect(page.locator("#sel").getByRole("button")).toHaveText([
    "Delete points",
    "Delete whole shape",
    "Lock",
    "Unlock",
    "Top",
    "Middle",
    "Bottom",
    "Left",
    "Centre",
    "Right",
  ]);
  await dragOn(page, [203, 284], [223, 294]);
  expect(await path(page)).toBe("M707 653 L202 278 C76 182 155 49 307 49 Q450 49 450 219 M223 294 C-17 351 8 650 270 650 Q524 650 652 330");
  await shot(page, "15-locked-point.png");

  await page.getByRole("button", { name: "Top", exact: true }).click();
  expect(await path(page)).toContain("L202 278 C76 182");
  expect(await path(page)).toContain("M223 278 C-17 335");
  await page.keyboard.press("ArrowDown");
  expect(await path(page)).toContain("L202 278 C76 182");
  expect(await path(page)).toContain("M223 279 C-17 336");
  await page.keyboard.press("Backspace");
  await expect(locks).toHaveCount(1);
  expect(await path(page)).toContain("L202 278 C76 182");
  expect(await path(page)).not.toContain("M223 279");
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await path(page)).toContain("M223 279 C-17 336");

  await dragOn(page, [76, 182], [60, 170]);
  expect(await path(page)).toContain("L202 278 C60 170 155 49 307 49");

  await clickOn(page, 202, 278);
  await dragOn(page, [202, 278], [240, 240]);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Backspace");
  expect(await path(page)).toContain("L202 278 C60 170 155 49 307 49");
  await expect(page.locator("#notice")).toContainText("Locked points stay");

  await clickOn(page, 454.5, 465.5);
  await expect(page.locator("#sel")).toContainText("one locked");
  await page.locator('[data-k="seg-a"]').fill("140");
  await page.locator('[data-k="seg-a"]').press("Enter");
  const leg = parsePath(await path(page))[0]?.nodes ?? [];
  expect(leg[1]).toMatchObject({ x: 202, y: 278 });
  expect(lineAngle(leg[0] as { x: number; y: number }, leg[1] as { x: number; y: number })).toBeCloseTo(140, 1);
  await page.getByRole("button", { name: "Undo" }).click();

  await expect(page.locator("#status")).toContainText("Saved");
  for (const w of ["Regular", "Bold"]) {
    const saved = JSON.parse(readFileSync(join(KEPT, `0026-${w}.json`), "utf8"));
    expect(saved.strokes[0].locked).toEqual([[0, 1]]);
    expect(saved.strokes[0].d).toBe(await path(page));
  }

  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("U+0026");
  await expect(locks).toHaveCount(1);
  await page.locator("#weights").getByRole("button", { name: "Bold" }).click();
  await expect(locks).toHaveCount(1);

  await clickOn(page, 202, 278);
  await page.keyboard.press("l");
  await expect(locks).toHaveCount(0);
  const shown = parsePath((await page.locator("#canvas > path.cl").first().getAttribute("d")) as string)[0]?.nodes[1] as {
    x: number;
    y: number;
  };
  await dragOn(page, [shown.x, shown.y], [210, 270]);
  const drawn = parsePath((await page.locator("#canvas > path.cl").first().getAttribute("d")) as string)[0]?.nodes[1] as {
    x: number;
    y: number;
  };
  expect(drawn.x).toBe(210);
  expect(Math.abs(drawn.y - 270)).toBeLessThan(1);
  const kept = parsePath(await path(page))[0]?.nodes[1] as { x: number; y: number };
  expect(kept.x).toBe(210);
  expect(kept.y).not.toBe(270);
  expect(Number.isInteger(kept.y)).toBe(true);
  expect(Math.abs(kept.y - 270)).toBeLessThan(6);
  await expect(page.locator("#status")).toContainText("Saved");
  expect("locked" in JSON.parse(readFileSync(join(KEPT, "0026-Regular.json"), "utf8")).strokes[0]).toBe(false);
  expect(errors).toEqual([]);
});

for (const width of [1600, 1200]) {
  test(`nothing moves the canvas when the page's state changes, at ${width} px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openAmpersand(page);
    const boxes = async () => ({
      canvas: await page.locator("#canvas").boundingBox(),
      bar: await page.locator("#bar").boundingBox(),
      footer: await page.locator("footer").boundingBox(),
    });
    const before = await boxes();
    await expect(page.locator("#status")).toBeHidden();

    await dragOn(page, [707, 653], [720, 640]);
    await expect(page.locator("#status")).toHaveText(/Saving|Saved/);
    expect(await boxes()).toEqual(before);
    await expect(page.locator("#status")).toContainText("Saved");
    await expect(page.locator("#status")).toHaveAttribute("title", /sample-lines\/moji-editor\/glyphs\/0026-Regular\.json$/);
    expect(await boxes()).toEqual(before);
    await expect(page.locator('#grid .cell[title="U+0026"]')).toHaveClass(/edited/);

    await page.locator("#weights").getByRole("button", { name: "Bold" }).click();
    await expect(page.locator("#glyph-info")).toContainText("Shown as built");
    await clickOn(page, 202, 278);
    await expect(page.locator("#sel")).toContainText("Handle out");
    expect(await boxes()).toEqual(before);

    await expect(page.locator("#tabs button")).toHaveText(["Selection", "Glyph", "Versions", "Ghosts", "Guides"]);
    await expect(page.locator("#tabs button.on")).toHaveText("Selection");
    for (const [name, inside] of [
      ["Glyph", "#strokes"],
      ["Versions", "#versions"],
      ["Ghosts", "#ghost-align"],
      ["Guides", "#guide-list"],
    ] as const) {
      await tab(page, name);
      await expect(page.locator("#tabs button.on")).toHaveText(name);
      await expect(page.locator("#tabs").getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
      await expect(page.locator(inside)).toBeVisible();
      await expect(page.locator("#right section:visible")).toHaveCount(1);
      await expect(page.locator("#measure")).toBeVisible();
      expect(await boxes()).toEqual(before);
    }
    await page.locator("#tab-guides").focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    await expect(page.locator("#tabs button.on")).toHaveText("Ghosts");
    await page.locator("#tab-ghosts").blur();

    await page.locator("#preview-text").fill("HAM & EGG & HAM & EGG & HAM & EGG & HAM & EGG & HAM & EGG & HAM & EGG");
    expect(await boxes()).toEqual(before);

    await page.reload();
    await expect(page.locator("#status")).toContainText("Edited");
    expect(await boxes()).toEqual(before);
    await expect(page.locator("#tabs button.on")).toHaveText("Ghosts");
    await expect(page.locator("#ghosts")).toBeVisible();

    await page.route("**/api/edits/sample-lines/*", (route) => (route.request().method() === "PUT" ? route.abort() : route.continue()));
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#status")).toContainText("Could not save");
    expect(await boxes()).toEqual(before);
    await page.unroute("**/api/edits/sample-lines/*");

    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Revert glyph" }).click();
    await expect(page.locator("#status")).toBeHidden();
    expect(await path(page)).toBe(AMP);
    expect(await boxes()).toEqual(before);
  });
}

for (const width of [1600, 1200]) {
  test(`the ghost characters box stays above the canvas whichever tab is open, and a long row of chips scrolls inside its strip, at ${width} px wide`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 900 });
    await openAmpersand(page);
    const box = page.locator("#ghosts");
    const chips = page.locator("#set button");
    const places = async () => ({
      canvas: await page.locator("#canvas").boundingBox(),
      strip: await page.locator("#strip").boundingBox(),
      box: await box.boundingBox(),
      behind: await page.locator("#ghost-behind").boundingBox(),
      beside: await page.locator("#ghost-beside").boundingBox(),
    });
    const inOneRow = async () => {
      const strip = (await page.locator("#strip").boundingBox()) as { x: number; y: number; width: number; height: number };
      const parts = await page.locator("#strip > *").evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON()));
      expect(strip.height).toBe(26);
      for (const r of parts) {
        expect(r.top).toBeGreaterThanOrEqual(strip.y);
        expect(r.bottom).toBeLessThanOrEqual(strip.y + strip.height);
        expect(r.left).toBeGreaterThanOrEqual(strip.x);
        expect(r.right).toBeLessThanOrEqual(strip.x + strip.width + 0.5);
      }
    };

    await expect(box).toHaveValue("8PR");
    await expect(chips).toHaveText(["&", "8", "P", "R"]);
    const before = await places();
    for (const name of ["Glyph", "Versions", "Ghosts", "Guides", "Selection"]) {
      await tab(page, name);
      await expect(page.locator("#tabs button.on")).toHaveText(name);
      await expect(box).toBeVisible();
      await expect(page.locator("#ghost-behind")).toBeVisible();
      await expect(page.locator("#ghost-beside")).toBeVisible();
      await expect(page.locator("#other button")).toHaveText(["Over", "Beside"]);
      expect(await places()).toEqual(before);
    }
    await inOneRow();

    await box.fill("8");
    await expect(chips).toHaveText(["&", "8"]);
    await expect(page.locator("#canvas g.ghost")).toHaveCount(1);
    expect(await places()).toEqual(before);
    await box.fill("");
    await expect(chips).toHaveCount(0);
    await expect(page.locator("#canvas g.ghost")).toHaveCount(0);
    expect(await places()).toEqual(before);

    await box.fill("28AEFGHMPQRW[]");
    await expect(chips).toHaveCount(15);
    await expect(page.locator("#canvas g.ghost")).toHaveCount(14);
    expect(await places()).toEqual(before);
    await inOneRow();
    const room = await page.locator("#set").evaluate((e) => ({ all: e.scrollWidth, seen: e.clientWidth }));
    if (width === 1200) expect(room.all).toBeGreaterThan(room.seen);
    else expect(room.all).toBe(room.seen);
    await expect(page.locator("#other button")).toHaveText(["Over", "Beside"]);

    await page.locator("#ghost-beside").click();
    await expect(page.locator("#ghost-beside")).toHaveClass(/on/);
    await page.locator("#ghost-behind").click();
    await expect(page.locator("#ghost-behind")).toHaveClass(/on/);
    expect(await places()).toEqual(before);

    await chips.last().click();
    await expect(page.locator("#glyph-title")).toContainText("U+005D");
    await expect(page.locator("#set button.on")).toHaveText("]");
    const seen = await page.locator("#set").evaluate((e) => {
      const [all, on] = [e.getBoundingClientRect(), (e.querySelector(".on") as HTMLElement).getBoundingClientRect()];
      return on.left >= all.left - 0.5 && on.right <= all.right + 0.5;
    });
    expect(seen).toBe(true);
    await expect(box).toHaveValue("28AEFGHMPQRW[]");
    expect(await places()).toEqual(before);
    await inOneRow();
    await shot(page, `35-ghost-box-above-the-canvas-${width}.png`);
    expect(errors).toEqual([]);
  });
}

test("every character opens in the font's one view, and a view set by hand is kept until Fit", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);
  const look = () =>
    page.evaluate(() => {
      const svg = document.getElementById("canvas") as unknown as SVGSVGElement;
      const round = (v: number) => Math.round(v * 100) / 100;
      const top = (e: Element | null) => round((e as Element).getBoundingClientRect().top);
      return {
        cap: top(svg.querySelector('line.guide[y1="0"]')),
        guides: [...svg.querySelectorAll("line.guide")].map(top),
        scale: round((svg.getBoundingClientRect().height / svg.viewBox.baseVal.height) * 1000),
        left: round((svg.querySelector("line.metric") as Element).getBoundingClientRect().left),
      };
    });
  const open = async (cp: string, weight?: string) => {
    await page.locator(`#grid .cell[title="U+${cp}"]`).click();
    await expect(page.locator("#glyph-title")).toContainText(`U+${cp}`);
    if (!weight) return;
    await page.locator("#weights").getByRole("button", { name: weight }).click();
    await expect(page.locator("#glyph-title")).toContainText(weight);
  };

  const still = (v: Awaited<ReturnType<typeof look>>, weight = "Bold") =>
    weight === "Bold" ? { ...v, guides: [v.guides[0], v.guides[3], v.guides[6]] } : v;
  const shared = await look();
  expect(shared.guides).toHaveLength(7);
  expect(shared.guides[6] - shared.cap).toBeGreaterThan(485);
  for (const weight of ["Regular", "Bold"]) {
    for (const cp of ["0057", "004D", "0048", "0026", "30A2"]) {
      await open(cp, weight);
      expect(still(await look(), weight), `${cp} ${weight}`).toEqual(still(shared, weight));
      if (weight === "Regular" && cp === "0057") await shot(page, "16-shared-view-W.png");
      if (weight === "Regular" && cp === "004D") await shot(page, "17-shared-view-M.png");
    }
  }

  await open("0057", "Regular");
  await page.keyboard.press("=");
  await page.keyboard.press("=");
  const byHand = await look();
  expect(byHand.scale).toBeGreaterThan(shared.scale * 1.5);
  for (const [cp, weight] of [
    ["004D", "Regular"],
    ["0026", "Bold"],
    ["30A2", "Bold"],
  ] as const) {
    await open(cp, weight);
    expect(still(await look(), weight), `${cp} ${weight} by hand`).toEqual(still(byHand, weight));
  }
  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("U+30A2");
  expect(still(await look()), "by hand after a reload").toEqual(still(byHand));
  await page.evaluate(() => {
    localStorage.setItem("fude-view-sample-lines", localStorage.getItem("moji-view-sample-lines") as string);
    localStorage.removeItem("moji-view-sample-lines");
  });
  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("U+30A2");
  expect(still(await look()), "a view kept under the tool's first name").toEqual(still(byHand));
  expect(
    await page.evaluate(() => [localStorage.getItem("fude-view-sample-lines"), typeof localStorage.getItem("moji-view-sample-lines")]),
  ).toEqual([null, "string"]);
  await page.getByRole("button", { name: "Fit 0" }).click();
  expect(still(await look())).toEqual(still(shared));
  await open("0057", "Regular");
  expect(await look()).toEqual(shared);

  await page.locator("summary").click();
  await page.getByRole("button", { name: "Fit this glyph" }).click();
  expect(await look()).not.toEqual(shared);
  await page.keyboard.press("0");
  expect(await look()).toEqual(shared);
  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("U+0057");
  expect(await look(), "the font's view after a reload").toEqual(shared);

  await page.setViewportSize({ width: 1200, height: 900 });
  await open("004D", "Bold");
  const narrow = still(await look());
  await open("0057", "Bold");
  expect(still(await look())).toEqual(narrow);
  await shot(page, "18-shared-view-W-bold-1200px.png");

  for (const name of ["Sample Outline", "Sample Marks"]) {
    await page.getByRole("button", { name }).click();
    await expect(page.locator("#glyph-title")).toContainText(name);
    const cells = page.locator("#grid .cell");
    await cells.nth(0).click();
    const own = { ...(await look()), left: 0 };
    for (const n of [1, 7, (await cells.count()) - 1]) {
      await cells.nth(n).click();
      await expect(cells.nth(n)).toHaveClass(/on/);
      expect({ ...(await look()), left: 0 }, `${name} cell ${n}`).toEqual(own);
    }
  }
  expect(errors).toEqual([]);
});

test("tag versions of a glyph, confirm one as final, start again from another, and find it all after a reload", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);
  const title = page.locator("#glyph-title");
  const status = page.locator("#status");
  const confirm = page.locator("#confirm");
  const cell = page.locator('#grid .cell[title="U+0026"]');
  const rows = page.locator("#versions .ver");
  const pick = (name: string | RegExp) => rows.filter({ hasText: name }).click();
  const act = (name: string | RegExp) => page.locator("#versions").getByRole("button", { name, exact: true }).click();
  const saved = (w = "Regular") => JSON.parse(readFileSync(join(KEPT, `0026-${w}.json`), "utf8"));
  const A = AMP.replace("M707 653", "M720 640");
  const B = AMP.replace("M707 653", "M690 660");

  await expect(confirm).toBeDisabled();
  await expect(rows).toHaveText([/Original/, /Current draft.*same as Original/]);
  await dragOn(page, [707, 653], [720, 640]);
  await expect(title).toContainText("draft");
  await expect(status).toContainText("Saved");
  await expect(cell).toHaveClass(/edited/);
  await expect(cell).not.toHaveClass(/confirmed/);
  await expect(rows.last()).toContainText("not in a version yet");

  await tab(page, "Versions");
  await page.locator('[data-k="tag-name"]').fill("a");
  await act("Tag and confirm");
  await expect(status).toContainText("Tagged “a” and confirmed");
  await expect(title).toContainText("confirmed “a”");
  await expect(cell).toHaveClass(/confirmed/);
  await expect(cell).not.toHaveClass(/edited/);
  await expect(confirm).toBeDisabled();
  await expect(confirm).toHaveClass(/done/);
  for (const w of ["Regular", "Bold"]) {
    expect(saved(w).chosen).toBe("a");
    expect(saved(w).tags.map((t: { name: string }) => t.name)).toEqual(["a"]);
    expect(saved(w).original[0].d).toBe(AMP);
  }
  expect(saved().tags[0].strokes[0].d).toBe(A);

  await pick("Original");
  await act("Start again from Original");
  expect(await path(page)).toBe(AMP);
  await expect(title).toContainText("changed since “a” was confirmed");
  await expect(status).toContainText("Saved");
  await expect(cell).toHaveClass(/edited/);
  await expect(cell).toHaveClass(/confirmed/);
  await dragOn(page, [707, 653], [690, 660]);
  await page.locator('[data-k="tag-name"]').fill("b");
  await act("Tag");
  await expect(status).toContainText("Tagged “b”");
  await expect(rows).toHaveText([/Original/, /a.*confirmed/, /^b/, /Current draft.*same as “b”/]);
  expect(saved().chosen).toBe("a");
  expect(saved().tags[0].strokes[0].d).toBe(A);

  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ArrowRight");
  await expect(rows.last()).toContainText("not in a version yet");
  await pick(/^a/);
  page.once("dialog", (d) => {
    expect(d.message()).toContain("in no version yet");
    d.accept("spare");
  });
  await act("Start again from “a”");
  expect(await path(page)).toBe(A);
  await expect(title).toContainText("confirmed “a”");
  await expect(rows).toHaveCount(5);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(rows.last()).toContainText("same as “spare”");
  await page.getByRole("button", { name: "Redo" }).click();

  await pick(/^b/);
  await act("Confirm");
  await expect(status).toContainText("Confirmed “b”");
  await expect(title).toContainText("changed since “b” was confirmed");
  await act("Start again from “b”");
  expect(await path(page)).toBe(B);
  await expect(title).toContainText("confirmed “b”");
  await expect(status).toContainText("Saved");
  await expect(cell).not.toHaveClass(/edited/);

  await page.reload();
  await expect(title).toContainText("confirmed “b”");
  await expect(rows).toHaveText([/Original/, /^a/, /b.*confirmed/, /^spare/, /Current draft.*same as “b”/]);
  await expect(cell).toHaveClass(/confirmed/);
  await expect(cell).not.toHaveClass(/edited/);
  expect(await path(page)).toBe(B);
  await page.locator("#weights").getByRole("button", { name: "Bold" }).click();
  await expect(rows).toHaveText([/Original/, /^a/, /b.*confirmed/, /^spare/, /Current draft.*same as “b”/]);
  await page.locator("#weights").getByRole("button", { name: "Regular" }).click();

  await pick(/^spare/);
  page.once("dialog", (d) => d.accept("left over"));
  await act("Rename");
  await expect(rows.nth(3)).toContainText("left over");
  page.once("dialog", (d) => d.accept());
  await act("Delete");
  await expect(rows).toHaveCount(4);
  await expect(status).toContainText("Deleted the version");
  expect(saved("Bold").tags.map((t: { name: string }) => t.name)).toEqual(["a", "b"]);

  await pick(/^b/);
  await act("Unconfirm");
  await expect(title).toContainText("draft");
  await expect(status).toContainText("no longer confirmed");
  await expect(cell).toHaveClass(/edited/);
  await expect(cell).not.toHaveClass(/confirmed/);
  expect("chosen" in saved()).toBe(false);
  await confirm.click();
  await expect(title).toContainText("confirmed “b”");
  expect(saved().tags).toHaveLength(2);

  await dragOn(page, [450, 219], [450, 230]);
  await expect(title).toContainText("changed since “b” was confirmed");
  await confirm.click();
  await expect(title).toContainText("confirmed “v1”");
  await expect(status).toContainText("Tagged “v1” and confirmed");
  expect(saved().tags.map((t: { name: string }) => t.name)).toEqual(["a", "b", "v1"]);
  expect(saved().tags[1].strokes[0].d).toBe(B);
  expect(saved().original[0].d).toBe(AMP);

  await page.locator('#grid .cell[title="U+0032"]').click();
  await expect(title).toContainText("U+0032");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ArrowUp");
  await expect(status).toContainText("Saved");
  await expect(title).toContainText("draft");
  expect("tags" in JSON.parse(readFileSync(join(KEPT, "0032-Regular.json"), "utf8"))).toBe(false);
  await page.keyboard.press("Escape");
  await shot(page, "19-versions-draft-and-confirmed.png");
  await page.locator("#filters").getByRole("button", { name: "Confirmed" }).click();
  await expect(page.locator("#grid .cell > span").first()).toHaveText("&");
  await expect(page.locator("#grid .cell:not(.confirmed)")).toHaveCount(0);
  await page.locator("#filters").getByRole("button", { name: "Draft" }).click();
  await expect(page.locator("#grid .cell > span").first()).toHaveText("2");
  await expect(page.locator("#grid .cell:not(.edited)")).toHaveCount(0);
  await page.locator("#filters").getByRole("button", { name: "All" }).click();

  const env = { ...process.env, ...ENV };
  const list = JSON.parse(execFileSync("node", ["scripts/confirmed.ts", "sample-lines", "--json"], { env, encoding: "utf8" }));
  expect(list.map((g: { codepoint: string; weight: string; tag: string }) => [g.codepoint, g.weight, g.tag])).toEqual([
    ["0026", "Regular", "v1"],
    ["0026", "Bold", "v1"],
  ]);
  expect(list[0].strokes[0].d).toBe(saved().strokes[0].d);
  expect(list[0].strokes[0].d).toMatch(/^M690 660 .* 450 230 M203 284/);
  expect(list[0].original[0].d).toBe(AMP);
  const text = execFileSync("node", ["scripts/confirmed.ts", "sample-lines"], { env, encoding: "utf8" });
  expect(text).toContain('&  U+0026  Regular  confirmed "v1"');
  expect(text).toContain(`    was  ${AMP}`);
  expect(execFileSync("node", ["scripts/confirmed.ts", "sample-outline"], { env, encoding: "utf8" })).toContain("No confirmed glyphs");

  await cell.click();
  await expect(title).toContainText("U+0026");
  const moved = page.locator("#versions .moved");
  await expect(moved).toHaveCount(0);
  const older = { ...saved(), original: [{ d: "M700 650 L202 278", width: 105 }] };
  expect((await page.request.put("/api/edits/sample-lines/0026-Regular", { data: older })).ok()).toBe(true);
  await page.reload();
  await expect(title).toContainText("confirmed “v1”");
  await expect(moved).toHaveText("The font's drawing changed after this draft began.");
  await dragOn(page, [202, 278], [222, 298]);
  await expect(status).toContainText("Saved");
  expect(saved().original).toEqual(older.original);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(title).toContainText("confirmed “v1”");
  await expect(status).toContainText("Saved");
  expect(errors).toEqual([]);
});

test("pointing at a line shows its angle and size beside the selected one's, without selecting it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);
  const hovered = page.locator("#m-hov div").first();
  const selected = page.locator("#m-sel div").first();
  const mark = page.locator("#canvas path.hover");
  const boxes = async () => ({
    canvas: await page.locator("#canvas").boundingBox(),
    sections: await page.locator("#right section").evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON())),
  });
  const moveTo = async (x: number, y: number) => {
    const p = await client(page, x, y);
    await page.mouse.move(p.x - 30, p.y - 30);
    await page.mouse.move(p.x, p.y);
  };
  const round = (v: number) => `${Math.round(v * 100) / 100}`;

  await expect(hovered).toHaveText("–");
  await expect(selected).toHaveText("–");
  await tab(page, "Ghosts");
  await page.locator("#ghosts").fill("R");
  await clickOn(page, 454.5, 465.5);
  const own = lineAngle({ x: 707, y: 653 }, { x: 202, y: 278 });
  await expect(selected).toHaveText(`& · line · ${round(own)}°`);
  await moveTo(-150, 350);
  await expect(hovered).toHaveText("–");
  const before = await boxes();

  const leg = await ghostLine(page, 0);
  await moveTo(leg.x, leg.y);
  await expect(mark).toHaveCount(1);
  expect(await mark.evaluate((e) => getComputedStyle(e).stroke)).toBe("rgb(224, 138, 0)");
  const turn = angleBetween(own, leg.angle);
  await expect(hovered).toHaveText(`R · line · ${round(leg.angle)}° · ${turn > 0 ? "+" : ""}${round(turn)}° from selected`);
  await expect(page.locator("#m-hov div").nth(1)).toHaveText(/^length [\d.]+ · width \d+$/);
  await expect(page.locator("#m-hov div").nth(2)).toHaveText(`${leg.a.x}, ${leg.a.y} to ${leg.b.x}, ${leg.b.y}`);
  for (const row of await page.locator("#measure div div").all())
    expect(await row.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await expect(page.locator("#canvas text.hv")).toHaveText(`${Math.round(leg.angle * 10) / 10}°`);
  await expect(selected).toHaveText(`& · line · ${round(own)}°`);
  await expect(page.locator("#canvas .segsel")).toHaveCount(1);
  await expect(page.locator("#sel")).toContainText("Straight line");
  await expect(page.locator("#ref")).toContainText("None yet");
  expect(await boxes()).toEqual(before);
  await shot(page, "20-hover-beside-selected.png");

  const [a, b] = segmentNodes(parsePath(AMP)[1] as ReturnType<typeof parsePath>[0], 0);
  const onCurve = pointOnSegment(a, b, 0.5);
  await moveTo(onCurve.x, onCurve.y);
  await expect(hovered).toHaveText(/^& · curve · [\d.]+° end to end$/);
  await expect(page.locator("#m-hov div").nth(2)).toContainText("leaves");
  await expect(hovered).not.toContainText("from selected");
  await expect(page.locator("#canvas .segsel")).toHaveCount(1);
  expect(await boxes()).toEqual(before);

  const from = await client(page, 707, 653);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.move(from.x + 40, from.y + 40);
  await expect(mark).toHaveCount(0);
  await expect(hovered).toHaveText("–");
  await page.mouse.up();
  await page.getByRole("button", { name: "Undo" }).click();

  await moveTo(-150, 350);
  await expect(mark).toHaveCount(0);
  await expect(hovered).toHaveText("–");
  expect(await path(page)).toBe(AMP);
  expect(errors).toEqual([]);
});

test("no orange mark stays behind when the glyph, the zoom, the lines or the ghosts change", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);
  const hovered = page.locator("#m-hov div").first();
  const mark = page.locator("#canvas .hover");
  const refmark = page.locator("#canvas path.refmark");
  const title = page.locator("#glyph-title");
  const moveTo = async (x: number, y: number) => {
    const p = await client(page, x, y);
    await page.mouse.move(p.x - 30, p.y - 30);
    await page.mouse.move(p.x, p.y);
    return p;
  };
  /** Every centre line on the canvas, and how many screen pixels the nearest is from a place in the window. */
  const drawn = () =>
    page.evaluate(() => {
      const svg = document.getElementById("canvas") as unknown as SVGSVGElement;
      const vb = svg.viewBox.baseVal;
      const r = svg.getBoundingClientRect();
      return {
        view: { x: vb.x, y: vb.y, unit: vb.width / r.width, left: r.left, top: r.top },
        lines: [...svg.querySelectorAll("path.cl")].map((q) => ({
          d: q.getAttribute("d") ?? "",
          dx: (q.closest("g.ghost") as SVGGElement | null)?.transform.baseVal.getItem(0).matrix.e ?? 0,
          ghost: Boolean(q.closest("g.ghost")),
        })),
      };
    });
  const pixelsFromInk = async (at: { x: number; y: number }) => {
    const { view, lines } = await drawn();
    const p = { x: view.x + (at.x - view.left) * view.unit, y: view.y + (at.y - view.top) * view.unit };
    const near = lines.map((l) => nearestOnContours(parsePath(l.d), { x: p.x - l.dx, y: p.y })?.dist ?? Number.POSITIVE_INFINITY);
    return Math.min(...near) / view.unit;
  };
  const middle = (d: string) => {
    const [x0, y0, x1, y1] = (d.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number) as [number, number, number, number];
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  };

  await tab(page, "Ghosts");
  await page.locator("#ghosts").fill("R");
  const leg = await ghostLine(page, 0);
  await moveTo(leg.x, leg.y);
  await expect(mark).toHaveCount(1);
  await page.locator('#grid .cell[title="U+0041"]').click();
  await expect(title).toContainText("U+0041");
  await expect(mark).toHaveCount(0);
  await expect(page.locator("#canvas text.hv")).toHaveCount(0);
  await expect(hovered).toHaveText("–");

  const own = (await drawn()).lines.find((l) => !l.ghost) as { d: string };
  const [a, b] = segmentNodes(parsePath(own.d)[0] as ReturnType<typeof parsePath>[0], 0);
  const at = await moveTo(a.x + (b.x - a.x) * 0.2, a.y + (b.y - a.y) * 0.2);
  await expect(mark).toHaveCount(1);
  await expect(hovered).toHaveText(/^A · /);
  for (let i = 0; i < 4; i++) await page.keyboard.press("=");
  expect(await pixelsFromInk(at)).toBeGreaterThan(12);
  await expect(mark).toHaveCount(0);
  await expect(hovered).toHaveText("–");
  await page.keyboard.press("0");

  const from = await client(page, a.x, a.y);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y);
  await page.mouse.move(from.x + 80, from.y);
  await page.mouse.up();
  await expect(mark).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+z");
  expect(await pixelsFromInk({ x: from.x + 80, y: from.y })).toBeGreaterThan(12);
  await expect(mark).toHaveCount(0);
  await expect(hovered).toHaveText("–");

  const ghost = (await drawn()).lines.filter((l) => l.ghost);
  const curve = ghost
    .flatMap((l) =>
      parsePath(l.d).flatMap((c) => Array.from({ length: segmentCount(c) }, (_, i) => ({ ends: segmentNodes(c, i), dx: l.dx }))),
    )
    .find((q) => !isLine(...q.ends)) as { ends: ReturnType<typeof segmentNodes>; dx: number };
  const on = pointOnSegment(...curve.ends, 0.5);
  for (let i = 0; i < 2; i++) await page.keyboard.press("-");
  await clickOn(page, on.x + curve.dx, on.y);
  await expect(page.locator("#ref")).toContainText("from R (curve, where clicked)");
  await expect(refmark).toHaveCount(1);
  const first = middle((await refmark.getAttribute("d")) as string);
  expect(Math.hypot(first.x - curve.dx - on.x, first.y - on.y)).toBeLessThan(1);

  await page.locator('#grid .cell[title="U+0057"]').click();
  await expect(title).toContainText("U+0057");
  const moved = (await drawn()).lines.find((l) => l.ghost) as { dx: number };
  expect(moved.dx).not.toBe(curve.dx);
  await expect(refmark).toHaveCount(1);
  const second = middle((await refmark.getAttribute("d")) as string);
  expect(Math.hypot(second.x - moved.dx - on.x, second.y - on.y)).toBeLessThan(1);

  await page.locator("#ghosts").fill("8");
  await expect(page.locator("#canvas g.ghost")).toHaveCount(1);
  await expect(refmark).toHaveCount(0);
  await expect(page.locator("#ref")).toContainText("from R (curve, where clicked)");

  await page.locator('#grid .cell[title="U+0052"]').click();
  await expect(title).toContainText("U+0052");
  await expect(refmark).toHaveCount(1);
  const third = middle((await refmark.getAttribute("d")) as string);
  expect(Math.hypot(third.x - on.x, third.y - on.y)).toBeLessThan(1);
  await page.locator('#grid .cell[title="U+0041"]').click();
  await expect(title).toContainText("U+0041");
  await expect(refmark).toHaveCount(0);
  await expect(mark).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("two selected points show how far apart they are, and two selected lines can be given one angle", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);
  const rows = page.locator("#m-sel div");
  const pointed = page.locator("#m-hov div");
  const status = page.locator("#status");
  const round = (v: number) => `${Math.round(v * 100) / 100}`;
  const shiftClick = async (x: number, y: number) => {
    await page.keyboard.down("Shift");
    await clickOn(page, x, y);
    await page.keyboard.up("Shift");
  };
  const fits = async () => {
    for (const row of await page.locator("#measure div div").all())
      expect(await row.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  };
  const before = await page.locator("#canvas").boundingBox();

  await clickOn(page, 707, 653);
  await expect(page.locator("#canvas .measure")).toHaveCount(0);
  const far = await client(page, 202, 278);
  await page.mouse.move(far.x - 30, far.y - 30);
  await page.mouse.move(far.x, far.y);
  let g = gap({ x: 707, y: 653 }, { x: 202, y: 278 });
  await expect(page.locator("#canvas circle.hover")).toHaveCount(1);
  await expect(pointed.nth(0)).toHaveText("& · point · 202, 278");
  await expect(pointed.nth(1)).toHaveText(`${round(g.distance)} from selected · angle ${round(g.angle)}°`);
  await expect(pointed.nth(2)).toHaveText("across 505 · up/down 375");

  await shiftClick(202, 278);
  await expect(rows.nth(0)).toHaveText(`2 points · distance ${round(g.distance)} · angle ${round(g.angle)}°`);
  await expect(rows.nth(1)).toHaveText("across 505 · up/down 375");
  await expect(rows.nth(2)).toHaveText("707, 653 to 202, 278");
  await expect(page.locator("#canvas .measure")).toHaveAttribute("d", "M707 653L202 278");
  await fits();
  await shot(page, "21-two-points-distance.png");

  await page.keyboard.press("Escape");
  await expect(page.locator("#canvas .measure")).toHaveCount(0);
  await expect(rows.nth(0)).toHaveText("–");
  await clickOn(page, 707, 653);
  await page.keyboard.press("Shift+ArrowRight");
  await shiftClick(202, 278);
  g = gap({ x: 717, y: 653 }, { x: 202, y: 278 });
  await expect(rows.nth(0)).toHaveText(`2 points · distance ${round(g.distance)} · angle ${round(g.angle)}°`);
  await expect(page.locator("#canvas .measure")).toHaveAttribute("d", "M717 653L202 278");
  await page.keyboard.press("ArrowUp");
  await expect(page.locator("#canvas .measure")).toHaveAttribute("d", "M717 652L202 277");
  await expect(rows.nth(0)).toHaveText(`2 points · distance ${round(g.distance)} · angle ${round(g.angle)}°`);

  await page.locator('[data-k="gap-x"]').fill("-500");
  await page.locator('[data-k="gap-x"]').press("Enter");
  expect(await path(page)).toContain("M717 652 L217 277");
  await expect(rows.nth(1)).toHaveText("across 500 · up/down 375");
  await page.locator('[data-k="gap-y"]').fill("-400");
  await page.locator('[data-k="gap-y"]').press("Enter");
  expect(await path(page)).toContain("M717 652 L217 252");
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Undo" }).click();
  expect(await path(page)).toBe(AMP);

  await page.keyboard.press("ControlOrMeta+a");
  await expect(rows.nth(0)).toHaveText(/^\d+ points$/);
  await expect(rows.nth(1)).toHaveText(/^width [\d.]+ · height [\d.]+$/);
  await expect(page.locator("#canvas .measure")).toHaveCount(0);
  await fits();

  await tab(page, "Glyph");
  await page.getByRole("button", { name: "Paste a path…" }).click();
  await page.locator("#paste-text").fill("M100 700 L180 0 M400 700 L330 0");
  await page.getByRole("button", { name: "Replace the whole glyph" }).click();
  const lines = async () => {
    const [p, q] = parsePath(await path(page));
    return [p, q].map((c) => segmentNodes(c as ReturnType<typeof parsePath>[0], 0));
  };
  const [l0, r0] = [lineAngle({ x: 100, y: 700 }, { x: 180, y: 0 }), lineAngle({ x: 400, y: 700 }, { x: 330, y: 0 })];
  await clickOn(page, 365, 350);
  await shiftClick(140, 350);
  await expect(rows.nth(0)).toHaveText(`right · line · ${round(r0)}° · length ${round(Math.hypot(70, 700))}`);
  await expect(rows.nth(1)).toHaveText(`left · line · ${round(l0)}° · length ${round(Math.hypot(80, 700))}`);
  await expect(rows.nth(2)).toHaveText(`differ by ${round(Math.abs(angleBetween(r0, l0)))}°`);
  await expect(page.locator("#canvas .segsel")).toHaveCount(2);
  await expect(page.locator("#canvas text.t").filter({ hasText: "left" })).toHaveCount(1);
  await expect(page.locator("#canvas text.t").filter({ hasText: "right" })).toHaveCount(1);
  await expect(page.locator("#sel button").filter({ hasText: "angle" })).toHaveText(["Use left's angle", "Use right's angle"]);
  await expect(page.locator('[data-a="pivot-start"]')).toHaveClass(/on/);
  await expect(page.locator('[data-a="pivot1-start"]')).toHaveClass(/on/);
  await fits();
  await shot(page, "22-two-lines-one-angle.png");

  await tab(page, "Selection");
  await page.getByRole("button", { name: "Average" }).click();
  let [left, right] = (await lines()) as [ReturnType<typeof segmentNodes>, ReturnType<typeof segmentNodes>];
  expect(lineAngle(...left)).toBeCloseTo(lineAngle(...right), 1);
  expect(lineAngle(...left)).toBeCloseTo(l0 + angleBetween(l0, r0) / 2, 1);
  expect([left[0].x, left[0].y, right[0].x, right[0].y]).toEqual([100, 700, 400, 700]);
  expect(Math.hypot(left[1].x - 100, left[1].y - 700)).toBeCloseTo(Math.hypot(80, 700), 1);
  await expect(rows.nth(2)).toHaveText("the same angle");
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await path(page)).toBe("M100 700 L180 0 M400 700 L330 0");

  await clickOn(page, 365, 350);
  await shiftClick(140, 350);
  await page.getByLabel("Mirrored").check();
  await expect(rows.nth(2)).toHaveText(`mirrored · differ by ${round(Math.abs(angleGap(r0, l0, true)))}°`);
  await page.getByRole("button", { name: "Use left's angle" }).click();
  [left, right] = (await lines()) as [ReturnType<typeof segmentNodes>, ReturnType<typeof segmentNodes>];
  expect(lineAngle(...left)).toBeCloseTo(l0, 6);
  expect(lineAngle(...right)).toBeCloseTo(180 - l0, 1);
  expect([right[0].x, right[0].y]).toEqual([400, 700]);
  await expect(rows.nth(2)).toHaveText("mirrored · the same angle");
  await page.getByRole("button", { name: "Undo" }).click();

  await clickOn(page, 365, 350);
  await page.keyboard.press("l");
  await shiftClick(140, 350);
  await page.getByLabel("Mirrored").uncheck();
  await expect(page.getByRole("button", { name: "Use left's angle" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Average" })).toBeDisabled();
  await expect(page.locator("#sel")).toContainText("The right line is locked at both ends");
  await page.getByRole("button", { name: "Use right's angle" }).click();
  [left, right] = (await lines()) as [ReturnType<typeof segmentNodes>, ReturnType<typeof segmentNodes>];
  expect(lineAngle(...left)).toBeCloseTo(r0, 1);
  expect([right[0].x, right[0].y, right[1].x, right[1].y]).toEqual([400, 700, 330, 0]);
  await expect(status).not.toContainText("locked");
  expect(await page.locator("#canvas").boundingBox()).toEqual(before);
  expect(errors).toEqual([]);
});

test("step through a glyph and its ghosts with [ and ], by button and by double-click; in a text box the keys only type", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);
  const title = page.locator("#glyph-title");
  const ghosts = page.locator("#canvas text.gh");
  const set = page.locator("#set button");
  const places = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("#canvas g.ghost")].map((g) => (g as SVGGElement).transform.baseVal.getItem(0).matrix.e),
    );
  const width = () => page.evaluate(() => (document.getElementById("canvas") as unknown as SVGSVGElement).viewBox.baseVal.width);
  const stage = await page.locator("#canvas").boundingBox();

  await page.locator('#grid .cell[title="U+0051"]').click();
  await expect(title).toContainText("U+0051");
  await expect(page.locator("#ghosts")).toHaveValue("8PR");
  await expect(ghosts).toHaveText(["8", "P", "R"]);
  await expect(set).toHaveText(["Q", "8", "P", "R"]);
  await expect(page.locator("#set button.on")).toHaveText("Q");
  for (let i = 0; i < 3; i++) await page.keyboard.press("-");
  const zoomed = await width();

  await page.keyboard.press("]");
  await expect(title).toContainText("U+0038");
  await expect(ghosts).toHaveText(["Q", "P", "R"]);
  await expect(page.locator("#set button.on")).toHaveText("8");
  await expect(page.locator("#ghosts")).toHaveValue("8PR");
  expect(await width()).toBe(zoomed);
  const beside = await places();
  expect(beside).toEqual([...beside].sort((a, b) => a - b));

  await page.keyboard.press("]");
  await expect(title).toContainText("U+0050");
  await expect(ghosts).toHaveText(["Q", "8", "R"]);
  const drawn = await path(page);
  const first = (parsePath(drawn)[0] as ReturnType<typeof parsePath>[0]).nodes[0] as { x: number; y: number };
  await dragOn(page, [first.x, first.y], [first.x + 40, first.y]);
  const edited = await path(page);
  expect(edited).not.toBe(drawn);
  await expect(page.locator("#canvas .segsel, #canvas .pt.sel")).not.toHaveCount(0);

  await page.keyboard.press("]");
  await expect(title).toContainText("U+0052");
  await expect(ghosts).toHaveText(["Q", "8", "P"]);
  await expect(page.locator("#canvas .pt.sel")).toHaveCount(0);
  await expect(page.locator("#canvas .hover")).toHaveCount(0);
  const saved = JSON.parse(readFileSync(join(KEPT, "0050-Regular.json"), "utf8"));
  expect(saved.strokes[0].d).toBe(edited);
  expect(await page.locator("#canvas g.ghost").nth(2).locator("path.cl").first().getAttribute("d")).toBe(edited);
  expect(await width()).toBe(zoomed);

  await page.keyboard.press("]");
  await expect(title).toContainText("U+0051");
  await expect(ghosts).toHaveText(["8", "P", "R"]);
  await page.keyboard.press("[");
  await expect(title).toContainText("U+0052");
  await shot(page, "23-step-through-the-set.png");

  await set.filter({ hasText: "P" }).click();
  await expect(title).toContainText("U+0050");
  expect(await path(page)).toBe(edited);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await path(page)).toBe(drawn);

  await expect(ghosts).toHaveText(["Q", "8", "R"]);
  const tick = await ghostLine(page, 0);
  const at = await client(page, tick.x, tick.y);
  await page.mouse.dblclick(at.x, at.y);
  await expect(title).toContainText("U+0051");
  await expect(page.locator("#ref")).toContainText("None yet");
  await expect(page.locator("#ghosts")).toHaveValue("8PR");

  const typed = async (box: ReturnType<Page["locator"]>, text: string) => {
    await box.click();
    await box.fill("");
    await page.keyboard.type(text);
    await expect(box).toHaveValue(text);
  };
  const unchanged = async (code: string) => {
    await expect(title).toContainText(`U+${code}`);
    await expect(title).toContainText("Sample Lines Regular");
    await expect(page.locator("#tool-select")).toHaveClass(/on/);
    await expect(page.locator("#view-fill")).toHaveClass(/on/);
    await expect(page.locator("#view-snap")).toHaveClass(/on/);
    expect(await width()).toBe(zoomed);
  };
  await tab(page, "Ghosts");
  await typed(page.locator("#ghosts"), "[A]vpfbswl0");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Backspace");
  await expect(page.locator("#ghosts")).toHaveValue("[A]vpfbsw0");
  await unchanged("0051");
  await typed(page.locator("#ghosts"), "[A]");
  await unchanged("0051");
  await expect(set).toHaveText(["Q", "[", "A", "]"]);
  await typed(page.locator("#preview-text"), "[A] vpfbswl0");
  await unchanged("0051");
  await tab(page, "Versions");
  await typed(page.locator('[data-k="tag-name"]'), "v[1]");
  await unchanged("0051");
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await page.keyboard.press("]");
  await expect(title).toContainText("U+005B");

  await typed(page.locator("#search"), "[A]");
  await unchanged("005B");
  await page.keyboard.press("Escape");
  await page.keyboard.press("[");
  await expect(title).toContainText("U+0051");
  expect(await page.locator("#canvas").boundingBox()).toEqual(stage);
  expect(errors).toEqual([]);
});

test("rulers along the top and the left follow the view, the pointer, the selection and the font's guides", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);
  const box = (await page.locator("#canvas").boundingBox()) as { x: number; y: number; width: number; height: number };
  const marks = (cls: string) =>
    page.locator(`#canvas text.${cls}`).evaluateAll((all) =>
      all.map((t) => {
        const r = t.getBoundingClientRect();
        return { value: Number(t.textContent), x: r.left, y: r.bottom };
      }),
    );
  const check = async (want?: number) => {
    const u = await page.evaluate(() => {
      const svg = document.getElementById("canvas") as unknown as SVGSVGElement;
      return svg.viewBox.baseVal.width / svg.getBoundingClientRect().width;
    });
    const step = [1, 5, 10, 50, 100, 500, 1000].find((s) => s / u >= 44) as number;
    if (want) expect(step).toBe(want);
    const [top, left] = [await marks("rt"), await marks("rl")];
    expect(top.length).toBeGreaterThan(3);
    expect(left.length).toBeGreaterThan(3);
    for (const [list, axis] of [
      [top, "x"],
      [left, "y"],
    ] as const) {
      list.forEach((m, i) => {
        expect(Math.abs(m.value % step)).toBe(0);
        if (i) expect(m.value - (list[i - 1]?.value as number)).toBe(step);
      });
      for (const m of list) {
        const at = await client(page, axis === "x" ? m.value : 0, axis === "y" ? m.value : 0);
        expect(Math.abs(m[axis] - at[axis]), `${axis} ${m.value}`).toBeLessThan(6);
        expect(axis === "x" ? m.y : m.x).toBeLessThan((axis === "x" ? box.y : box.x) + 31);
      }
      const gaps = list.slice(1).map((m, i) => Math.abs(m[axis] - (list[i]?.[axis] as number)));
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(43.5);
      expect(Math.max(...gaps)).toBeLessThan(221);
    }
    return step;
  };
  await check(100);
  const before = await marks("rt");
  await page.keyboard.press("=");
  await page.keyboard.press("=");
  await check(50);
  expect((await marks("rt")).map((m) => m.value)).not.toEqual(before.map((m) => m.value));
  for (let i = 0; i < 9; i++) await page.keyboard.press("=");
  expect(await check()).toBeLessThanOrEqual(10);
  await page.keyboard.press("0");
  await check(100);
  await page.keyboard.down("Space");
  await page.mouse.move(box.x + 600, box.y + 500);
  await page.mouse.down();
  await page.mouse.move(box.x + 533, box.y + 441);
  await page.mouse.up();
  await page.keyboard.up("Space");
  await check(100);

  const over = await client(page, 300, 400);
  await page.mouse.move(over.x, over.y);
  const marker = (id: string, k: string) => page.locator(`#canvas #${id}`).evaluate((e, a) => Number(e.getAttribute(a)), k);
  await expect(page.locator("#canvas #ruler-px")).toHaveAttribute("visibility", "visible");
  expect(await marker("ruler-px", "x1")).toBeCloseTo(300, 0);
  expect(await marker("ruler-py", "y1")).toBeCloseTo(400, 0);
  const px = (await page.locator("#canvas #ruler-px").boundingBox()) as { x: number; y: number; height: number };
  expect(Math.abs(px.x - over.x)).toBeLessThan(1.5);
  expect(Math.abs(px.y - box.y)).toBeLessThan(1.5);
  expect(Math.abs(px.height - 18)).toBeLessThan(2.5);
  await page.mouse.move(box.x + 300, box.y + 9);
  await expect(page.locator("#canvas .hover")).toHaveCount(0);
  await page.mouse.move(box.x - 40, box.y + 300);
  await expect(page.locator("#canvas #ruler-px")).toHaveAttribute("visibility", "hidden");

  await expect(page.locator("#canvas .rsel")).toHaveCount(0);
  await clickOn(page, 202, 278);
  await page.keyboard.down("Shift");
  await clickOn(page, 707, 653);
  await page.keyboard.up("Shift");
  const bands = await page
    .locator("#canvas .rsel")
    .evaluateAll((all) => all.map((r) => ["x", "y", "width", "height"].map((k) => Number(r.getAttribute(k)))));
  expect(bands).toHaveLength(2);
  const u = (bands[0]?.[3] as number) / 18;
  expect(bands[0]?.[0]).toBeCloseTo(202 - u, 3);
  expect(bands[0]?.[2]).toBeCloseTo(505 + 2 * u, 3);
  expect(bands[1]?.[1]).toBeCloseTo(278 - u, 3);
  expect(bands[1]?.[3]).toBeCloseTo(375 + 2 * u, 3);
  await page.keyboard.press("ArrowRight");
  expect(await page.locator("#canvas .rsel").first().getAttribute("x")).toBe(`${203 - u}`);

  const guides = await page.locator("#canvas line.guide").evaluateAll((all) => all.map((l) => Number(l.getAttribute("y1"))));
  expect(await page.locator("#canvas line.rg").evaluateAll((all) => all.map((l) => Number(l.getAttribute("y1"))))).toEqual(guides);
  expect(await page.locator("#canvas text.rg").allTextContents()).toEqual(["0", "68", "350", "625", "700"]);
  await shot(page, "31-rulers.png");

  const title = (await page.locator("#glyph-title").boundingBox()) as { x: number; y: number };
  expect(title.y).toBeGreaterThanOrEqual(box.y + 18);
  expect(title.x).toBeGreaterThanOrEqual(box.x + 30);
  await page.getByText("More options").click();
  await expect(page.locator("#view-rulers")).toHaveClass(/on/);
  await page.locator("#view-rulers").click();
  await expect(page.locator("#canvas .rulers")).toHaveCount(0);
  expect(await page.locator("#canvas").boundingBox()).toEqual(box);
  expect(await page.locator("#glyph-title").boundingBox()).toEqual(title);
  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("U+0026");
  await expect(page.locator("#canvas .rulers")).toHaveCount(0);
  await page.getByText("More options").click();
  await page.locator("#view-rulers").click();
  await expect(page.locator("#canvas .rulers")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("guides: out of a ruler or by value, moved, locked, snapped to, lined up with, and kept", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);
  const box = (await page.locator("#canvas").boundingBox()) as { x: number; y: number; width: number; height: number };
  const lines = () =>
    page
      .locator("#canvas line.og")
      .evaluateAll((all) =>
        all.map((l) => (l.getAttribute("y1") === l.getAttribute("y2") ? `y ${l.getAttribute("y1")}` : `x ${l.getAttribute("x1")}`)),
      );
  const list = page.locator("#guide-list button");
  const status = page.locator("#status");
  const kept = () => JSON.parse(readFileSync(join(folder("sample-lines"), "guides.json"), "utf8"));
  expect(existsSync(join(folder("sample-lines"), "guides.json"))).toBe(false);
  await tab(page, "Guides");
  await expect(page.locator("#guide-align")).toBeDisabled();
  expect(await lines()).toEqual([]);

  await page.locator("#guide-new").fill("300.5");
  await page.getByRole("button", { name: "Add level" }).click();
  expect(await lines()).toEqual(["y 300.5"]);
  await expect(list).toHaveText(["level 300.5 · all glyphs"]);
  await expect(page.locator("#guide-list button.on")).toHaveCount(1);
  await expect(page.locator("#canvas text.ro")).toHaveText(["300.5"]);
  await expect(page.locator("#guide-at")).toHaveValue("300.5");

  await dragOn(page, [202, 278], [220, 303]);
  expect(await path(page)).toContain("L220 300.5 C");
  await expect(status).toContainText("Saved");
  await page.keyboard.press("Meta+z");
  expect(await path(page)).toBe(AMP);
  await page.keyboard.press("Escape");
  const from = await client(page, 202, 278);
  const to = await client(page, 220, 303);
  await page.keyboard.down("Alt");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  expect(await path(page)).not.toContain(" 300.5 C");
  await page.keyboard.press("Meta+z");
  await page.keyboard.press("Escape");
  await dragOn(page, [202, 278], [220, 320]);
  expect(await path(page)).toContain("L220 320 C");
  await page.keyboard.press("Meta+z");
  expect(await path(page)).toBe(AMP);

  await page.keyboard.press("Escape");
  await clickOn(page, 202, 278);
  await page.keyboard.down("Shift");
  await clickOn(page, 707, 653);
  await page.keyboard.up("Shift");
  await page.locator("#guide-list button").first().click();
  await expect(page.locator("#guide-align")).toBeEnabled();
  await page.locator("#guide-align").click();
  expect(await path(page)).toMatch(/^M707 300\.5 H202 C76 204\.5 /);
  await page.keyboard.press("Meta+z");
  expect(await path(page)).toBe(AMP);
  await page.keyboard.press("Escape");
  await clickOn(page, 707, 653);
  await page.locator("#guide-align").click();
  expect(await path(page)).toMatch(/^M707 632 L202 278 C/);
  await page.keyboard.press("Meta+z");
  await page.keyboard.press("Escape");

  await list.first().click();
  await page.locator("#guide-at").fill("130");
  await page.locator("#guide-at").press("Enter");
  expect(await lines()).toEqual(["y 130"]);
  const grab = async (x: number, y: number, tx: number, ty: number) => {
    const a = await client(page, x, y);
    const b = await client(page, tx, ty);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2);
    await page.mouse.move(b.x, b.y);
    await page.mouse.up();
  };
  await grab(560, 130, 560, 164.2);
  expect(await lines()).toEqual(["y 164"]);
  await expect(list).toHaveText(["level 164 · all glyphs"]);
  await page.keyboard.press("l");
  await expect(list).toHaveText(["level 164 · all glyphs · locked"]);
  await expect(page.locator("#canvas text.og")).toHaveText("164 · locked");
  await expect(page.locator("#guide-lock")).toHaveText("Unlock guide");
  await grab(560, 164, 560, 240);
  expect(await lines()).toEqual(["y 164"]);
  await expect(page.locator("#notice")).toContainText("This guide is locked");
  await page.keyboard.press("Delete");
  expect(await lines()).toEqual(["y 164"]);
  await expect(page.locator("#guide-delete")).toBeDisabled();
  await expect(page.locator("#guide-at")).toBeDisabled();

  const level = await client(page, 0, 120);
  await page.mouse.move(box.x + 420, box.y + 9);
  await page.mouse.down();
  await page.mouse.move(box.x + 420, box.y + 60);
  await page.mouse.move(box.x + 420, level.y);
  await page.mouse.up();
  expect(await lines()).toEqual(["y 164", "y 120"]);
  const upright = await client(page, 450, 0);
  await page.mouse.move(box.x + 15, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 300);
  await page.mouse.move(upright.x, box.y + 300);
  await page.mouse.up();
  expect(await lines()).toEqual(["y 164", "y 120", "x 450"]);
  await expect(list).toHaveText(["level 164 · all glyphs · locked", "level 120 · all glyphs", "upright 450 · all glyphs"]);
  await expect(page.locator("#guide-list button.on")).toHaveText("upright 450 · all glyphs");
  await expect(page.locator("#canvas text.ro")).toHaveText(["164", "120", "450"]);
  await shot(page, "32-guides.png");

  await dragOn(page, [450, 219], [447, 230]);
  expect(await path(page)).toContain(" 450 230 M203 284");
  await page.keyboard.press("Meta+z");
  await page.keyboard.press("Escape");

  const six = await client(page, 600, 0);
  await page.mouse.dblclick(six.x, box.y + 9);
  expect(await lines()).toEqual(["y 164", "y 120", "x 450", "x 600"]);
  const left = await client(page, 600, 500);
  await page.mouse.move(left.x, left.y);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, left.y);
  await page.mouse.move(box.x + 12, left.y);
  await page.mouse.up();
  expect(await lines()).toEqual(["y 164", "y 120", "x 450"]);

  await list.nth(1).click();
  await page.locator("#guide-scope").click();
  await expect(list.nth(1)).toHaveText("level 120 · only &");
  await page.locator('#grid .cell[title="U+0052"]').click();
  await expect(page.locator("#glyph-title")).toContainText("U+0052");
  expect(await lines()).toEqual(["y 164", "x 450"]);
  await page.locator('#grid .cell[title="U+0026"]').click();
  await expect(page.locator("#glyph-title")).toContainText("U+0026");
  expect(await lines()).toEqual(["y 164", "y 120", "x 450"]);
  await expect
    .poll(() =>
      kept().guides.map((g: { axis: string; at: number; locked: boolean; glyph: string | null }) => [g.axis, g.at, g.locked, g.glyph]),
    )
    .toEqual([
      ["y", 164, true, null],
      ["y", 120, false, "0026"],
      ["x", 450, false, null],
    ]);
  expect(kept().format).toBe("moji-editor/guides/1");
  expect(readFileSync(join(folder("sample-lines"), "guides.json"), "utf8").match(/^ {4}\{"id":.*\}/gm)).toHaveLength(3);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("guides")))).toEqual([]);

  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("U+0026");
  expect(await lines()).toEqual(["y 164", "y 120", "x 450"]);
  await expect(list).toHaveText(["level 164 · all glyphs · locked", "level 120 · only &", "upright 450 · all glyphs"]);
  await page.locator("#guides-show").click();
  expect(await lines()).toEqual([]);
  await expect(page.locator("#canvas text.ro")).toHaveCount(0);
  await dragOn(page, [450, 219], [447, 230]);
  expect(await path(page)).toContain(" 447 230 M203 284");
  await page.locator("#guides-show").click();
  expect(await lines()).toEqual(["y 164", "y 120", "x 450"]);
  expect(await page.locator("#canvas").boundingBox()).toEqual(box);
  expect(errors).toEqual([]);
});

test("a ghost drawn behind sits by a stated rule, the same whichever glyph of the set is being edited", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/#sample-lines/Regular/0047");
  const title = page.locator("#glyph-title");
  await expect(title).toContainText("U+0047");
  await tab(page, "Ghosts");
  await page.locator("#ghosts").fill("8");
  await page.keyboard.press("Escape");
  const align = page.locator("#ghost-align button");
  await expect(align).toHaveText(["Left", "Centre", "Right"]);
  await expect(page.locator("#ghost-align button:disabled")).toHaveCount(3);
  const glyphs = await page.evaluate(async () => {
    const f = await (await fetch("/api/fonts/sample-lines")).json();
    return { G: f.glyphs.Regular["0047"], 8: f.glyphs.Regular["0038"] };
  });
  type Across = { x0: number; x1: number };
  const ink: Record<string, Across> = {
    G: docBounds(docFromGlyph(glyphs.G as GlyphData)) as Across,
    8: docBounds(docFromGlyph(glyphs[8] as GlyphData)) as Across,
  };
  const at = { Left: (b: Across) => b.x0, Centre: (b: Across) => (b.x0 + b.x1) / 2, Right: (b: Across) => b.x1 };
  const placed = () =>
    page.evaluate(() => {
      const g = document.querySelector("#canvas g.ghost") as SVGGElement;
      const m = g.transform.baseVal.getItem(0).matrix;
      const metric = [...document.querySelectorAll("#canvas line.metric")].map((l) => Number(l.getAttribute("x1")));
      return { dx: m.e, dy: m.f, left: metric[0] as number, right: metric[1] as number };
    });
  const [g, e] = [ink.G as Across, ink[8] as Across];
  expect(Math.abs(g.x0 - e.x0)).toBeGreaterThan(1);
  expect(Math.abs(g.x1 - e.x1)).toBeGreaterThan(1);

  const beside = await placed();
  expect(beside.dx).toBeCloseTo(beside.right + (glyphs[8] as GlyphData).sides[0] - e.x0, 1);

  await page.getByRole("button", { name: "Behind" }).click();
  await expect(page.locator("#ghost-align button.on")).toHaveText("Left");
  await expect(page.locator("#ghost-align button:disabled")).toHaveCount(0);
  for (const rule of ["Left", "Centre", "Right"] as const) {
    await align.filter({ hasText: rule }).click();
    await expect(page.locator("#ghost-align button.on")).toHaveText(rule);
    let held: { edge: number; left: number } | null = null;
    for (const [live, ghost, cp] of [
      ["G", "8", "0047"],
      ["8", "G", "0038"],
      ["G", "8", "0047"],
    ] as const) {
      await expect(title).toContainText(`U+${cp}`);
      await expect(page.locator("#canvas g.ghost")).toHaveCount(1);
      const now = await placed();
      const off = at[rule](ink[ghost] as Across) + now.dx - at[rule](ink[live] as Across);
      expect(Math.abs(off), `${rule}: ${ghost} behind ${live}`).toBeLessThan(0.5);
      expect(now.dy).toBe(0);
      const seen = {
        edge: (await client(page, at[rule](ink[live] as Across), 0)).x,
        left: (await client(page, now.left, 0)).x,
      };
      if (held) {
        expect(Math.abs(seen.edge - held.edge), `${rule}: the ink edge stays put on screen at ${live}`).toBeLessThan(0.5);
        if (rule === "Left") expect(Math.abs(seen.left - held.left)).toBeGreaterThan(2);
      }
      held = seen;
      if (rule === "Left" && cp === "0047") await shot(page, "25-ghost-behind-left-G.png");
      if (rule === "Left" && cp === "0038") await shot(page, "26-ghost-behind-left-8.png");
      await page.keyboard.press("]");
    }
    await page.keyboard.press("[");
    await expect(title).toContainText("U+0047");
  }

  const shift = (await placed()).dx;
  const eight = parsePath((glyphs[8] as GlyphData).strokes?.[0]?.d as string)[0]?.nodes[0] as { x: number; y: number };
  const over = await client(page, eight.x + shift, eight.y);
  await page.mouse.move(over.x, over.y);
  await expect(page.locator("#m-hov")).toContainText(`8 · point · ${eight.x}, ${eight.y} · shown shifted by ${shift}`);

  await expect.poll(() => JSON.parse(readFileSync(join(folder("sample-lines"), "font.json"), "utf8")).ghostInk).toBe("right");
  expect(JSON.parse(readFileSync(join(folder("sample-lines"), "font.json"), "utf8")).references).toBe("8");
  await page.reload();
  await expect(title).toContainText("U+0047");
  await expect(page.locator("#ghost-align button.on")).toHaveText("Right");
  await expect(page.locator("#ghosts")).toHaveValue("8");
  expect(errors).toEqual([]);
});

test("the other weight: shown over or beside, said when the two are out of step, and confirmed together or alone", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/#sample-lines/Regular/0045");
  const title = page.locator("#glyph-title");
  const status = page.locator("#status");
  const line = page.locator("#versions .wline").first();
  const where = page.locator("#versions .wline.where");
  const ask = page.locator("#ask");
  const cell = (cp: string) => page.locator(`#grid .cell[title="U+${cp}"]`);
  const file = (cp: string, w: string) => JSON.parse(readFileSync(join(KEPT, `${cp}-${w}.json`), "utf8"));
  const glyphs = await page.evaluate(async () => {
    const f = await (await fetch("/api/fonts/sample-lines")).json();
    return { E: [f.glyphs.Regular["0045"], f.glyphs.Bold["0045"]], P: [f.glyphs.Regular["0050"], f.glyphs.Bold["0050"]] };
  });
  const [regularE, boldE] = glyphs.E as [GlyphData, GlyphData];
  const widths = [regularE.strokes?.[0]?.width, boldE.strokes?.[0]?.width];
  expect(widths[0]).not.toBe(widths[1]);

  await expect(title).toContainText("U+0045");
  await expect(page.locator("#linked")).toBeChecked();
  await expect(line).toHaveText("Weights in step. Same lines in both.");
  await page.locator("#linked").uncheck();
  await expect(line).toHaveText("Weights in step.");
  await tab(page, "Versions");
  await expect(page.locator("#versions").getByRole("button", { name: "Copy these lines to Bold" })).toBeDisabled();
  await expect(page.locator("#filters").getByRole("button", { name: "Differ" })).toBeVisible();

  await dragOn(page, [470, 350], [430, 350]);
  await expect(status).toContainText("Saved");
  expect(await path(page)).toContain("M70 350 H430");
  expect(existsSync(join(KEPT, "0045-Bold.json"))).toBe(false);
  await expect(title).toContainText("weights differ");
  await expect(line).toHaveText("Regular changed, Bold has no draft.");
  await expect(where).toHaveText("line 1, point 6 is 40 away (-40 across, 0 down)");
  for (const row of [line, where]) expect(await row.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await expect(line).toHaveClass(/apart/);
  await expect(cell("0045")).toHaveClass(/differ/);
  await page.locator("#filters").getByRole("button", { name: "Differ" }).click();
  await expect(page.locator("#grid .cell > span").first()).toHaveText("E");
  await expect(page.locator('#grid .cell:not([data-key="0045"])')).toHaveCount(0);
  await page.locator("#filters").getByRole("button", { name: "All" }).click();

  const other = page.locator("#other button");
  await expect(other).toHaveText(["Over", "Beside"]);
  await expect(page.locator("#canvas g.other")).toHaveCount(0);
  await other.filter({ hasText: "Over" }).click();
  await expect(page.locator("#other button.on")).toHaveText("Over");
  await expect(page.locator("#canvas text.ow")).toHaveText("Bold over Regular");
  await expect(page.locator("#canvas g.other path.cl")).toHaveCount(1);
  await expect(page.locator("#ghost-align button:disabled")).toHaveCount(0);
  const placed = () =>
    page.evaluate(() => {
      const g = document.querySelector("#canvas g.other") as SVGGElement;
      return {
        dx: g.transform.baseVal.getItem(0).matrix.e,
        d: (document.querySelector("#canvas g.other path.cl") as Element).getAttribute("d"),
      };
    });
  const ink = [docBounds(docFromEdit(file("0045", "Regular"))), docBounds(docFromGlyph(boldE))] as { x0: number; x1: number }[];
  const over = await placed();
  expect(Math.abs((ink[1]?.x0 as number) + over.dx - (ink[0]?.x0 as number))).toBeLessThan(0.5);
  expect(over.dx).toBeGreaterThan(20);
  const bar = parsePath(over.d as string)[1]?.nodes as { x: number; y: number }[];
  expect(bar[1]?.x).toBe(470);
  const at = await client(page, 455 + over.dx, bar[1]?.y as number);
  await page.mouse.move(at.x, at.y);
  await expect(page.locator("#m-hov div").first()).toContainText("E Bold · line");
  await expect(page.locator("#m-hov div").nth(1)).toContainText(`width ${widths[1]} · shown shifted by ${over.dx}`);
  await expect(page.locator("#canvas .hover")).toHaveCount(1);
  await shot(page, "27-other-weight-over.png");

  await other.filter({ hasText: "Beside" }).click();
  await expect(page.locator("#canvas text.ow")).toContainText("Bold · advance");
  expect((await placed()).dx).toBeGreaterThan(600);
  await shot(page, "28-other-weight-beside.png");
  await page.reload();
  await expect(title).toContainText("U+0045");
  await expect(page.locator("#other button.on")).toHaveText("Beside");
  await page.keyboard.press("w");
  await expect(title).toContainText("Sample Lines Bold");
  await expect(page.locator("#canvas text.ow")).toContainText("Regular · advance");
  await expect(line).toContainText("Regular changed, Bold did not");
  await page.keyboard.press("w");
  await expect(title).toContainText("Sample Lines Regular");
  await page.locator("#other button.on").click();
  await expect(page.locator("#canvas g.other")).toHaveCount(0);

  await page.locator("#confirm").click();
  await expect(ask).toBeVisible();
  await expect(page.locator("#ask-text")).toContainText("Confirm Regular only, or both weights, as “v1”?");
  await expect(page.locator("#ask-text")).toContainText("Both copies these lines to Bold first");
  await expect(page.locator("#ask-buttons button")).toHaveText(["Both", "Regular only", "Cancel"]);
  await shot(page, "29-confirm-one-weight-or-both.png");
  await page.keyboard.press("w");
  await expect(title).toContainText("Sample Lines Regular");
  await page.keyboard.press("Escape");
  await expect(ask).toBeHidden();
  expect(file("0045", "Regular").chosen).toBeUndefined();
  await page.locator("#confirm").click();
  await page.locator("#ask-buttons").getByRole("button", { name: "Both" }).click();
  await expect(status).toContainText("Confirmed “v1” in Regular and Bold");
  const both = [file("0045", "Regular"), file("0045", "Bold")];
  for (const f of both) {
    expect(f.chosen).toBe("v1");
    expect(f.tags).toHaveLength(1);
    expect(f.tags[0].strokes[0].d).toBe(both[0].tags[0].strokes[0].d);
    expect(f.strokes[0].d).toContain("M70 350 H430");
  }
  expect(both.map((f) => f.tags[0].strokes[0].width)).toEqual(widths);
  expect(both[1].original[0].d).toBe(boldE.strokes?.[0]?.d);
  await expect(line).toHaveText("Weights in step.");
  await expect(where).toHaveText("");
  await expect(title).not.toContainText("weights differ");
  await expect(cell("0045")).toHaveClass(/confirmed/);
  await expect(cell("0045")).not.toHaveClass(/differ|half/);

  await cell("0046").click();
  await expect(title).toContainText("U+0046");
  await page.locator("#linked").uncheck();
  await dragOn(page, [420, 350], [390, 350]);
  await expect(status).toContainText("Saved");
  await page.locator('[data-k="tag-name"]').fill("short bar");
  await page.locator("#versions").getByRole("button", { name: "Tag and confirm", exact: true }).click();
  await expect(page.locator("#ask-text")).toContainText("as “short bar”?");
  await page.locator("#ask-buttons").getByRole("button", { name: "Regular only" }).click();
  await expect(status).toContainText("Tagged “short bar” and confirmed");
  expect(file("0046", "Regular").chosen).toBe("short bar");
  expect(existsSync(join(KEPT, "0046-Bold.json"))).toBe(false);
  await expect(cell("0046")).toHaveClass(/confirmed/);
  await expect(cell("0046")).toHaveClass(/half/);
  await expect(cell("0046")).toHaveClass(/differ/);
  await shot(page, "30-weights-differ-and-half-confirmed.png");

  const env = { ...process.env, ...ENV };
  const list = JSON.parse(execFileSync("node", ["scripts/confirmed.ts", "sample-lines", "--json"], { env, encoding: "utf8" }));
  const of = (cp: string, w: string) => list.find((g: { codepoint: string; weight: string }) => g.codepoint === cp && g.weight === w);
  expect(of("0045", "Regular").otherWeights).toEqual([]);
  expect(of("0045", "Bold").otherWeights).toEqual([]);
  expect(of("0046", "Regular").otherWeights).toEqual([{ weight: "Bold", draft: "none" }]);
  const text = execFileSync("node", ["scripts/confirmed.ts", "sample-lines"], { env, encoding: "utf8" });
  expect(text.match(/not confirmed/g)).toHaveLength(1);
  expect(text.slice(text.indexOf("F  U+0046"))).toContain("  Bold: not confirmed (draft: none)");

  const [regularP, boldP] = (glyphs.P as [GlyphData, GlyphData]).map((g) => g.strokes?.[0]?.d as string);
  expect(regularP).not.toBe(boldP);
  await cell("0050").click();
  await expect(title).toContainText("U+0050");
  await expect(page.locator("#linked")).not.toBeChecked();
  await expect(line).toHaveText("Weights in step. Bold has its own drawing for this glyph.");
  await expect(page.locator("#versions").getByRole("button", { name: /Copy these lines/ })).toHaveCount(0);
  await page.locator("#versions").getByRole("button", { name: "Show other weight" }).click();
  await expect(page.locator("#other button.on")).toHaveText("Over");
  await expect(page.locator("#canvas g.other path.cl")).toHaveCount(1);
  const copy = page.locator("#versions").getByRole("button", { name: "Copy lines anyway…" });
  await copy.click();
  await expect(page.locator("#ask-text")).toContainText("Bold has its own drawing for this glyph. Replace its centre lines");
  await page.locator("#ask-buttons").getByRole("button", { name: "Cancel" }).click();
  await expect(ask).toBeHidden();
  await page.keyboard.press("w");
  expect(await path(page)).toBe(boldP);
  await page.keyboard.press("w");
  await copy.click();
  await page.locator("#ask-buttons").getByRole("button", { name: "Replace Bold's lines" }).click();
  await expect(status).toContainText("Saved");
  await expect(line).toContainText("Regular did not");
  await page.keyboard.press("w");
  expect(await path(page)).toBe(regularP);
  expect(file("0050", "Bold").strokes[0].width).toBe((glyphs.P as [GlyphData, GlyphData])[1].strokes?.[0]?.width);
  await page.keyboard.press("Meta+z");
  expect(await path(page)).toBe(boldP);
  expect(errors).toEqual([]);
});

test("a Bold glyph is drawn as the build makes it: on Regular's heights, with points where the pointer puts them", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/#sample-lines/Bold/0047");
  const title = page.locator("#glyph-title");
  await expect(title).toContainText("U+0047");
  await expect(title).toContainText("Sample Lines Bold");
  const fitOnPage = async () => {
    const t = await page.locator("#canvas > g:not(.ghost):has(> path.ink)").getAttribute("transform");
    const m = (t ?? "").match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number) as number[];
    return { sy: m[3] as number, ty: m[5] as number };
  };
  const centre = async () => parsePath((await page.locator("#canvas > path.cl").first().getAttribute("d")) as string);
  const near = (a: ReturnType<typeof parsePath>, b: ReturnType<typeof parsePath>) => {
    const flat = (cs: ReturnType<typeof parsePath>) => cs.flatMap((c) => c.nodes.flatMap((n) => [n.x, n.y, n.in?.y ?? 0, n.out?.y ?? 0]));
    expect(flat(a).length).toBe(flat(b).length);
    flat(a).forEach((v, i) => {
      expect(Math.abs(v - (flat(b)[i] as number))).toBeLessThan(0.02);
    });
  };
  const glyphs = await page.evaluate(async () => {
    const f = await (await fetch("/api/fonts/sample-lines")).json();
    return { Regular: f.glyphs.Regular["0047"], Bold: f.glyphs.Bold["0047"] };
  });
  const [regular, bold] = [docFromGlyph(glyphs.Regular as GlyphData), docFromGlyph(glyphs.Bold as GlyphData)];
  const own = boldFit(regular, bold, BOLD) as { sy: number; ty: number };
  expect(own.sy).toBeLessThan(0.99);

  const shown = await fitOnPage();
  expect(shown.sy).toBeCloseTo(own.sy, 6);
  const ink = docBounds(bold) as { y0: number; y1: number };
  const guides = await page.locator("#canvas line.guide").evaluateAll((all) => all.map((l) => Number(l.getAttribute("y1"))));
  expect(guides).toContain(0);
  expect(guides).toContain(700);
  expect(ink.y0).toBeLessThan(-5);
  expect(ink.y1).toBeGreaterThan(705);
  expect(ink.y0 * shown.sy + shown.ty).toBeCloseTo(0, 1);
  expect(ink.y1 * shown.sy + shown.ty).toBeCloseTo(700, 1);
  const stored = await path(page);
  near(await centre(), transformContours(parsePath(stored), [1, 0, 0, shown.sy, 0, shown.ty]));
  await expect(page.locator("#glyph-info")).toContainText("Shown as built");
  await shot(page, "24-bold-as-built.png");

  const nodes = (await centre()).flatMap((c) => c.nodes);
  const mid = [...nodes].sort((a, b) => Math.abs(a.y - 350) - Math.abs(b.y - 350))[0] as { x: number; y: number };
  const to = { x: Math.round(mid.x) - 30, y: Math.round(mid.y) + 20 };
  const a = await client(page, mid.x, mid.y);
  const b = await client(page, to.x, to.y);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2);
  await page.mouse.move(b.x, b.y);
  const landed = async () => {
    const all = (await centre()).flatMap((c) => c.nodes);
    return Math.min(...all.map((n) => Math.hypot(n.x - to.x, n.y - to.y)));
  };
  expect(await landed()).toBeLessThan(1);
  await page.mouse.up();
  expect(await landed()).toBeLessThan(1);
  await expect(page.locator("#status")).toContainText("Saved");

  const files = ["Regular", "Bold"].map((w) => JSON.parse(readFileSync(join(KEPT, `0047-${w}.json`), "utf8")));
  expect(files[1].strokes[0].d).toBe(await path(page));
  expect(files[1].strokes[0].d).not.toBe(stored);
  const before = parsePath(stored).flatMap((c) => c.nodes);
  for (const file of files) {
    expect(file.strokes[0].d).toBe(files[1].strokes[0].d);
    const now = parsePath(file.strokes[0].d).flatMap((c) => c.nodes);
    const moved = now.filter((n, i) => JSON.stringify(n) !== JSON.stringify(before[i]));
    expect(moved).toHaveLength(1);
    expect(moved[0]?.x).toBe(to.x);
    for (const v of [moved[0]?.y, moved[0]?.in?.y, moved[0]?.out?.y]) expect(v === undefined || Number.isInteger(v)).toBe(true);
  }
  const after = boldFit(docFromEdit(files[0]), docFromEdit(files[1]), BOLD) as { sy: number; ty: number };
  near(await centre(), transformContours(parsePath(files[1].strokes[0].d), [1, 0, 0, after.sy, 0, after.ty]));
  expect((await fitOnPage()).sy).toBeCloseTo(after.sy, 6);
  const built = docBounds(docFromEdit(files[1])) as { y0: number; y1: number };
  expect(built.y0 * after.sy + after.ty).toBeCloseTo(0, 1);
  expect(built.y1 * after.sy + after.ty).toBeCloseTo(700, 1);

  await page.getByText("More options").click();
  await page.getByRole("button", { name: "Before the height fit" }).click();
  await expect(page.locator("#canvas > path.ink")).not.toHaveCount(0);
  near(await centre(), parsePath(files[1].strokes[0].d));
  await expect(page.locator("#glyph-info")).toContainText("Shown before the height fit");
  await page.getByRole("button", { name: "Before the height fit" }).click();
  await expect(page.locator("#canvas > path.ink")).toHaveCount(0);
  await page.keyboard.press("w");
  await expect(title).toContainText("Sample Lines Regular");
  await expect(page.locator("#canvas > path.ink")).not.toHaveCount(0);
  near(await centre(), parsePath(files[0].strokes[0].d));
  expect(errors).toEqual([]);
});

test("hold the key and both handles of a smooth point take one length; the point can keep them even", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);
  const lengths = async () => [await page.locator('[data-k="in-l"]').inputValue(), await page.locator('[data-k="out-l"]').inputValue()];
  const keep = page.getByRole("checkbox", { name: "Keep handles even" });
  const drag = async (from: [number, number], to: [number, number], keys: string[]) => {
    for (const k of keys) await page.keyboard.down(k);
    await dragOn(page, from, to);
    for (const k of keys) await page.keyboard.up(k);
  };

  await clickOn(page, 307, 49);
  expect(await lengths()).toEqual(["152", "95.33"]);
  await drag([402.33, 49], [420, 49], ["Meta"]);
  expect(await lengths()).toEqual(["113", "113"]);
  expect(await path(page)).toContain("C76 182 194 49 307 49 C420 49");
  await expect(page.locator("#readout")).toContainText("other side 113");
  await drag([420, 49], [440, 90], ["Meta", "Shift"]);
  expect(await lengths()).toEqual(["133", "133"]);
  expect(await page.locator('[data-k="out-a"]').inputValue()).toBe("0");
  await page.getByRole("button", { name: "Undo" }).click();
  await clickOn(page, 307, 49);
  expect(await lengths()).toEqual(["113", "113"]);

  await dragOn(page, [420, 49], [470, 49]);
  expect(await lengths()).toEqual(["113", "163"]);
  await page.getByRole("button", { name: "Even handles" }).click();
  expect(await lengths()).toEqual(["163", "163"]);
  await keep.check();
  await dragOn(page, [144, 49], [207, 49]);
  expect(await lengths()).toEqual(["100", "100"]);
  await page.locator('[data-k="out-l"]').fill("120");
  await page.locator('[data-k="out-l"]').press("Enter");
  expect(await lengths()).toEqual(["120", "120"]);
  await expect(page.locator("#status")).toContainText("Saved");
  const saved = JSON.parse(readFileSync(join(KEPT, "0026-Regular.json"), "utf8"));
  expect(saved.strokes[0].even).toEqual([[0, 2]]);

  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("U+0026");
  await clickOn(page, 307, 49);
  await expect(keep).toBeChecked();
  await dragOn(page, [427, 49], [397, 49]);
  expect(await lengths()).toEqual(["90", "90"]);

  await clickOn(page, 202, 278);
  await expect(page.getByRole("button", { name: "Even handles" })).toBeDisabled();
  await expect(keep).toBeDisabled();
  expect(errors).toEqual([]);
});

test("the page says where a font's work is kept, and a font with no folder gets one on its first save", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openAmpersand(page);
  const kept = page.locator("#kept");
  const title = page.locator("#glyph-title");
  const status = page.locator("#status");
  const box = await page.locator("#canvas").boundingBox();
  await expect(kept).toContainText(`Kept in the font's own folder: ${tilde(folder("sample-lines"))}`);
  await expect(kept).toContainText("Centre lines from the file moji-editor/centre-lines.json in the font's folder.");
  await expect(kept).toContainText("Licence: MIT, made for this editor's tests");
  await expect(kept.locator(".warn")).toHaveCount(0);
  const list = await (await page.request.get("/api/fonts")).json();
  expect(list.found).toBe(true);
  expect(list.list).toBe(tilde(ENV.MOJI_FONTS_LIST));
  const where = (id: string, kept = folder(id)) => ({ where: tilde(root(id)), there: true, kept: tilde(kept), git: "" });
  expect(list.fonts).toEqual([
    { id: "sample-lines", name: "Sample Lines", weights: ["Regular", "Bold"], mode: "skeleton", readOnly: false, ...where("sample-lines") },
    { id: "sample-outline", name: "Sample Outline", weights: ["Regular"], mode: "outline", readOnly: false, ...where("sample-outline") },
    { id: "sample-marks", name: "Sample Marks", weights: ["Regular"], mode: "outline", readOnly: false, ...where("sample-marks") },
    {
      id: "sample-shared",
      name: "Sample Shared",
      weights: ["Regular", "Bold"],
      mode: "skeleton",
      readOnly: true,
      ...where("sample-shared", join(DATA, "overlay", "sample-shared")),
    },
  ]);

  await page.getByRole("button", { name: "Sample Outline" }).click();
  await expect(title).toContainText("Sample Outline Regular");
  await expect(kept).toContainText(`Will be kept in the font's own folder: ${tilde(folder("sample-outline"))} (made on the first save)`);
  await expect(kept).toContainText("Outlines from the font file.");
  await page.locator('#grid .cell[title="U+0052"]').click();
  await expect(title).toContainText("U+0052");
  await page.keyboard.press("=");
  await page.keyboard.press("0");
  expect(existsSync(folder("sample-outline"))).toBe(false);
  expect(await page.locator("#canvas").boundingBox()).toEqual(box);

  const start = parsePath(await path(page))[0]?.nodes[0] as { x: number; y: number };
  await dragOn(page, [start.x, start.y], [start.x + 60, start.y - 40]);
  await expect(status).toContainText("Saved");
  await expect(status).toHaveAttribute("title", /sample-outline\/moji-editor\/glyphs\/0052-Regular\.json$/);
  await expect(kept).toContainText(`Kept in the font's own folder: ${tilde(folder("sample-outline"))}`);
  await expect(kept).not.toContainText("made on the first save");
  expect(Object.keys(files(folder("sample-outline")))).toEqual(["font.json", "glyphs/0052-Regular.json"]);
  const fontJson = () => JSON.parse(readFileSync(join(folder("sample-outline"), "font.json"), "utf8"));
  expect(fontJson()).toEqual({
    format: "moji-editor/font/1",
    name: "Sample Outline",
    weights: { Regular: "fonts/SampleOutline-Regular.otf" },
    guides: heights(-100, 300, 700, 900),
    preview: "",
    references: "",
  });
  expect(readFileSync(join(folder("sample-outline"), "font.json"), "utf8")).not.toContain(FIXTURE);
  expect(await page.locator("#canvas").boundingBox()).toEqual(box);

  await page.locator("#preview-text").fill("BAR");
  await tab(page, "Ghosts");
  await page.locator("#ghosts").fill("AB");
  await expect.poll(() => [fontJson().preview, fontJson().references]).toEqual(["BAR", "AB"]);
  expect(fontJson().weights).toEqual({ Regular: "fonts/SampleOutline-Regular.otf" });
  await page.reload();
  await expect(title).toContainText("U+0052");
  await expect(page.locator("#preview-text")).toHaveValue("BAR");
  await expect(page.locator("#ghosts")).toHaveValue("AB");
  await expect(status).toHaveAttribute("title", /^Edited · .*sample-outline\/moji-editor\/glyphs\/0052-Regular\.json$/);
  expect(existsSync(EDITS)).toBe(false);
  expect(existsSync(DATA)).toBe(false);
  await shot(page, "33-kept-in-the-font-folder.png");
  expect(errors).toEqual([]);
});

test("work kept in the editor's edits folder stays there until the font's own folder appears, then moves with no restart", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const kept = page.locator("#kept");
  const title = page.locator("#glyph-title");
  const status = page.locator("#status");
  const old = join(EDITS, "sample-marks");
  const own = folder("sample-marks");
  const move = (...flags: string[]) =>
    execFileSync("node", ["scripts/move-to-font-folder.ts", "sample-marks", ...flags], {
      env: { ...process.env, ...ENV },
      encoding: "utf8",
    });
  const nudge = async (cp: string, by: number) => {
    await page.locator(`#grid .cell[title="U+${cp}"]`).click();
    await expect(title).toContainText(`U+${cp}`);
    const first = parsePath(await path(page))[0]?.nodes[0] as { x: number; y: number };
    await dragOn(page, [first.x, first.y], [first.x + by, first.y - 40]);
    await expect(status).toContainText("Saved");
    return `M${first.x + by} ${first.y - 40} `;
  };

  await page.goto("/#sample-marks/Regular/E000");
  await expect(title).toContainText("U+E000");
  await expect(kept).toContainText("Will be kept in the font's own folder");
  await nudge("E000", 60);
  mkdirSync(old, { recursive: true });
  renameSync(join(own, "glyphs", "E000-Regular.json"), join(old, "E000-Regular.json"));
  rmSync(own, { recursive: true });

  await page.reload();
  await expect(title).toContainText("U+E000");
  await expect(kept).toContainText(`Kept in this editor: ${tilde(old)}. The font's repository has no moji-editor folder yet.`);
  await expect(status).toHaveAttribute("title", /^Edited · .*edits\/sample-marks\/E000-Regular\.json$/);
  const second = await nudge("E001", 50);
  await expect(status).toHaveAttribute("title", /edits\/sample-marks\/E001-Regular\.json$/);
  await tab(page, "Guides");
  await page.locator("#guide-new").fill("123");
  await page.getByRole("button", { name: "Add level" }).click();
  await expect.poll(() => Object.keys(files(old))).toEqual(["E000-Regular.json", "E001-Regular.json", "guides.json"]);
  expect(existsSync(own)).toBe(false);

  const before = files(old);
  const dry = move();
  expect(dry).toContain(`Would make ${tilde(own)}: font.json`);
  expect(dry).toContain("2 glyph files, guides.json");
  expect(dry).toContain("Dry run: nothing was written.");
  expect(existsSync(own)).toBe(false);
  expect(files(old)).toEqual(before);

  const real = move("--write");
  expect(real).toContain(`Done. The editor uses ${tilde(own)} from its next request.`);
  expect(files(old)).toEqual(before);
  const moved = files(own);
  expect(Object.keys(moved)).toEqual(["font.json", "glyphs/E000-Regular.json", "glyphs/E001-Regular.json", "guides.json"]);
  expect(moved["glyphs/E000-Regular.json"]).toBe(before["E000-Regular.json"]);
  expect(moved["glyphs/E001-Regular.json"]).toBe(before["E001-Regular.json"]);
  expect(moved["guides.json"]).toBe(before["guides.json"]);
  expect(JSON.parse(readFileSync(join(own, "font.json"), "utf8"))).toEqual({
    format: "moji-editor/font/1",
    name: "Sample Marks",
    weights: { Regular: "fonts/SampleMarks-Regular.otf" },
    guides: heights(-105, 295, 695, 895),
    preview: "",
    references: "",
  });

  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ArrowRight");
  await expect(status).toHaveAttribute("title", /sample-marks\/moji-editor\/glyphs\/E001-Regular\.json$/);
  await expect(kept).toContainText(`Kept in the font's own folder: ${tilde(own)}`);
  expect(files(old)).toEqual(before);
  expect(files(own)["glyphs/E001-Regular.json"]).not.toBe(moved["glyphs/E001-Regular.json"]);
  expect(JSON.parse(readFileSync(join(own, "glyphs", "E001-Regular.json"), "utf8")).strokes[0].d).not.toContain(second);
  await page.locator("#guide-new").fill("456");
  await page.getByRole("button", { name: "Add level" }).click();
  await expect
    .poll(() => JSON.parse(readFileSync(join(own, "guides.json"), "utf8")).guides.map((g: { at: number }) => g.at))
    .toEqual([123, 456]);
  expect(files(old)).toEqual(before);

  const again = move("--write");
  expect(again).toContain("is already there, so nothing is written.");
  expect(again).toContain("differs (the font's folder is the one in use, and is kept): E001-Regular.json");
  expect(files(old)).toEqual(before);

  await page.reload();
  await expect(title).toContainText("U+E001");
  await expect(kept).toContainText(`Kept in the font's own folder: ${tilde(own)}`);
  await expect(page.locator("#guide-list button")).toHaveText(["level 123 · all glyphs", "level 456 · all glyphs"]);
  await expect(page.locator('#grid .cell[title="U+E000"]')).toHaveClass(/edited/);
  expect(errors).toEqual([]);
});

test("a read-only font is never written to: what is changed is kept in the editor's own copy, over the font's", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const theirs = files(root("sample-shared"));
  const mine = join(DATA, "overlay", "sample-shared");
  const kept = page.locator("#kept");
  const status = page.locator("#status");
  const list = page.locator("#guide-list button");
  await page.goto("/#sample-shared/Regular/0026");
  await expect(page.locator("#glyph-title")).toContainText("Sample Shared Regular");
  await expect(kept).toContainText(`This font is read-only here. Your changes are kept in this editor: ${tilde(mine)}`);
  await expect(list).toHaveText(["level 200 · all glyphs · locked"]);
  expect(await path(page)).toBe(AMP);
  expect(existsSync(mine)).toBe(false);

  await dragOn(page, [707, 653], [720, 640]);
  await expect(status).toContainText("Saved");
  await expect(status).toHaveAttribute("title", /data\/overlay\/sample-shared\/glyphs\/0026-Regular\.json$/);
  await tab(page, "Guides");
  await page.locator("#guide-new").fill("300");
  await page.getByRole("button", { name: "Add level" }).click();
  await page.locator("#preview-text").fill("HAM");
  await expect
    .poll(() => Object.keys(files(mine)))
    .toEqual(["font.json", "glyphs/0026-Bold.json", "glyphs/0026-Regular.json", "guides.json"]);
  expect(JSON.parse(readFileSync(join(mine, "font.json"), "utf8"))).toEqual({
    preview: "HAM",
    references: "8PR",
    ghostInk: "left",
    view: { ghosts: "beside", other: "", rulers: true, shape: true, built: false, guides: true, raw: false },
  });
  expect(
    JSON.parse(readFileSync(join(mine, "guides.json"), "utf8")).guides.map((g: { at: number; locked: boolean }) => [g.at, g.locked]),
  ).toEqual([
    [200, true],
    [300, false],
  ]);
  expect(files(root("sample-shared"))).toEqual(theirs);
  await shot(page, "34-read-only-font.png");

  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("U+0026");
  expect(await path(page)).toMatch(/^M720 640 /);
  await expect(list).toHaveText(["level 200 · all glyphs · locked", "level 300 · all glyphs"]);
  await expect(page.locator("#preview-text")).toHaveValue("HAM");
  await expect(kept).toContainText("This font is read-only here.");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Revert glyph" }).click();
  await expect(page.locator('[data-k="d:0"]')).toHaveValue(AMP);
  expect(Object.keys(files(mine))).toEqual(["font.json", "guides.json"]);
  expect(files(root("sample-shared"))).toEqual(theirs);
  expect(errors).toEqual([]);
});

test("only the editor's own page can change anything, and no name from the page leads out of a font's folder", async ({
  page,
  baseURL,
}) => {
  const glyph = { format: "moji-editor/1", codepoint: "0041", weight: "Regular", strokes: [] };
  const before = files("test-results");
  const send = (method: string, url: string, headers: Record<string, string>) =>
    page.request.fetch(url, { method, headers, data: glyph }).then((r) => r.status());
  for (const headers of [
    { origin: "https://example.com" } as Record<string, string>,
    { origin: "http://localhost:3000" },
    { origin: "null" },
    { "sec-fetch-site": "cross-site" },
    { "sec-fetch-site": "same-site" },
  ]) {
    for (const [method, url] of [
      ["PUT", "/api/edits/sample-lines/0041-Regular"],
      ["DELETE", "/api/edits/sample-lines/0041-Regular"],
      ["PUT", "/api/guides/sample-lines"],
      ["PUT", "/api/settings/sample-lines"],
      ["POST", "/api/fonts"],
      ["POST", "/api/list/look"],
      ["POST", "/api/list/check"],
      ["POST", "/api/list/add"],
      ["POST", "/api/list/clone"],
      ["DELETE", "/api/list/sample-lines"],
      ["POST", "/api/sheets/sample-lines"],
    ] as const)
      expect(await send(method, url, headers), `${method} ${url} ${JSON.stringify(headers)}`).toBe(403);
  }
  for (const url of ["/", "/api/fonts", "/api/edits/sample-lines", "/api/fonts/sample-lines/Regular/file"])
    expect(await send("GET", url, { host: "editor.example:9376" }), `another host name: ${url}`).toBe(403);

  await page.route("https://other.example/", (r) => r.fulfill({ contentType: "text/html", body: "<title>another site</title>" }));
  await page.goto("https://other.example/");
  const tried = await page.evaluate(async (to) => {
    const body = JSON.stringify({ format: "moji-editor/1", codepoint: "0041", weight: "Regular", strokes: [] });
    const out: string[] = [];
    for (const [method, url] of [
      ["PUT", `${to}/api/edits/sample-lines/0041-Regular`],
      ["POST", `${to}/api/edits/sample-lines/0041-Regular`],
      ["PUT", `${to}/api/guides/sample-lines`],
    ] as const)
      out.push(
        await fetch(url, { method, body, mode: "no-cors" }).then(
          (r) => r.type,
          () => "refused",
        ),
      );
    out.push(
      await fetch(`${to}/api/edits/sample-lines`).then(
        (r) => r.type,
        () => "refused",
      ),
    );
    return out;
  }, baseURL as string);
  expect(tried).toHaveLength(4);
  expect(tried).not.toContain("basic");
  expect(tried).not.toContain("cors");
  expect(files("test-results")).toEqual(before);

  for (const url of [
    "/api/edits/sample-lines/..%2F..%2F0041-Regular",
    "/api/edits/sample-lines/..%2Ffont",
    "/api/edits/sample-lines/0041-Regular%2F..%2F..%2Fx",
    "/api/edits/sample-lines/0041-Regular.json",
    "/api/edits/..%2Fsample-lines/0041-Regular",
    "/api/edits/sample-lines%2F..%2F../0041-Regular",
    "/api/guides/..",
    "/api/settings/%2E%2E",
  ])
    expect(await send("PUT", url, {}), url).toBe(404);
  for (const url of [
    "/src/..%2Fpackage.json",
    "/src/%2E%2E/package.json",
    "/src/../package.json",
    "/api/fonts/sample-lines/..%2F..%2Ffonts.local.json/file",
    "/api/fonts/sample-lines/Regular%2F..%2F..%2Fmoji-editor%2Ffont.json/file",
  ])
    expect(await send("GET", url, {}), url).toBe(404);
  expect(await send("GET", "/api/fonts/%E0%A4%A", {})).toBe(400);
  expect(files("test-results")).toEqual(before);

  expect(await send("PUT", "/api/edits/sample-lines/0041-Regular", {})).toBe(200);
  expect(await send("PUT", "/api/edits/sample-lines/0041-Regular", { origin: baseURL as string, "sec-fetch-site": "same-origin" })).toBe(
    200,
  );
  expect(Object.keys(files(KEPT))).toEqual(["0041-Regular.json"]);
});

test("guides kept in the browser by an earlier version move to the font", async ({ page }) => {
  await page.goto("/#sample-marks/Regular/E000");
  await expect(page.locator("#glyph-title")).toContainText("U+E000");
  await expect(page.locator("#guide-list button")).toHaveCount(0);
  await page.evaluate(() =>
    localStorage.setItem(
      "moji-guides-sample-marks",
      JSON.stringify({
        guides: [
          { id: "g1", axis: "y", at: 222, locked: true, glyph: null },
          { id: "bad id", axis: "q", at: 1 },
        ],
      }),
    ),
  );
  expect(existsSync(folder("sample-marks"))).toBe(false);
  await page.reload();
  await expect(page.locator("#guide-list button")).toHaveText(["level 222 · all glyphs · locked"]);
  expect(JSON.parse(readFileSync(join(folder("sample-marks"), "guides.json"), "utf8")).guides).toEqual([
    { id: "g1", axis: "y", at: 222, label: "", locked: true, glyph: null },
  ]);
  expect(await page.evaluate(() => localStorage.getItem("moji-guides-sample-marks"))).toBeNull();
  await page.reload();
  await expect(page.locator("#guide-list button")).toHaveText(["level 222 · all glyphs · locked"]);
});

test("fonts come in through the page: look in a folder, pick, add; one folder; where each is kept; out of the list with no file deleted", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const list = () => JSON.parse(readFileSync(LIST, "utf8"));
  const repos = () => {
    const all = { ...files(FIXTURE), ...files(OUTSIDE) };
    delete all["fonts.local.json"];
    return all;
  };
  writeFileSync(LIST, JSON.stringify({ fonts: [{ id: "sample-lines", path: root("sample-lines") }] }));
  const before = repos();
  await page.goto("/");
  await expect(page.locator("#glyph-title")).toContainText("Sample Lines Regular");
  const fonts = page.locator("#fonts button");
  await expect(fonts).toHaveText(["Sample Lines", "Add font…"]);
  const canvas = await page.locator("#canvas").boundingBox();

  await page.getByRole("button", { name: "Add font…" }).click();
  const box = page.locator("#add");
  const said = page.locator("#add-said");
  await expect(box).toBeVisible();
  await expect(page.locator("#add-ways button")).toHaveText(["Look in a folder", "One folder", "Git address", "In the list"]);
  await expect(page.locator("#add-ways button.on")).toHaveText("Look in a folder");
  await expect(page.locator("#look-path")).toHaveValue("");
  await expect(page.locator("#look-go")).toHaveText("Look");
  await expect(page.locator("#look-add")).toBeDisabled();
  await expect(page.locator("#look-all")).toBeDisabled();
  const size = await box.boundingBox();

  await page.locator("#look-path").fill(FIXTURE);
  await page.keyboard.press("Enter");
  const rows = page.locator("#look-found .line");
  await expect(rows.locator(".name")).toHaveText(["Sample Lines", "Sample Marks", "Sample Outline", "Sample Shared"]);
  await expect(rows.locator(".state")).toHaveText([
    "in the list",
    "no moji-editor folder yet",
    "no moji-editor folder yet",
    "has editor work",
  ]);
  await expect(rows.nth(0)).toContainText("Regular, Bold");
  await expect(rows.nth(1)).toContainText(tilde(root("sample-marks")));
  await expect(rows.nth(0).locator("input")).toBeDisabled();
  await expect(rows.nth(1).locator("input")).not.toBeChecked();
  await expect(rows.nth(3).locator("input")).toBeChecked();
  await expect(said).toHaveText(
    `4 found in ${tilde(FIXTURE)} (7 folders read), 3 not yet in the list. The ones with editor work are ticked.`,
  );
  await expect(page.locator("#look-path")).toHaveValue(tilde(FIXTURE));
  await expect(page.locator("#look-go")).toHaveText("Look again");
  expect(list()).toEqual({ lookIn: tilde(FIXTURE), fonts: [{ id: "sample-lines", path: root("sample-lines") }] });
  expect(repos()).toEqual(before);
  expect(await box.boundingBox()).toEqual(size);
  await shot(page, "36-add-font-look-in-a-folder.png");

  await page.locator("#look-add").click();
  await expect(said).toHaveText("Added: Sample Shared.");
  await expect(fonts).toHaveText(["Sample Lines", "Sample Shared", "Add font…"]);
  await expect(rows.locator(".state")).toHaveText(["in the list", "no moji-editor folder yet", "no moji-editor folder yet", "in the list"]);
  await expect(page.locator("#look-add")).toBeDisabled();
  await rows.nth(1).locator("input").check();
  await expect(page.locator("#look-add")).toBeEnabled();
  await page.locator("#look-all").click();
  await expect(said).toHaveText("Added: Sample Marks, Sample Outline.");
  await expect(fonts).toHaveText(["Sample Lines", "Sample Shared", "Sample Marks", "Sample Outline", "Add font…"]);
  await expect(page.locator("#look-all")).toBeDisabled();
  expect(list().fonts).toEqual(
    ["sample-lines", "sample-shared", "sample-marks", "sample-outline"].map((id) => ({
      id,
      path: id === "sample-lines" ? root(id) : tilde(root(id)),
    })),
  );

  await page.getByRole("tab", { name: "One folder" }).click();
  await expect(page.locator("#one-add")).toBeDisabled();
  await page.locator("#one-path").fill(join(FIXTURE, "notes"));
  await page.locator("#one-check").click();
  await expect(said).toHaveText(`${join(FIXTURE, "notes")}: no font files and no moji-editor/font.json were found there.`);
  await expect(page.locator("#one-add")).toBeDisabled();
  await page.locator("#one-path").fill(join(FIXTURE, "nested", "inner"));
  await page.keyboard.press("Enter");
  await expect(page.locator("#one-found .line .name")).toHaveText("Nested");
  await expect(page.locator("#one-found .line .state")).toHaveText("no moji-editor folder yet");
  await expect(said).toHaveText("Found. Add it to work on it.");
  await page.locator("#one-add").click();
  await expect(said).toHaveText("Added: Nested.");
  await expect(fonts).toHaveText(["Sample Lines", "Sample Shared", "Sample Marks", "Sample Outline", "Nested", "Add font…"]);
  await expect(page.locator("#one-found .line .state")).toHaveText("in the list");
  await expect(page.locator("#one-add")).toBeDisabled();
  expect(await box.boundingBox()).toEqual(size);

  await page.getByRole("tab", { name: "In the list" }).click();
  const kept = page.locator("#list-found .line");
  await expect(page.locator("#list-note")).toHaveText(
    `The list is kept on this computer only, in ${tilde(LIST)}. Taking a font out of the list deletes no file.`,
  );
  await expect(kept.locator(".name")).toHaveText(["Sample Lines", "Sample Shared", "Sample Marks", "Sample Outline", "Nested"]);
  await expect(kept.nth(4)).toContainText(tilde(join(FIXTURE, "nested", "inner")));
  await expect(kept.nth(4).locator("span").nth(3)).toHaveAttribute(
    "title",
    `The font: ${tilde(join(FIXTURE, "nested", "inner"))}\nWork on it is kept in: ${tilde(join(FIXTURE, "nested", "inner", "moji-editor"))}`,
  );
  expect(await box.boundingBox()).toEqual(size);
  await shot(page, "37-add-font-in-the-list.png");
  await kept.nth(4).getByRole("button", { name: "Remove from list" }).click();
  await expect(page.locator("#ask-text")).toHaveText(
    `Take Nested out of the list? No file is deleted: the font stays in ${tilde(join(FIXTURE, "nested", "inner"))} and the work on it in ${tilde(join(FIXTURE, "nested", "inner", "moji-editor"))}.`,
  );
  await page.locator("#ask").getByRole("button", { name: "Cancel" }).click();
  await expect(kept).toHaveCount(5);
  await kept.nth(4).getByRole("button", { name: "Remove from list" }).click();
  await page.locator("#ask").getByRole("button", { name: "Remove from list" }).click();
  await expect(kept.locator(".name")).toHaveText(["Sample Lines", "Sample Shared", "Sample Marks", "Sample Outline"]);
  await expect(said).toHaveText(`Nested is out of the list. Its files are where they were: ${tilde(join(FIXTURE, "nested", "inner"))}`);
  await expect(fonts).toHaveText(["Sample Lines", "Sample Shared", "Sample Marks", "Sample Outline", "Add font…"]);
  expect(repos()).toEqual(before);

  await page.locator("#add-close").click();
  await expect(box).toBeHidden();
  expect(await page.locator("#canvas").boundingBox()).toEqual(canvas);
  await expect(page.locator("#glyph-title")).toContainText("Sample Lines Regular");

  await page.getByRole("button", { name: "Sample Outline" }).click();
  await expect(page.locator("#glyph-title")).toContainText("Sample Outline Regular");
  await expect(page.locator("#kept")).toContainText(`Will be kept in the font's own folder: ${tilde(folder("sample-outline"))}`);
  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("Sample Outline Regular");
  await page.getByRole("button", { name: "Add font…" }).click();
  await expect(page.locator("#look-path")).toHaveValue(tilde(FIXTURE));
  await expect(page.locator("#look-go")).toHaveText("Look again");
  await expect(rows.locator(".state")).toHaveText(["in the list", "in the list", "in the list", "in the list"]);
  await expect(said).toContainText("4 found");
  await page.locator("#look-path").fill("/no/such/folder");
  await expect(page.locator("#look-go")).toHaveText("Look");
  await page.locator("#look-go").click();
  await expect(said).toHaveText("/no/such/folder is not a folder.");
  expect(list().lookIn).toBe(tilde(FIXTURE));

  await page.getByRole("tab", { name: "In the list" }).click();
  await kept.nth(3).getByRole("button", { name: "Remove from list" }).click();
  await page.locator("#ask").getByRole("button", { name: "Remove from list" }).click();
  await expect(page.locator("#glyph-title")).toContainText("Sample Lines Regular");
  await expect(box).toBeHidden();
  await expect(fonts).toHaveText(["Sample Lines", "Sample Shared", "Sample Marks", "Add font…"]);
  expect(list().fonts.map((f: { id: string }) => f.id)).toEqual(["sample-lines", "sample-shared", "sample-marks"]);
  expect(repos()).toEqual(before);
  expect(errors).toEqual([]);
});

test("with no font in the list the page opens on Add font, and the first font added opens", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  rmSync(LIST);
  await page.goto("/");
  await expect(page.locator("#status")).toHaveText('No font is in the list yet: "Add font" finds the ones on this computer.');
  await expect(page.locator("#add")).toBeVisible();
  await expect(page.locator("#add-ways button.on")).toHaveText("Look in a folder");
  await expect(page.locator("#fonts button")).toHaveText(["Add font…"]);
  await page.getByRole("tab", { name: "In the list" }).click();
  await expect(page.locator("#list-found")).toHaveText("No font is in the list yet.");
  expect(existsSync(LIST)).toBe(false);

  await page.getByRole("tab", { name: "Look in a folder" }).click();
  await page.locator("#look-path").fill(root("sample-marks"));
  await page.locator("#look-go").click();
  await expect(page.locator("#look-found .line .name")).toHaveText(["Sample Marks"]);
  await page.locator("#look-all").click();
  await expect(page.locator("#add-said")).toHaveText("Added: Sample Marks.");
  await expect(page.locator("#glyph-title")).toContainText("Sample Marks Regular");
  await expect(page.locator("#fonts button")).toHaveText(["Sample Marks", "Add font…"]);
  expect(JSON.parse(readFileSync(LIST, "utf8"))).toEqual({
    lookIn: tilde(root("sample-marks")),
    fonts: [{ id: "sample-marks", path: tilde(root("sample-marks")) }],
  });
  await page.locator("#add-close").click();

  writeFileSync(LIST, JSON.stringify({ fonts: [{ id: "gone", path: join(FIXTURE, "not-there") }] }));
  await page.goto("/");
  await expect(page.locator("#status")).toHaveText("No font file was found for any font in the list.");
  await expect(page.locator("#add-ways button.on")).toHaveText("In the list");
  await expect(page.locator("#list-found .line")).toContainText("folder not found");
  expect(errors).toEqual([]);
});

test("a font comes in from a git address as a copy that is only read, and any address but https is refused", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const source = join(FIXTURE, "..", "git-source");
  rmSync(source, { recursive: true, force: true });
  mkdirSync(join(source, "fonts"), { recursive: true });
  mkdirSync(join(source, "moji-editor"));
  copyFileSync(join(root("sample-marks"), "fonts", "SampleMarks-Regular.otf"), join(source, "fonts", "SampleMarks-Regular.otf"));
  writeFileSync(join(source, "moji-editor", "font.json"), JSON.stringify({ name: "Copied Marks", adapter: { script: "build.py" } }));
  writeFileSync(join(source, "build.py"), "raise SystemExit('this must never run')\n");
  for (const args of [
    ["init", "-q", "-b", "main"],
    ["add", "-A"],
    ["commit", "-q", "-m", "a made-up font"],
  ])
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
      cwd: source,
      env: { PATH: process.env.PATH ?? "", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
    });
  const clones = join(DATA, "clones");
  const copy = join(clones, "git-source");
  const overlay = join(DATA, "overlay", "git-source");

  await page.goto("/");
  await expect(page.locator("#glyph-title")).toContainText("Sample Lines Regular");
  await page.getByRole("button", { name: "Add font…" }).click();
  await expect(page.locator("#add-ways button")).toHaveText(["Look in a folder", "One folder", "Git address", "In the list"]);
  const size = await page.locator("#add").boundingBox();
  await page.getByRole("tab", { name: "Git address" }).click();
  expect(await page.locator("#add").boundingBox()).toEqual(size);
  const said = page.locator("#add-said");
  await expect(page.locator("#git-note")).toContainText(`copied into this editor's own folder (${tilde(clones)})`);
  await expect(page.locator("#git-note")).toContainText("nothing from the repository is run");
  await expect(page.locator("#git-note")).toContainText("Copying stops at 300 MB or 120 seconds.");
  for (const [typed, answer] of [
    ["git@github.com:someone/their-font.git", "Only https:// addresses are copied: not ssh, git@, http, file or a folder's path."],
    ["http://example.org/a/b.git", "Only https:// addresses are copied: not ssh, git@, http, file or a folder's path."],
    [source, "Only https:// addresses are copied: not ssh, git@, http, file or a folder's path."],
    ["--upload-pack=x", "That is not an address the editor copies from. It must be one https:// address with no spaces."],
    ["https://name:secret@example.org/a/b.git", "Leave the name and the password out of the address. Only public repositories are copied."],
  ] as const) {
    await page.locator("#git-url").fill(typed);
    await page.locator("#git-go").click();
    await expect(said).toHaveText(answer);
  }
  expect(existsSync(clones)).toBe(false);

  await page.locator("#git-url").fill(`file://${source}`);
  await page.keyboard.press("Enter");
  await expect(said).toHaveText(`Added: Copied Marks, read-only, in ${tilde(copy)}.`);
  await expect(page.locator("#fonts button")).toContainText(["Copied Marks"]);
  expect(JSON.parse(readFileSync(LIST, "utf8")).fonts.at(-1)).toEqual({ id: "git-source", path: tilde(copy), git: `file://${source}` });
  const before = files(copy);
  expect(Object.keys(before).filter((f) => !f.startsWith(".git/"))).toEqual([
    "build.py",
    "fonts/SampleMarks-Regular.otf",
    "moji-editor/font.json",
  ]);
  await page.locator("#git-url").fill(`file://${source}`);
  await page.locator("#git-go").click();
  await expect(said).toHaveText("That repository is already in the list, as git-source.");

  await page.getByRole("tab", { name: "In the list" }).click();
  const row = page.locator("#list-found .line").last();
  await expect(row).toContainText(`copied from file://${source}`);
  await expect(row).toContainText(`read-only, work kept in ${tilde(overlay)}`);
  await shot(page, "38-add-font-git-address.png");
  await page.locator("#add-close").click();

  await page.getByRole("button", { name: "Copied Marks" }).click();
  await expect(page.locator("#glyph-title")).toContainText("Copied Marks Regular");
  const kept = page.locator("#kept");
  await expect(kept).toContainText(
    `This font is a copy of file://${source} and is only read. Your changes are kept in this editor: ${tilde(overlay)}`,
  );
  await expect(kept).toContainText("The font names a script (build.py); a script is never run for a font copied from a git address.");
  await tab(page, "Guides");
  await page.locator("#guide-new").fill("123");
  await page.getByRole("button", { name: "Add level" }).click();
  await expect(page.locator("#guide-list button")).toHaveText(["level 123 · all glyphs"]);
  await expect.poll(() => existsSync(join(overlay, "guides.json"))).toBe(true);
  expect(files(copy)).toEqual(before);

  await page.getByRole("button", { name: "Add font…" }).click();
  await page.getByRole("tab", { name: "In the list" }).click();
  await row.getByRole("button", { name: "Remove from list" }).click();
  await expect(page.locator("#ask-text")).toContainText(`No file is deleted: the font stays in ${tilde(copy)}`);
  await page.locator("#ask").getByRole("button", { name: "Remove from list" }).click();
  await expect(page.locator("#glyph-title")).toContainText("Sample Lines Regular");
  expect(files(copy)).toEqual(before);
  expect(existsSync(join(overlay, "guides.json"))).toBe(true);
  expect(errors).toEqual([]);
});

test("what is shown is kept with the font, so another browser finds the same switches; the browser's own notes of before move over", async ({
  page,
  browser,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const view = () => JSON.parse(readFileSync(join(folder("sample-lines"), "font.json"), "utf8")).view;
  const on = (p: Page, id: string) => p.locator(id).evaluate((e) => e.classList.contains("on"));
  await openAmpersand(page);
  expect(view()).toBeUndefined();
  expect(await on(page, "#ghost-beside")).toBe(true);
  expect(await on(page, "#view-fill")).toBe(true);

  await page.locator("#ghost-behind").click();
  await page.locator("#other").getByRole("button", { name: "Over" }).click();
  await page.locator("#view-fill").click();
  await page.locator("#view-built").click();
  await tab(page, "Guides");
  await page.locator("#guides-show").click();
  await page.locator("#right details summary").click();
  await page.locator("#view-rulers").click();
  await page.locator("#raw-view").click();
  await expect.poll(view).toEqual({ ghosts: "behind", other: "over", rulers: false, shape: false, built: true, guides: false, raw: true });
  expect(Object.keys(await page.evaluate(() => ({ ...localStorage }))).filter((k) => /other|rulers/.test(k))).toEqual([]);

  const another = await browser.newContext();
  const second = await another.newPage();
  await second.goto("/#sample-lines/Regular/0026");
  await expect(second.locator("#glyph-title")).toContainText("U+0026");
  expect(await on(second, "#ghost-behind")).toBe(true);
  expect(await on(second, "#ghost-beside")).toBe(false);
  await expect(second.locator("#other button.on")).toHaveText("Over");
  expect(await on(second, "#view-fill")).toBe(false);
  expect(await on(second, "#view-built")).toBe(true);
  expect(await on(second, "#guides-show")).toBe(false);
  expect(await on(second, "#view-rulers")).toBe(false);
  expect(await on(second, "#raw-view")).toBe(true);
  await expect(second.locator("#canvas .ruler")).toHaveCount(0);
  await second.getByRole("button", { name: "Sample Outline" }).click();
  await expect(second.locator("#glyph-title")).toContainText("Sample Outline Regular");
  expect(await on(second, "#view-fill")).toBe(true);
  expect(await on(second, "#view-rulers")).toBe(true);
  await another.close();

  resetFixture();
  await page.evaluate(() => {
    localStorage.setItem("moji-other-sample-lines", "beside");
    localStorage.setItem("moji-rulers", "off");
  });
  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("U+0026");
  await expect(page.locator("#other button.on")).toHaveText("Beside");
  expect(await on(page, "#view-rulers")).toBe(false);
  await expect.poll(view).toMatchObject({ other: "beside", rulers: false, shape: true });
  expect(await page.evaluate(() => [localStorage.getItem("moji-other-sample-lines"), localStorage.getItem("moji-rulers")])).toEqual([
    null,
    null,
  ]);

  await page.getByRole("button", { name: "Sample Outline" }).click();
  await expect(page.locator("#glyph-title")).toContainText("Sample Outline Regular");
  await expect(page.locator("#preview-text")).toHaveValue("ABC abc 123");
  await page.locator("#view-fill").click();
  const outline = () => JSON.parse(readFileSync(join(folder("sample-outline"), "font.json"), "utf8"));
  await expect.poll(() => (existsSync(join(folder("sample-outline"), "font.json")) ? outline().view?.shape : "not yet")).toBe(false);
  expect(outline().preview).toBe("");
  expect(errors).toEqual([]);
});

/** How far anything on the page runs past the window's right edge, in pixels. */
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("the page fits a wide window and a phone's", async ({ page }) => {
  await openAmpersand(page);
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => overflow(page)).toBe(0);
    for (const part of ["#stage", "#left", "#right", "#ghost-box", "#set", "#other"]) {
      const box = (await page.locator(part).boundingBox()) as { x: number; width: number };
      expect(box.width).toBeGreaterThan(50);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
    }
  }
});

test("a pair keeps its own drawing, guide and ghost lock when its glyph name belongs to another letter", async ({ page }) => {
  const dir = folder("sample-lines");
  const lines = join(dir, "centre-lines.json");
  const before = readFileSync(lines, "utf8");
  const data = JSON.parse(before);
  for (const w of ["Regular", "Bold"]) {
    const { glyphs, cmap } = data.weights[w];
    glyphs.uni0061 = { ...glyphs.uni0045, char: "a" };
    cmap["0041"] = "uni0061";
    cmap["0061"] = "uni0061";
    cmap["0042"] = "uni0041";
  }
  const settings = join(dir, "font.json");
  const base = JSON.parse(readFileSync(settings, "utf8"));
  const view = { locks: { "0061": [200, 300] } };
  const guides = [{ id: "old", axis: "y", at: 123, glyph: "0061" }];
  try {
    writeFileSync(lines, JSON.stringify(data));
    writeFileSync(settings, JSON.stringify({ ...base, references: "a", view }));
    writeFileSync(join(dir, "guides.json"), JSON.stringify({ guides }));
    await page.goto("/#sample-lines/Regular/0042");
    await expect(page.locator("#glyph-title")).toContainText("U+0042");
    await expect(page.locator("#canvas g.ghost.locked")).toHaveAttribute("transform", "translate(200 300)");
    await tab(page, "Glyph");
    expect(await path(page)).toBe(data.weights.Regular.glyphs.uni0041.strokes[0].d);
    await page.locator("#search").fill("a");
    await expect(page.locator("#glyph-title")).toContainText("U+0041");
    expect(await path(page)).toBe(data.weights.Regular.glyphs.uni0061.strokes[0].d);
    await expect(page.locator("#guide-list button")).toHaveText("level 123 · only A");
  } finally {
    writeFileSync(lines, before);
  }
});

test("losing a weight cannot turn a single-letter save or revert into a pair", async ({ page }) => {
  const lines = join(folder("sample-lines"), "centre-lines.json");
  const before = readFileSync(lines, "utf8");
  const data = JSON.parse(before);
  for (const w of ["Regular", "Bold"]) {
    const { glyphs, cmap } = data.weights[w];
    glyphs.uni0061 = { ...glyphs[w === "Regular" ? "uni0041" : "uni0045"], char: "a" };
    cmap["0061"] = "uni0061";
  }
  const bold = join(root("sample-lines"), "fonts", "SampleLines-Bold.otf");
  const url = "/api/edits/sample-lines/0041-Regular?pair=";
  try {
    writeFileSync(lines, JSON.stringify(data));
    await page.goto("/#sample-lines/Regular/0041");
    await expect(page.locator('#grid .cell[title="U+0061"]')).toHaveCount(1);
    await tab(page, "Glyph");
    const advance = page.locator('[data-k="advance"]');
    await advance.fill("900");
    await advance.press("Enter");
    await expect(page.locator("#status")).toContainText("Saved");
    const saved = files(KEPT);
    renameSync(bold, `${bold}.away`);
    expect((await page.request.put(url, { data: { format: "moji-editor/1" } })).status()).toBe(409);
    expect((await page.request.delete(url)).status()).toBe(409);
    expect(files(KEPT)).toEqual(saved);
  } finally {
    if (existsSync(`${bold}.away`)) renameSync(`${bold}.away`, bold);
    writeFileSync(lines, before);
  }
});

test("a capital and small letter share one draft, one set of versions and one place in the grid", async ({ page }) => {
  const lines = join(folder("sample-lines"), "centre-lines.json");
  const before = readFileSync(lines, "utf8");
  const data = JSON.parse(before);
  const weights = ["Regular", "Bold"];
  for (const w of weights) {
    const { glyphs, cmap } = data.weights[w];
    glyphs.uni0053 = { ...glyphs.uni0045, char: "S" };
    glyphs.uni0073 = { ...glyphs.uni0045, char: "s" };
    glyphs.uni0061 = { ...glyphs.uni0046, char: "a" };
    cmap["0053"] = "uni0053";
    cmap["0073"] = "uni0073";
    cmap["0061"] = "uni0061";
  }
  const file = (cp: string, w: string) => join(KEPT, `${cp}-${w}.json`);
  const read = (cp: string, w: string) => JSON.parse(readFileSync(file(cp, w), "utf8"));
  const title = page.locator("#glyph-title");
  const cell = page.locator('#grid .cell[data-key="0053"]');
  const status = page.locator("#status");
  try {
    writeFileSync(lines, JSON.stringify(data));
    await page.goto("/#sample-lines/Regular/0073");
    await expect(title).toContainText("U+0053");
    await expect(cell).toHaveCount(1);
    await expect(cell.locator("span")).toHaveText("S");
    await expect(page.locator('#grid .cell[title="U+0073"]')).toHaveCount(0);
    await page.locator("#search").fill("a");
    await expect(title).toContainText("U+0061");
    for (const query of ["s", "S", "U+0053", "U+0073"]) {
      await page.locator("#search").fill("A");
      await expect(title).toContainText("U+0041");
      await page.locator("#search").fill(query);
      await expect(title).toContainText("U+0053");
    }
    await tab(page, "Glyph");
    const advance = page.locator('[data-k="advance"]');
    await advance.fill("900");
    await advance.press("Enter");
    await expect(status).toContainText("Saved");
    await expect(cell).toHaveClass(/edited/);
    for (const w of weights) {
      expect(read("0053", w).advance).toBe(900);
      expect(read("0073", w)).toEqual({ ...read("0053", w), char: "s", codepoint: "0073" });
      rmSync(file("0073", w));
    }

    await page.reload();
    await expect(page.locator("#notice")).toContainText("next save");
    await expect(cell).toHaveClass(/edited/);
    await page.locator("#filters").getByRole("button", { name: "Draft" }).click();
    await expect(page.locator("#grid .cell")).toHaveCount(1);
    await page.locator("#confirm").click();
    await expect(status).toContainText("S and s now have the same edits and versions");
    await expect(page.locator("#grid .cell")).toHaveCount(0);
    await page.locator("#filters").getByRole("button", { name: "Confirmed" }).click();
    await expect(cell).toHaveClass(/confirmed/);
    await expect(page.locator("#grid .cell")).toHaveCount(1);
    for (const w of weights) {
      const upper = read("0053", w);
      expect(upper.chosen).toBe("v1");
      expect(upper.tags).toHaveLength(1);
      expect(read("0073", w)).toEqual({ ...upper, char: "s", codepoint: "0073" });
    }
    await page.locator("#revert").click();
    await page.locator("#ask").getByRole("button", { name: "Revert both" }).click();
    await expect(page.locator("#grid .cell")).toHaveCount(0);
    expect(readdirSync(KEPT)).toEqual([]);
  } finally {
    writeFileSync(lines, before);
  }
});

test("a draft whose font drawing has changed says so on the canvas, and can be kept or given up with nothing lost", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const lines = join(folder("sample-lines"), "centre-lines.json");
  const before = readFileSync(lines, "utf8");
  const redraw = (to: string) => writeFileSync(lines, before.replaceAll("M707 653", to));
  const saved = () => JSON.parse(readFileSync(join(KEPT, "0026-Regular.json"), "utf8"));
  const cell = page.locator('#grid .cell[data-key="0026"]').first();
  const notice = page.locator("#moved");
  const canvas = () => page.locator("#canvas").boundingBox();
  try {
    await openAmpersand(page);
    await dragOn(page, [707, 653], [720, 640]);
    await expect(page.locator("#status")).toContainText("Saved");
    const draft = await path(page);
    await expect(notice).toBeHidden();
    await expect(cell).not.toHaveClass(/moved/);
    const place = await canvas();

    redraw("M700 660");
    await page.reload();
    await expect(notice).toContainText("Regular and Bold drawing of this glyph changed");
    await expect(cell).toHaveClass(/moved/);
    await expect(page.locator('#grid .cell[data-key="0038"]')).not.toHaveClass(/moved/);
    expect(await canvas()).toEqual(place);
    expect(await path(page)).toBe(draft);
    await shot(page, "39-font-drawing-changed.png");
    for (const [width, height] of [
      [390, 844],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => overflow(page)).toBe(0);
      const [box, stage] = [await notice.boundingBox(), await page.locator("#stage").boundingBox()];
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual((stage?.x ?? 0) + (stage?.width ?? 0));
    }
    await page.setViewportSize({ width: 1600, height: 1000 });

    await page.getByRole("button", { name: "Keep my draft" }).click();
    await expect(notice).toBeHidden();
    await expect(cell).not.toHaveClass(/moved/);
    await expect.poll(() => saved().keptOver?.[0]?.d).toContain("M700 660");
    expect(saved().strokes[0].d).toBe(draft);
    expect(saved().original[0].d).toBe(AMP);
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect.poll(() => saved().chosen).toBe("v1");
    const listed = JSON.parse(
      execFileSync("node", ["scripts/confirmed.ts", "sample-lines", "--json"], { env: { ...process.env, ...ENV }, encoding: "utf8" }),
    );
    expect(listed[0].original[0].d).toContain("M700 660");
    await page.reload();
    await expect(page.locator("#status")).toContainText("Edited");
    await expect(notice).toBeHidden();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => saved().strokes[0].d).not.toBe(draft);
    const moved = saved().strokes[0].d;

    redraw("M690 670");
    await page.reload();
    await expect(notice).toBeVisible();
    await page.getByRole("button", { name: "Use the font's new drawing" }).click();
    await expect(notice).toBeHidden();
    await expect(cell).not.toHaveClass(/moved/);
    expect(await path(page)).toMatch(/^M690 670 /);
    await expect.poll(() => saved().strokes[0].d).toMatch(/^M690 670 /);
    expect(saved().original[0].d).toMatch(/^M690 670 /);
    expect(saved().keptOver).toBeUndefined();
    expect(saved().tags).toMatchObject([
      { name: "v1", strokes: [{ d: draft }] },
      { name: "draft before font change", strokes: [{ d: moved }] },
    ]);
    await tab(page, "Versions");
    await expect(page.locator("#versions")).toContainText("draft before font change");
    await page.reload();
    await expect(page.locator("#status")).toContainText("Edited");
    await expect(notice).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    writeFileSync(lines, before);
  }
});

test("the widest and narrowest, tallest and shortest of a set are drawn over the glyph, off until asked for, and kept with the font", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const kept = () => JSON.parse(readFileSync(join(folder("sample-lines"), "font.json"), "utf8"));
  const lines = (which: string) =>
    page.locator(`#canvas line[data-x="${which}"]`).evaluateAll((all) => all.map((l) => Number(l.getAttribute("x1"))));
  await openAmpersand(page);
  await expect(page.locator("#canvas line.x")).toHaveCount(0);
  await tab(page, "Ghosts");
  await expect(page.locator("#compare-sets button")).toHaveText(["Capitals", "Figures", "Kana"]);
  await expect(page.locator("#cmp-widest")).toHaveValue("W");
  await expect(page.locator("#size-widest")).toContainText("units · this glyph -");
  await expect(page.locator("#canvas line.x")).toHaveCount(0);
  const canvas = await page.locator("#canvas").boundingBox();

  await page.locator("#extremes-show").click();
  await expect(page.locator("#canvas line.x")).toHaveCount(8);
  await expect(page.locator("#canvas line.x.most")).toHaveCount(4);
  const narrowest = await page.locator("#cmp-narrowest").inputValue();
  const [left, right] = (await lines("widest")) as [number, number];
  await expect(page.locator("#size-widest")).toContainText(`${Math.round((right - left) * 10) / 10} units`);
  await expect(page.locator("#canvas text.x.least").first()).toContainText(`narrowest ${narrowest} · `);
  await expect.poll(() => kept().view?.extremes).toBe(true);

  await page.locator("#cmp-widest").fill("8");
  await page.locator("#cmp-widest").press("Enter");
  await expect(page.locator("#canvas text.x.most").first()).toContainText("widest 8 · ");
  await expect.poll(() => kept().compare).toEqual({ widest: "8" });
  await page.locator("#compare-sets").getByRole("button", { name: "Figures" }).click();
  await expect(page.locator("#cmp-widest")).toHaveValue(/^[28]$/);
  await expect.poll(() => kept().compare).toEqual({ set: "figures" });
  expect(await page.locator("#canvas").boundingBox()).toEqual(canvas);

  await page.reload();
  await expect(page.locator("#canvas line.x")).toHaveCount(8);
  await expect(page.locator("#compare-sets button.on")).toHaveText("Figures");
  await shot(page, "40-widest-and-narrowest.png");
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => overflow(page)).toBe(0);
  }

  await page.getByRole("button", { name: "Sample Outline" }).click();
  await expect(page.locator("#glyph-title")).toContainText("Sample Outline Regular");
  await expect(page.locator("#canvas line.x")).toHaveCount(0);
  await expect(page.locator("#cmp-widest")).toHaveValue("R");
  await expect(page.locator("#cmp-narrowest")).toHaveValue("A");
  await expect(page.locator("#size-widest")).toContainText("675 units");
  expect(errors).toEqual([]);
});

test("true centres: the ink's and the frame's, with the distance between, and a button that centres the ink, kept with the font", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const kept = () => JSON.parse(readFileSync(join(folder("sample-lines"), "font.json"), "utf8"));
  const at = async (which: string) =>
    Number(await page.locator(`#canvas line[data-c="${which}"]`).getAttribute(which.endsWith("x") ? "x1" : "y1"));
  const centre = page.getByRole("button", { name: "Centre the ink across" });
  await openAmpersand(page);
  await expect(page.locator("#canvas line.centre")).toHaveCount(0);
  await tab(page, "Glyph");
  await expect(centre).toBeDisabled();
  await page.locator('[data-k="side-l"]').fill("102");
  await page.locator('[data-k="side-l"]').press("Enter");
  await expect(page.locator("#centres")).toContainText(/ink (19\.\d+|20) right of the frame/);
  const canvas = await page.locator("#canvas").boundingBox();

  await page.locator("#view-centres").click();
  await expect(page.locator("#canvas line.centre")).toHaveCount(4);
  expect((await at("inked-x")) - (await at("frame-x"))).toBeCloseTo(20, 0);
  expect(await at("frame-y")).toBe(350);
  await expect(page.locator("#canvas text.centre.frame").first()).toContainText(/ink (19\.\d+|20) right of the frame/);
  await expect.poll(() => kept().view?.centres).toBe(true);
  expect(await page.locator("#canvas").boundingBox()).toEqual(canvas);
  await shot(page, "41-true-centres.png");

  const draft = await path(page);
  await centre.click();
  await expect(page.locator("#centres")).toContainText("Across: ink");
  await expect(centre).toBeDisabled();
  await expect(page.locator('[data-k="side-l"]')).toHaveValue("82");
  await expect(page.locator('[data-k="side-r"]')).toHaveValue("82");
  expect(await path(page)).toBe(draft);
  expect((await at("inked-x")) - (await at("frame-x"))).toBeCloseTo(0, 0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator('[data-k="side-l"]')).toHaveValue("102");

  await page.reload();
  await expect(page.locator("#canvas line.centre")).toHaveCount(4);
  await expect(page.locator("#view-centres")).toHaveClass(/on/);
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => overflow(page)).toBe(0);
  }

  await page.getByRole("button", { name: "Sample Outline" }).click();
  await expect(page.locator("#glyph-title")).toContainText("Sample Outline Regular");
  await expect(page.locator("#canvas line.centre")).toHaveCount(0);
  await tab(page, "Glyph");
  const before = await path(page);
  await page.locator('[data-k="advance"]').fill("900");
  await page.locator('[data-k="advance"]').press("Enter");
  await centre.click();
  await expect(page.locator("#centres")).toContainText("centred");
  expect(await path(page)).not.toBe(before);
  const box = docBounds(docFromOutline(await path(page), 900)) as { x0: number; x1: number };
  expect((box.x0 + box.x1) / 2).toBeCloseTo(450, 0);
  expect(errors).toEqual([]);
});

/** The labels written straight on the canvas that run past its right edge. */
const cutLabels = (page: Page) =>
  page.evaluate(() => {
    const edge = (document.getElementById("canvas") as Element).getBoundingClientRect().right;
    return [...document.querySelectorAll("#canvas > text")]
      .filter((t) => t.getBoundingClientRect().left < edge && t.getBoundingClientRect().right > edge + 0.5)
      .map((t) => t.textContent);
  });

test("the glyph's title and the save message each have their own room, and no canvas label runs past the edge", async ({ page }) => {
  await openAmpersand(page);
  await page.locator("#view-centres").click();
  const box = async (id: string) => (await page.locator(id).boundingBox()) as { x: number; y: number; width: number; height: number };
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => overflow(page)).toBe(0);
    const title = await box("#glyph-title");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#status")).toContainText("Saved");
    const [status, readout, stage] = [await box("#status"), await box("#foot"), await box("#stage")];
    expect(status.y).toBeGreaterThan(title.y + title.height);
    expect(status.x + status.width).toBeLessThanOrEqual(stage.x + stage.width);
    expect(readout.x + readout.width).toBeLessThanOrEqual(stage.x + stage.width);
    expect((await box("#glyph-title")).y).toBe(title.y);
    expect(await page.locator("#glyph-title").evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    await expect.poll(() => cutLabels(page)).toEqual([]);
  }
});

test("compare two drawings of a glyph side by side and over each other, with what differs, and nothing editable until it is left", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const file = () => readFileSync(join(KEPT, "0026-Regular.json"), "utf8");
  await openAmpersand(page);
  await dragOn(page, [707, 653], [740, 653]);
  await expect(page.locator("#status")).toContainText("Saved");
  await tab(page, "Versions");
  await page.getByRole("button", { name: "Tag", exact: true }).click();
  await expect.poll(() => JSON.parse(file()).tags?.length).toBe(1);
  await expect(page.locator(".pick").first().getByRole("button")).toHaveText(["The font's drawing", "Draft", "v1"]);
  const saved = file();
  const viewBox = await page.locator("#canvas").getAttribute("viewBox");
  const canvas = await page.locator("#canvas").boundingBox();

  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.locator("#versus")).toBeVisible();
  await expect(page.locator("#canvas .va text")).toContainText("A: The font's drawing");
  await expect(page.locator("#canvas .vb text")).toContainText("B: Draft");
  await expect(page.locator("#differences")).toContainText("Points moved: 1, by 33 units at most");
  await expect(page.locator("#differences")).toContainText("Advance: 869 → ");
  await expect(page.locator("#canvas .pt")).toHaveCount(0);
  await expect(page.locator("#canvas g.ghost")).toHaveCount(0);
  expect(await page.locator("#canvas").boundingBox()).toEqual(canvas);
  const lefts = () => page.locator("#canvas .adv").evaluateAll((all) => all.map((l) => Number(l.getAttribute("x1"))));
  const side = await lefts();
  expect(side[2] as number).toBeGreaterThan(side[1] as number);
  await shot(page, "42-compare-side-by-side.png");

  for (const id of ["#undo", "#confirm", "#revert", "#tool-pen"]) await expect(page.locator(id)).toBeDisabled();
  await expect(page.locator("#panel-glyph")).toHaveAttribute("inert", "");
  for (const key of ["ArrowRight", "Backspace", "ControlOrMeta+z", "ControlOrMeta+a", "p", "w", "]", "l", "f"])
    await page.keyboard.press(key);
  await dragOn(page, [300, 300], [500, 500]);
  await clickOn(page, 300, 300, 2);
  await page.waitForTimeout(500);
  expect(file()).toBe(saved);
  await expect(page.locator("#glyph-title")).toContainText("Sample Lines Regular");

  await page.getByRole("button", { name: "Over each other" }).click();
  const over = await lefts();
  expect(over[2]).toBeCloseTo(over[0] as number, 0);
  await page.locator(".pick").first().getByRole("button", { name: "v1" }).click();
  await expect(page.locator("#differences")).toContainText("Points moved: none");
  await shot(page, "43-compare-over.png");
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => overflow(page)).toBe(0);
  }
  await page.setViewportSize({ width: 1600, height: 1000 });

  await page.getByRole("button", { name: "Leave compare" }).click();
  await expect(page.locator("#versus")).toBeHidden();
  await expect(page.locator("#canvas .va")).toHaveCount(0);
  await expect(page.locator("#canvas")).toHaveAttribute("viewBox", viewBox as string);
  await expect(page.locator("#panel-glyph")).not.toHaveAttribute("inert", "");
  await expect(page.locator("#tool-pen")).toBeEnabled();
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#versus")).toBeHidden();
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page.locator('#grid .cell[title="U+0038"]').click();
  await expect(page.locator("#versus")).toBeHidden();
  await expect(page.locator("#glyph-title")).toContainText("U+0038");
  expect(errors).toEqual([]);
});

test("lock a ghost as a reference: it cannot be opened or selected, is dragged anywhere, snaps points and can be put back", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const locksKept = () => JSON.parse(readFileSync(join(KEPT, "..", "font.json"), "utf8")).view?.locks;
  await openAmpersand(page);
  await page.locator("#ghosts").fill("8");
  await tab(page, "Ghosts");
  const ghost = page.locator("#canvas g.ghost");
  const where = async () => ((await ghost.getAttribute("transform")) as string).match(/-?[\d.]+/g)?.map(Number) as number[];
  const usual = await where();
  await page.getByRole("button", { name: "Lock 8" }).click();
  await expect(page.locator("#canvas g.ghost.locked")).toHaveCount(1);
  await expect(page.locator("#canvas text.gh")).toHaveText("8 · locked");
  await expect(page.locator("#locks")).toContainText("In its usual place");

  /** A point of the reference, in design units. */
  const pointOfGhost = () =>
    page
      .locator("#canvas g.ghost .cl")
      .first()
      .evaluate((e) => {
        const at = (e as SVGPathElement).getPointAtLength(0);
        const moved = (e.parentElement as unknown as SVGGElement).transform.baseVal.consolidate()?.matrix as DOMMatrix;
        return [at.x + moved.e, at.y + moved.f] as [number, number];
      });
  const [x, y] = await pointOfGhost();
  await dragOn(page, [x, y], [x + 60, y - 40]);
  const moved = await where();
  expect(moved[0]).toBeCloseTo((usual[0] as number) + 60, -1);
  expect(moved[1]).toBeCloseTo(-40, -1);
  await expect(page.locator("#locks")).toContainText(/Offset x 6\d|Offset x 5\d/);
  await expect.poll(() => Object.keys(locksKept() ?? {})).toEqual(["0038"]);

  const [gx, gy] = await pointOfGhost();
  await clickOn(page, gx, gy, 2);
  await expect(page.locator("#notice")).toContainText("8 is locked");
  await expect(page.locator("#glyph-title")).toContainText("U+0026");
  await page.locator("#set button", { hasText: "8" }).click();
  await page.keyboard.press("]");
  await expect(page.locator("#glyph-title")).toContainText("U+0026");
  await clickOn(page, gx, gy);
  await tab(page, "Selection");
  await expect(page.locator("#ref")).toContainText("from 8");

  // The end of the ampersand's line lands exactly on the reference's point when it is dropped close by.
  await dragOn(page, [707, 653], [gx + 3, gy + 2]);
  await expect(page.locator("#status")).toContainText("Saved");
  const draft = JSON.parse(readFileSync(join(KEPT, "0026-Regular.json"), "utf8"));
  const ends = draft.strokes.flatMap((s: { d: string }) => s.d.match(/-?[\d.]+ -?[\d.]+/g) ?? []);
  const near = ends
    .map((p: string) => p.split(" ").map(Number))
    .map(([a, b]: number[]) => Math.hypot((a as number) - gx, (b as number) - gy));
  expect(Math.min(...near)).toBeLessThan(1);
  expect(await where()).toEqual(moved);

  await page.reload();
  await expect(page.locator("#canvas g.ghost.locked")).toHaveCount(1);
  expect(await where()).toEqual(moved);
  await tab(page, "Ghosts");
  await shot(page, "44-locked-reference.png");
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => overflow(page)).toBe(0);
  }
  await page.getByRole("button", { name: "Put it back" }).click();
  await expect(page.locator("#locks")).toContainText("In its usual place");
  await page.getByRole("button", { name: "Unlock 8" }).click();
  await expect(page.locator("#canvas g.ghost.locked")).toHaveCount(0);
  await expect.poll(() => locksKept()).toBeUndefined();
  await page.locator("#set button", { hasText: "8" }).click();
  await expect(page.locator("#glyph-title")).toContainText("U+0038");
  expect(errors).toEqual([]);
});

test("make a comparison sheet, save it in the font's folder without writing over one, and download it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const sheets = join(KEPT, "..", "sheets");
  await openAmpersand(page);
  await dragOn(page, [707, 653], [760, 690]);
  await expect(page.locator("#status")).toContainText("Saved");
  const canvas = await page.locator("#canvas").boundingBox();
  await page.getByRole("button", { name: "Sheet", exact: true }).click();
  const save = page.locator("#sheet-save");
  await expect(save).toBeEnabled();
  const size = () => page.locator("#sheet-image").evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight]);
  await expect.poll(async () => (await size())[0]).toBe(1600);
  const short = (await size())[1] as number;
  await page.locator("#sheet-chars").fill("&8ABCDEFGHIJ");
  await expect(save).toBeEnabled();
  await expect.poll(async () => (await size())[1]).toBeGreaterThan(short);
  await page.locator("#sheet-name").fill("first look");
  expect(existsSync(sheets)).toBe(false);

  await save.click();
  await expect(page.locator("#sheet-said")).toContainText("-first look.png");
  const [name] = readdirSync(sheets);
  expect(name).toMatch(/^\d{4}-\d{2}-\d{2}-first look\.png$/);
  const first = readFileSync(join(sheets, name as string));
  expect(first.subarray(1, 4).toString()).toBe("PNG");
  await save.click();
  await expect(page.locator("#sheet-said")).toContainText("-first look-2.png");
  expect(readFileSync(join(sheets, name as string))).toEqual(first);

  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#sheet-download").click()]);
  expect(download.suggestedFilename()).toBe(name);
  expect(readFileSync(await download.path())).toEqual(first);

  await page.locator("#sheet-name").fill("../up");
  await save.click();
  await expect(page.locator("#sheet-said")).toContainText("Could not save the sheet");
  expect(readdirSync(sheets)).toHaveLength(2);
  await page.locator("#sheet-name").fill("first look");
  await shot(page, "45-sheet.png");
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => overflow(page)).toBe(0);
    expect(await page.locator("#sheet").evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0);
  }
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.locator("#sheet-close").click();
  await expect(page.locator("#sheet")).toBeHidden();
  expect(await page.locator("#canvas").boundingBox()).toEqual(canvas);
  rmSync(sheets, { recursive: true, force: true });
  expect(errors).toEqual([]);
});

test("a failed revert keeps the unsaved edit even when one weight was already removed", async ({ page }) => {
  await openAmpersand(page);
  await tab(page, "Glyph");
  const advance = page.locator('[data-k="advance"]');
  await advance.fill("900");
  await advance.press("Enter");
  await expect(page.locator("#status")).toContainText("Saved");
  const bold = join(KEPT, "0026-Bold.json");
  rmSync(bold);
  mkdirSync(bold);
  page.once("dialog", (d) => d.accept());
  await advance.evaluate((input: HTMLInputElement) => {
    input.value = "901";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    document.getElementById("revert")?.click();
  });
  await expect(page.locator("#status")).toContainText("Could not revert");
  expect(existsSync(join(KEPT, "0026-Regular.json"))).toBe(false);
  rmSync(bold, { recursive: true });
  await page.locator("#search").fill("A");
  await expect(page.locator("#glyph-title")).toContainText("U+0041");
  for (const w of ["Regular", "Bold"]) {
    expect(JSON.parse(readFileSync(join(KEPT, `0026-${w}.json`), "utf8")).advance).toBe(901);
  }
});

test("closing sends the newest edit while the first save is still on its way", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  let delayed = false;
  await page.route("**/api/edits/sample-lines/0026-Regular*", async (route) => {
    if (!delayed) {
      delayed = true;
      await held;
    }
    await route.continue();
  });
  try {
    await openAmpersand(page);
    await tab(page, "Glyph");
    const advance = page.locator('[data-k="advance"]');
    await advance.fill("900");
    await advance.press("Enter");
    await expect.poll(() => delayed).toBe(true);
    await advance.evaluate((input: HTMLInputElement) => {
      input.value = "901";
      input.dispatchEvent(new Event("change", { bubbles: true }));
      window.dispatchEvent(new Event("beforeunload"));
    });
    await expect(page.locator("#status")).toContainText("Saved");
    const late = page.waitForResponse((r) => r.url().includes("0026-Regular") && r.status() === 409);
    release();
    await late;
    expect(JSON.parse(readFileSync(join(KEPT, "0026-Regular.json"), "utf8")).advance).toBe(901);
  } finally {
    release();
  }
});

test("a save that finishes late does not take the place of what was said since", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  await page.route("**/api/edits/sample-lines/0026-*", async (route) => {
    if (route.request().method() === "PUT") await held;
    await route.continue();
  });
  await openAmpersand(page);
  await clickOn(page, 202, 278);
  await page.keyboard.press("l");
  await expect(page.locator("#status")).toHaveText("Saving…");
  await dragOn(page, [202, 278], [240, 300]);
  await expect(page.locator("#notice")).toContainText("Locked points stay");
  const notice = await page.locator("#notice").boundingBox();
  release();
  await expect(page.locator("#status")).toContainText("Saved");
  await expect(page.locator("#notice")).toContainText("Locked points stay");
  expect(await page.locator("#notice").boundingBox()).toEqual(notice);
  await page.keyboard.press("Escape");
  await expect(page.locator("#notice")).toBeHidden();
  await expect(page.locator("#status")).toContainText("Saved");
});

test("the grid shows the letter under each symbol until told not to, and remembers it with the font", async ({ page }) => {
  await openAmpersand(page);
  const button = page.locator("#view-names");
  const label = page.locator('#grid .cell[title="U+0048"] small');
  await expect(label).toHaveText("H");
  await expect(label).toBeVisible();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  expect(await label.evaluate((e) => getComputedStyle(e).fontFamily)).toContain("system-ui");
  const fits = await label.evaluate((e) => {
    const [a, b] = [e.getBoundingClientRect(), (e.parentElement as HTMLElement).getBoundingClientRect()];
    return a.top > b.top && a.bottom <= b.bottom;
  });
  expect(fits).toBe(true);
  const json = join(folder("sample-lines"), "font.json");
  await button.click();
  await expect(label).toHaveCount(0);
  await expect.poll(() => JSON.parse(readFileSync(json, "utf8")).view?.names).toBe(false);
  await page.reload();
  await expect(page.locator('#grid .cell[title="U+0048"]')).toBeVisible();
  await expect(label).toHaveCount(0);
  await button.click();
  await expect(label).toHaveText("H");
});

test("a dot is selected by a click inside it and deleted whole, and a bar with Shift and Delete", async ({ page }) => {
  const file = join(folder("sample-lines"), "centre-lines.json");
  const before = readFileSync(file, "utf8");
  const lines = JSON.parse(before);
  const dot = "M270 70 C270 108 238 140 200 140 C162 140 130 108 130 70 C130 32 162 0 200 0 C238 0 270 32 270 70 Z";
  lines.weights.Regular.glyphs.uni0048.strokes = [
    { d: "M0 0 V700", weight: 120, gain: null, width: 120, trim: null, m: null },
    { d: dot, weight: 0, gain: null, width: 0, trim: null, m: null },
    { d: dot.replace(/(\d+) (\d+)/g, (_, x, y) => `${x} ${Number(y) + 560}`), weight: 0, gain: null, width: 0, trim: null, m: null },
  ];
  writeFileSync(file, JSON.stringify(lines));
  try {
    await page.goto("/#sample-lines/Regular/0048");
    await expect(page.locator("#glyph-title")).toContainText("U+0048");
    const rows = page.locator("#strokes .stroke");
    await expect(rows).toHaveCount(3);

    await clickOn(page, 200, 70);
    await expect(page.locator("#sel")).toContainText("4 points");
    await page.keyboard.press("Delete");
    await expect(rows).toHaveCount(2);
    expect(await path(page, 1)).toContain("630");
    await page.locator("#undo").click();
    await expect(rows).toHaveCount(3);

    await clickOn(page, 270, 70);
    await expect(page.locator("#sel")).toContainText("Delete point");
    await page.locator('[data-a="del-shape"]').click();
    await expect(rows).toHaveCount(2);

    await clickOn(page, 270, 630);
    await page.keyboard.press("l");
    await page.keyboard.press("Shift+Delete");
    await expect(page.locator("#notice")).toContainText("locked points");
    await expect(rows).toHaveCount(2);
    await page.keyboard.press("l");

    await clickOn(page, 0, 350);
    await page.keyboard.press("Shift+Delete");
    await expect(rows).toHaveCount(1);
    await expect(page.locator("#status")).toContainText("Saved");
    const saved = JSON.parse(readFileSync(join(KEPT, "0048-Regular.json"), "utf8"));
    expect(saved.strokes).toHaveLength(1);
    expect(saved.strokes[0].width).toBe(0);
  } finally {
    writeFileSync(file, before);
  }
});

test("the grid, the strip and the side bar draw a character from the saved work on it, not from the built font", async ({ page }) => {
  await openAmpersand(page);
  const cell = page.locator('#grid .cell[title="U+0026"]');
  const drawn = cell.locator("svg.symbol path.ink");
  await expect(drawn).toHaveCount(0);
  await dragOn(page, [707, 653], [720, 640]);
  await expect(drawn.first()).toHaveAttribute("d", /720 640/);
  await expect(page.locator("#set button.on svg.symbol path.ink").first()).toHaveAttribute("d", /720 640/);
  await expect(page.locator("#glyph-info .big svg.symbol path.ink").first()).toHaveAttribute("d", /720 640/);
  await expect(page.locator("#status")).toContainText("Saved");

  await page.reload();
  await expect(drawn.first()).toHaveAttribute("d", /720 640/);
  await expect(cell.locator("> span")).toHaveText("&");
  await expect(page.locator('#grid .cell[title="U+0048"] svg')).toHaveCount(0);
  await page.locator('#grid .cell[title="U+0048"]').click();
  await expect(drawn.first()).toHaveAttribute("d", /720 640/);

  await cell.click();
  page.once("dialog", (d) => d.accept());
  await page.locator("#revert").click();
  await expect(drawn).toHaveCount(0);
  await expect(cell.locator("> span")).toHaveText("&");
});

test("holding Space shows the letters filled and nothing else", async ({ page }) => {
  await openAmpersand(page);
  await page.locator("#other").getByRole("button", { name: "Beside" }).click();
  await expect(page.locator("#canvas g.other")).toHaveCount(2);
  await page.keyboard.press("f");
  await expect(page.locator("#canvas .own")).toHaveCount(0);
  await page.keyboard.down("Space");
  await expect(page.locator("#canvas")).toHaveClass(/filled/);
  await expect(page.locator("#canvas path.own").first()).toHaveCSS("stroke", "rgb(16, 29, 41)");
  await expect(page.locator("#canvas g.ghost path.ink").first()).toHaveCSS("stroke-opacity", "1");
  for (const hidden of ["rect.pt, circle.pt", "path.cl", ".guide", ".metric", ".rulers"])
    await expect(page.locator(`#canvas :is(${hidden})`).first()).toBeHidden();
  await shot(page, "50-filled.png");
  await page.keyboard.up("Space");
  await expect(page.locator("#canvas")).not.toHaveClass(/filled/);
  await expect(page.locator("#canvas path.cl").first()).toBeVisible();
  await expect(page.locator("#canvas .own")).toHaveCount(0);
});

test("Check rings the small slips, follows the edit, lists the glyphs and can be put away", async ({ page }) => {
  await page.goto("/#sample-lines/Regular/0048");
  await expect(page.locator("#glyph-title")).toContainText("U+0048");
  const marks = page.locator("#canvas circle.mark");
  await expect(marks).toHaveCount(0);
  await tab(page, "Glyph");
  await page.locator('[data-k="d:0"]').fill("M70 0 V700 M530 0 V700 M70 350 H612");
  await page.locator('[data-k="d:0"]').blur();
  await expect(marks).toHaveCount(1);
  await expect(page.locator("#canvas text.mk")).toHaveText("end sticks out 12");
  await shot(page, "51-check.png");
  await page.locator("#filters").getByRole("button", { name: "To check" }).click();
  await expect(page.locator('#grid .cell[title^="U+0048"]')).toBeVisible();
  await expect(page.locator('#grid .cell[title^="U+0045"]')).toHaveCount(0);
  await page.keyboard.press("c");
  await expect(marks).toHaveCount(0);
  await expect(page.locator("#view-marks")).not.toHaveClass(/on/);
  const kept = () => JSON.parse(readFileSync(join(folder("sample-lines"), "font.json"), "utf8"));
  await expect.poll(() => kept().view?.marks).toBe(false);
  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("U+0048");
  await expect(marks).toHaveCount(0);
  await page.locator("#view-marks").click();
  await expect(marks).toHaveCount(1);
  await page.getByRole("button", { name: "Sample Outline" }).click();
  await expect(page.locator("#view-marks")).toBeHidden();
});

test("To check follows edits, undo, saved drawings and reverts without changing the filter", async ({ page }) => {
  await page.goto("/#sample-lines/Regular/0045");
  const title = page.locator("#glyph-title");
  const cell = page.locator('#grid .cell[data-key="0048"]');
  await expect(title).toContainText("U+0045");
  await page.locator("#filters").getByRole("button", { name: "To check" }).click();
  await expect(cell).toHaveCount(0);
  await page.locator("#search").fill("H");
  await expect(title).toContainText("U+0048");
  await tab(page, "Glyph");
  await page.locator('[data-k="d:0"]').fill("M70 0 V700 M530 0 V700 M70 350 H612");
  await page.locator('[data-k="d:0"]').blur();
  await expect(cell).toBeVisible();
  await page.locator("#undo").click();
  await expect(cell).toHaveCount(0);
  await page.locator("#redo").click();
  await expect(cell).toBeVisible();
  await page.locator("#search").fill("E");
  await expect(title).toContainText("U+0045");
  await cell.click();
  await expect(title).toContainText("U+0048");
  page.once("dialog", (d) => d.accept());
  await page.locator("#revert").click();
  await expect(cell).toHaveCount(0);
  await page.locator("#search").fill("A");
  await expect(title).toContainText("U+0041");
  await expect(cell).toHaveCount(0);
});

test("space a glyph by dragging its edges and by typing sums", async ({ page }) => {
  await page.goto("/#sample-lines/Regular/0048");
  await expect(page.locator("#glyph-title")).toContainText("U+0048");
  await tab(page, "Glyph");
  const left = page.locator('[data-k="side-l"]');
  const right = page.locator('[data-k="side-r"]');
  // H is drawn from 0 to 600 across, with 50 on each side: the edges are at -50 and 650.
  await expect(left).toHaveValue("50");
  const over = await client(page, 650, 200);
  await page.mouse.move(over.x, over.y);
  await expect(page.locator("#canvas")).toHaveClass(/edge/);
  await dragOn(page, [650, 200], [690, 200]);
  await expect(right).toHaveValue("90");
  await expect(left).toHaveValue("50");
  await dragOn(page, [-50, 200], [-80, 200]);
  await expect(left).toHaveValue("80");
  await expect(right).toHaveValue("90");
  await shot(page, "52-spacing.png");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(left).toHaveValue("50");

  const type = async (box: typeof left, text: string) => {
    await box.fill(text);
    await box.press("Enter");
  };
  await type(left, "+10");
  await expect(left).toHaveValue("60");
  await type(left, "=E+5");
  await expect(left).toHaveValue("50");
  await type(right, "=|E");
  await expect(right).toHaveValue("45");
  await type(right, "wide");
  await expect(right).toHaveValue("45");
  await expect(page.locator("#notice")).toContainText("=n");
  await right.click();
  await right.press("ArrowUp");
  await right.press("Shift+ArrowUp");
  await expect(right).toHaveValue("56");

  await type(left, "50.25");
  await dragOn(page, [656, 200], [676, 200]);
  await expect(page.locator('[data-k="advance"]')).toHaveAttribute("placeholder", "726.25 auto");
  await expect(page.locator("#preview rect.pick.on").first()).toHaveAttribute("width", "726.25");
});

test("dragging the advance of an empty glyph gives it a width in one undo step", async ({ page }) => {
  await page.goto("/#sample-lines/Regular/0020");
  await expect(page.locator("#glyph-title")).toContainText("U+0020");
  await tab(page, "Glyph");
  const advance = page.locator('[data-k="advance"]');
  await advance.fill("");
  await advance.press("Enter");
  await expect(advance).toHaveAttribute("placeholder", "0 auto");
  await dragOn(page, [0, 200], [120, 200]);
  await expect(advance).toHaveValue("120");
  await page.locator("#undo").click();
  await expect(advance).toHaveValue("");
  await page.locator("#redo").click();
  await expect(advance).toHaveValue("120");
});

for (const change of ["a newer edit", "a different font"]) {
  test(`a late spacing copy cannot overwrite ${change} or add an undo step`, async ({ page }) => {
    await page.goto("/#sample-outline/Regular/0041");
    const title = page.locator("#glyph-title");
    await expect(title).toContainText("U+0041");
    await tab(page, "Glyph");
    const advance = page.locator('[data-k="advance"]');
    const url = "**/api/fonts/sample-outline/Regular/outlines?*keys=0046";
    const held = Promise.withResolvers<void>();
    await page.route(url, async (route) => {
      await held.promise;
      await route.continue();
    });
    const pending = page.waitForRequest(url);
    await advance.fill("=F");
    await advance.press("Enter");
    await pending;
    if (change === "a newer edit") {
      await advance.fill("777");
      await advance.press("Enter");
    } else {
      await page.locator('#fonts [data-font="sample-lines"]').click();
      await expect(title).toContainText("Sample Lines Regular");
      await page.locator("#search").fill("A");
      await expect(title).toContainText("U+0041");
    }
    const response = page.waitForResponse(url);
    held.resolve();
    await (await response).finished();
    if (change === "a newer edit") {
      await expect(advance).toHaveValue("777");
      await page.locator("#undo").click();
      await expect(advance).toHaveValue("580");
    }
    await expect(page.locator("#undo")).toBeDisabled();
  });
}

test("a failed save leaves the previous letter and weight selected after a preview click", async ({ page }) => {
  await page.goto("/#sample-lines/Regular/0048");
  await expect(page.locator("#glyph-title")).toContainText("U+0048");
  await page.locator("#preview-text").fill("HM");
  await tab(page, "Glyph");
  await page.route("**/api/edits/sample-lines/*", (route) => route.abort());
  const left = page.locator('[data-k="side-l"]');
  await left.fill("77");
  await left.press("Enter");
  await page.locator('#preview rect.pick[data-k="004D"][data-w="Bold"]').click();
  await expect(page.locator("#status")).toContainText("Could not save");
  await expect(page.locator("#preview rect.pick.on")).toHaveAttribute("data-k", "0048");
  await expect(page.locator("#preview rect.pick.on")).toHaveAttribute("data-w", "Regular");
  await expect(left).toHaveValue("77");
  await page.unroute("**/api/edits/sample-lines/*");
});

test("click a letter of the preview text to edit it, in that row's weight", async ({ page }) => {
  await page.goto("/#sample-lines/Regular/0048");
  await expect(page.locator("#glyph-title")).toContainText("U+0048");
  await page.locator("#preview-text").fill("HAM");
  const picks = page.locator("#preview rect.pick");
  await expect(picks).toHaveCount(6);
  await expect(page.locator("#preview rect.pick.on")).toHaveAttribute("data-k", "0048");
  await page.locator('#preview rect.pick[data-k="004D"][data-w="Regular"]').click();
  await expect(page.locator("#glyph-title")).toContainText("U+004D");
  await expect(page.locator("#preview rect.pick.on")).toHaveAttribute("data-k", "004D");
  await page.locator('#preview rect.pick[data-k="0041"][data-w="Bold"]').click();
  await expect(page.locator("#glyph-title")).toContainText("U+0041");
  await expect(page.locator("#glyph-title")).toContainText("Sample Lines Bold");
  await expect(page.locator("#preview rect.pick.on")).toHaveAttribute("data-w", "Bold");
  await shot(page, "53-preview-pick.png");
});
