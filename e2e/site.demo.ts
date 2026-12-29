import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { placesFromEnv } from "../server/fonts.ts";
import { readGlyphs, readGuides, resolveFont } from "../server/store.ts";
import { parsePath } from "../src/geometry.ts";
import { docFromEdit, type EditFile } from "../src/model.ts";
import { fontBytes } from "../test/made-up-font.ts";

/** Anything the pages asked for that is not on the site's own address, and anything that went wrong. */
let away: string[] = [];
let wrong: string[] = [];

/** The footer's pictures: the family keeps them once, on the address the published site is on too. */
const CARDS = /^https:\/\/johnmorrisdotca\.github\.io\/kazoku-ui\/cards\/(wide\/)?[a-z0-9-]+\.webp$/;

test.beforeEach(async ({ context, baseURL }) => {
  away = [];
  wrong = [];
  await context.route(CARDS, (route) => route.fulfill({ path: "site/editor.png", contentType: "image/png" }));
  context.on("request", (r) => {
    const url = r.url();
    if (!url.startsWith(`${baseURL}/`) && !url.startsWith(`blob:${baseURL}/`) && !url.startsWith("data:") && !CARDS.test(url))
      away.push(url);
    if (new URL(url).pathname.startsWith("/api/")) away.push(url);
  });
  context.on("page", (page) => watch(page));
});
const watch = (page: Page) => {
  page.on("pageerror", (e) => wrong.push(e.message));
  page.on("console", (m) => m.type() === "error" && wrong.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && wrong.push(`${r.status()} ${r.url()}`));
  page.on("dialog", (d) => {
    wrong.push(`dialog: ${d.message()}`);
    d.dismiss();
  });
};
test.afterEach(() => {
  expect(away).toEqual([]);
  expect(wrong).toEqual([]);
});

const openEditor = async (page: Page, hash = "asanova/Regular/0041") => {
  await page.goto(`try.html#${hash}`);
  await expect(page.locator("#glyph-title")).toContainText("Asanova Regular");
};
const path = (page: Page) => page.locator('[data-k="d:0"]').inputValue();

/** The names of everything the site has kept in this browser. */
const kept = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((done) => {
        const open = indexedDB.open("moji-editor", 1);
        open.onsuccess = () => {
          const all = open.result.transaction("files").objectStore("files").getAllKeys();
          all.onsuccess = () => {
            open.result.close();
            done(all.result as string[]);
          };
        };
      }),
  );

/** Drag the first point of the open glyph a little, and wait until it is kept. */
async function dragPoint(page: Page) {
  const before = await path(page);
  const node = parsePath(before)[0]?.nodes[0] as { x: number; y: number };
  const at = await page.evaluate(
    ([x, y]) => {
      const svg = document.getElementById("canvas") as unknown as SVGSVGElement;
      const vb = svg.viewBox.baseVal;
      const r = svg.getBoundingClientRect();
      return { x: r.left + (((x as number) - vb.x) * r.width) / vb.width, y: r.top + (((y as number) - vb.y) * r.height) / vb.height };
    },
    [node.x, node.y],
  );
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 20, at.y - 10);
  await page.mouse.move(at.x + 40, at.y - 20);
  await page.mouse.up();
  await expect.poll(() => path(page)).not.toBe(before);
  await expect.poll(() => kept(page)).toContain("asanova/glyphs/0041-Regular.json");
  return { before, after: await path(page) };
}

/** The files of a ZIP whose files are stored as they are. */
function unzip(bytes: Buffer): Record<string, Buffer> {
  const out: Record<string, Buffer> = {};
  for (let at = 0; bytes.readUInt32LE(at) === 0x04034b50; ) {
    const [size, long, extra] = [bytes.readUInt32LE(at + 18), bytes.readUInt16LE(at + 26), bytes.readUInt16LE(at + 28)];
    const start = at + 30 + long + extra;
    out[bytes.toString("utf8", at + 30, at + 30 + long)] = bytes.subarray(start, start + size);
    at = start + size;
  }
  return out;
}

const choose = async (page: Page, files: { name: string; buffer: Buffer }[]) => {
  await page.locator("#add-font").click();
  await expect(page.locator("#way-files")).toBeVisible();
  await page.locator("#files-pick").setInputFiles(files.map((f) => ({ ...f, mimeType: "font/ttf" })));
};

