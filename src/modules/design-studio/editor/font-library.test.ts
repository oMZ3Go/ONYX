import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { matchingFonts, specimen } from "../components/font-choice";
import en from "../../../../messages/en.json";
import extras from "../projects/static-resources.json";
import { resourceEntry } from "../projects/project-resources";
import faces from "./text-faces.json";
import { closestWeight, fontManifest, studioFont, textFonts } from "./text-fonts";

it("matches every advertised script, weight and style to a registered local face", () => {
  expect(new Set(textFonts.map((f) => f.id)).size).toBe(textFonts.length);
  expect(new Set(textFonts.map((f) => f.name)).size).toBe(textFonts.length);
  expect(textFonts.length).toBeGreaterThanOrEqual(28);
  expect(textFonts.filter((f) => f.languages.includes("ar")).length).toBeGreaterThanOrEqual(12);
  for (const font of textFonts) {
    const registered = faces.filter((face) => face.family === font.id);
    const manifest = fontManifest(font.id);
    expect(manifest.record.license).toBe("OFL-1.1");
    const hashes = Object.values(manifest.assets).map((asset) => asset.sha256);
    for (const face of registered) expect(hashes).toContain(face.sha256);
    for (const script of font.languages)
      for (const weight of font.weights) {
        for (const style of font.italic ? ["normal", "italic"] : ["normal"]) {
          const match = registered.filter((face) => {
            const [min, max = min] = face.weight.split(" ").map(Number);
            return (
              face.script === script && face.style === style && weight >= min! && weight <= max!
            );
          });
          expect(match, [font.id, script, style, weight].join("/")).toHaveLength(1);
        }
      }
  }
  expect(closestWeight(studioFont("cairo"), 100)).toBe(200);
  expect(closestWeight(studioFont("kalam"), 600)).toBe(700);
});

it("ships the corresponding OFL and copyright notice at its verified portable-project path", () => {
  const licenses = new Set(
    faces.map(
      (face) => face.url.slice(0, face.url.lastIndexOf("/") + 1) + face.family + "-OFL.txt",
    ),
  );
  expect(licenses.size).toBe(textFonts.length);
  for (const file of licenses) {
    const bytes = readFileSync("public" + file);
    expect(resourceEntry(file)).toEqual("assets/fonts/" + file.split("/").at(-1));
    expect(bytes.toString()).toMatch(/copyright/i);
    expect(bytes.toString()).toMatch(/SIL OPEN FONT LICENSE[, ]+Version 1\.1/i);
    expect(extras[file as keyof typeof extras]).toEqual({
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
  }
});

it("filters by name, script, category or recency without changing the text", () => {
  const words = en.designStudio.creativeTools;
  expect(matchingFonts("القَاهِــرة", "ar", "sans", [])).toEqual([studioFont("cairo")]);
  expect(matchingFonts("BEBAS-neue", "ar", "all", [])).toHaveLength(0);
  expect(matchingFonts("BEBAS-neue", "en", "display", [])).toEqual([studioFont("bebas-neue")]);
  expect(matchingFonts("", "ar", "recent", ["anton", "cairo", "lemonada"])).toEqual([
    studioFont("cairo"),
    studioFont("lemonada"),
  ]);
  expect(specimen(studioFont("anton"), "عربي", "all", words)).toEqual(words.specimenEnglish);
  expect(specimen(studioFont("alexandria"), "2014 Latin", "ar", words)).toEqual(
    words.specimenArabic,
  );
  expect(specimen(studioFont("cairo"), "عربي ONYX", "ar", words)).toEqual("عربي ONYX");
});
