import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import faces from "./text-faces.json";
import { textFonts, fontManifest } from "./text-fonts";
import { checkedText, defaultTextSettings, paragraphDirection, textLimits } from "./text-model";
it("validates every distributed font's bytes, digest, license and stable reference", () => {
  for (const face of faces) {
    const bytes = readFileSync("public" + face.url);
    expect(bytes.subarray(0, 4).toString()).toBe("wOF2");
    expect(bytes.length).toBe(face.bytes);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(face.sha256);
    const folder = face.url.includes("/studio/") ? "public/fonts/studio/" : "public/fonts/";
    expect(readFileSync(folder + face.family + "-OFL.txt", "utf8")).toMatch(
      /SIL OPEN FONT LICENSE/i,
    );
  }
  for (const font of textFonts) {
    const { assets, record } = fontManifest(font.id);
    expect(assets[record.assetId]?.mime).toBe("font/woff2");
    expect(record.redistributable).toBe(true);
    expect(record.version.length).toBeLessThan(256);
  }
});
it("keeps mixed text intact and leaves joined Arabic untracked", () => {
  const sample = "(2026) مُحَمَّد لا ONYX ١٢٣ é";
  const style = checkedText({ ...defaultTextSettings("en"), text: sample, letterSpacing: 2 });
  expect(style.text).toBe(sample);
  expect(style.letterSpacing).toBe(0);
  expect(paragraphDirection(sample, "auto")).toBe("rtl");
  expect(paragraphDirection(sample, "ltr")).toBe("ltr");
  expect(paragraphDirection("2026 ONYX سوريا", "auto")).toBe("ltr");
  expect(checkedText({ ...style, text: "ONYX", letterSpacing: 3 }).letterSpacing).toBe(3);
  expect(() => checkedText({ ...style, text: "a".repeat(textLimits.length + 1) })).toThrow();
  expect(() => checkedText({ ...style, fontId: "oswald", style: "italic" })).toThrow();
});