test("the editor opens on Asanova, with its centre lines and only the ways of adding that work here", async ({ page }) => {
  watch(page);
  await openEditor(page);
  await expect(page.locator("#canvas path.ink").first()).toBeAttached();
  await expect(page.locator("#grid .cell").first()).toBeVisible();
  await expect(page.locator("#kept")).toContainText("Kept in this browser only");
  await expect(page.locator("#kept")).toContainText("Centre lines from the file published with Asanova");
  await expect(page.locator("#site-note")).toContainText("Nothing is uploaded");
  expect(await kept(page)).toEqual([]);
  await page.locator("#add-font").click();
  await expect(page.locator("#add-ways [role=tab]:visible")).toHaveText(["Your files", "In the list"]);
  await page.locator("#way-tab-list").click();
  await expect(page.locator("#list-found [data-remove]")).toHaveCount(0);
});

test("a dragged point is kept over a reload, and the download holds what the editor would have written", async ({ page }) => {
  watch(page);
  await openEditor(page);
  await page.locator("#site-download").click();
  await expect(page.locator("#site-said")).toContainText("nothing to download");
  const { after } = await dragPoint(page);
  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("Asanova Regular");
  expect(await path(page)).toBe(after);

  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#site-download").click()]);
  const files = unzip(readFileSync(await download.path()));
  expect(Object.keys(files)).toContain("moji-editor/glyphs/0041-Regular.json");
  expect(Object.keys(files)).toContain("moji-editor/font.json");

  // The installed editor reads the folder as its own.
  const root = resolve("test-results/site-zip");
  rmSync(root, { recursive: true, force: true });
  for (const [name, bytes] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), bytes);
  }
  const places = placesFromEnv({
    MOJI_FONTS_LIST: join(root, "list.json"),
    MOJI_DATA_DIR: join(root, "data"),
    MOJI_EDITS_DIR: join(root, "edits"),
  });
  const font = resolveFont({ id: "asanova", path: root }, places);
  expect(font.problems).toEqual([]);
  expect(font.name).toBe("Asanova");
  expect(Object.keys(font.weights)).toEqual(["Regular", "Bold"]);
  expect(readGuides(font, places)).toEqual([]);
  const glyph = readGlyphs(font, places)["0041-Regular"] as EditFile;
  expect(glyph.codepoint).toBe("0041");
  expect(docFromEdit(glyph).strokes.length).toBeGreaterThan(0);
});

test("Start again clears the changes, asked first", async ({ page }) => {
  watch(page);
  await openEditor(page);
  const { before, after } = await dragPoint(page);
  await page.locator("#site-again").click();
  await page.locator("#ask").getByRole("button", { name: "Cancel" }).click();
  expect(await path(page)).toBe(after);
  await page.locator("#site-again").click();
  await page.locator("#ask").getByRole("button", { name: "Clear everything" }).click();
  await expect(page.locator("#glyph-title")).toContainText("Asanova Regular");
  await page.locator('#grid .cell[title="U+0041"]').click();
  await expect(page.locator("#glyph-title")).toContainText("U+0041");
  await expect.poll(() => path(page)).toBe(before);
  expect((await kept(page)).filter((k) => k.includes("glyphs"))).toEqual([]);
});

test("one alphabet in a chosen font keeps both letters together in the browser", async ({ page }) => {
  watch(page);
  await openEditor(page);
  await choose(page, [{ name: "sample.ttf", buffer: fontBytes("Sample", "Regular", undefined, true) }]);
  await expect(page.locator("#glyph-title")).toContainText("Sample Regular");
  await expect(page.locator("#grid .cell")).toHaveCount(26);
  await page.locator("#search").fill("s");
  await expect(page.locator("#glyph-title")).toContainText("U+0053");
  await page.locator("#tabs").getByRole("tab", { name: "Glyph" }).click();
  const advance = page.locator('[data-k="advance"]');
  await advance.fill("900");
  await advance.press("Enter");
  await expect(page.locator("#status")).toContainText("Saved");
  const files = async () => (await kept(page)).filter((k) => k.includes("/glyphs/"));
  expect(await files()).toEqual(["sample/glyphs/0053-Regular.json", "sample/glyphs/0073-Regular.json"]);
  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText("U+0053");
  await expect(page.locator("#notice")).toBeEmpty();
  await page.locator("#revert").click();
  await page.locator("#ask").getByRole("button", { name: "Revert both" }).click();
  await expect.poll(files).toEqual([]);

  await page.locator('#fonts [data-font="asanova"]').click();
  await expect(page.locator("#glyph-title")).toContainText("Asanova Regular");
  await page.locator("#add-font").click();
  await page.locator("#way-tab-list").click();
  await page.locator("#list-found [data-remove]").click();
  await page.locator("#ask").getByRole("button", { name: "Remove from list" }).click();
  await expect(page.locator("#list-found [data-remove]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await choose(page, [{ name: "new.ttf", buffer: fontBytes("Sample", "Regular", undefined, "distinct") }]);
  await expect(page.locator("#glyph-title")).toContainText("Sample Regular");
  await expect(page.locator("#grid .cell")).toHaveCount(27);
  await page.locator("#search").fill("s");
  await expect(page.locator("#glyph-title")).toContainText("U+0073");
  await page.locator("#tabs").getByRole("tab", { name: "Glyph" }).click();
  await advance.fill("910");
  await advance.press("Enter");
  await expect(page.locator("#status")).toContainText("Saved");
  expect(await files()).toEqual(["sample/glyphs/0073-Regular.json"]);
});

test("a font chosen from disk opens, is kept, and its name is only ever text", async ({ page }) => {
  watch(page);
  await openEditor(page);
  const hostile = '<img src=x onerror=alert(1)> "Own"';
  await choose(page, [{ name: "own.ttf", buffer: fontBytes(hostile, "Regular") }]);
  await expect(page.locator("#glyph-title")).toContainText(hostile);
  await expect(page.locator("#fonts img, #grid img, #kept img, #glyph-title img")).toHaveCount(0);
  await expect(page.locator("#canvas path").first()).toBeAttached();
  await page.reload();
  await expect(page.locator("#glyph-title")).toContainText(hostile);
  await page.locator("#add-font").click();
  await page.locator("#way-tab-list").click();
  await expect(page.locator("#list-found [data-remove]")).toHaveCount(1);
  await page.locator("#list-found [data-remove]").click();
  await page.locator("#ask").getByRole("button", { name: "Remove from list" }).click();
  await expect(page.locator("#glyph-title")).toContainText("Asanova Regular");
});

test("a broken or hostile file gets a plain message and nothing else happens", async ({ page }) => {
  watch(page);
  await openEditor(page);
  const real = fontBytes("Cut Short", "Regular");
  const signed = Buffer.concat([Buffer.from([0, 1, 0, 0, 0, 200]), Buffer.alloc(3000, 0xff)]);
  for (const [name, buffer] of [
    ["words.ttf", Buffer.from("<script>alert(1)</script>")],
    ["cut.ttf", real.subarray(0, 120)],
    ["noise.otf", signed],
    ["empty.ttf", Buffer.alloc(0)],
  ] as const) {
    await choose(page, [{ name, buffer }]);
    await expect(page.locator("#add-said")).toHaveText(`${name} could not be read as a font, so it was not added.`);
    await page.locator("#add-close").click();
  }
  await expect(page.locator("#glyph-title")).toContainText("Asanova Regular");
  expect(await kept(page)).toEqual([]);
});

for (const [lang, width] of [
  ["en", 1440],
  ["ja", 1440],
  ["en", 390],
  ["ja", 390],
] as const) {
  test(`the home page, ${lang} at ${width}: no sideways scroll, nothing serious from axe`, async ({ page }) => {
    watch(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`./?lang=${lang}`);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    if (width > 760) await expect(page.frameLocator("#editor").locator("#glyph-title")).toContainText("Asanova Regular");
    else {
      await expect(page.locator(".try-phone img")).toBeVisible();
      await expect(page.locator("#editor")).not.toHaveAttribute("src", /./);
    }
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map(
          (v) =>
            `${v.id}: ${v.nodes
              .map((n) => n.target.join(" "))
              .slice(0, 4)
              .join(", ")}`,
        ),
    ).toEqual([]);
  });
}

test("the home page does not move as the editor loads, and the editor's own page fits a phone", async ({ page }) => {
  watch(page);
  await page.addInitScript(() => {
    const seen = window as unknown as { shifted: number };
    seen.shifted = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[])
        if (!e.hadRecentInput) seen.shifted += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto("./?lang=en");
  await expect(page.frameLocator("#editor").locator("#glyph-title")).toContainText("Asanova Regular");
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => (window as unknown as { shifted: number }).shifted)).toBeLessThan(0.02);
  await page.setViewportSize({ width: 390, height: 844 });
  await openEditor(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test("a letter of the letters tab opens in the editor, and each tab has its own address", async ({ page }) => {
  watch(page);
  await page.goto("./?lang=en#letters");
  await expect(page.locator("#letters")).toBeVisible();
  await expect(page.locator("#editor")).not.toHaveAttribute("src", /./);
  for (const [key, title] of [
    ["0052", "U+0052"],
    ["3042", "U+3042"],
  ] as const) {
    await page.locator("#tab-letters").click();
    await page.locator(`[data-open="asanova/Regular/${key}"]`).click();
    await expect(page.locator("#type")).toBeVisible();
    await expect(page.frameLocator("#editor").locator("#glyph-title")).toContainText(title);
  }
  await page.goto("./?lang=en#download");
  await expect(page.locator("#download")).toContainText("npx @johnmorrisdotca/moji-editor");
});
