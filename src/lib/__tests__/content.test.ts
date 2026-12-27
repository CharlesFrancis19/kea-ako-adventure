import { describe, expect, it } from "vitest";
import { englishPack } from "../content/english";

describe("English content pack integrity", () => {
  it("has all 26 letters A-Z in order, each with a matching word and emoji", () => {
    expect(englishPack.letters).toHaveLength(26);
    englishPack.letters.forEach((entry, i) => {
      const expected = String.fromCharCode(65 + i);
      expect(entry.letter).toBe(expected);
      expect(entry.word.length).toBeGreaterThan(0);
      expect(entry.word.toUpperCase().startsWith(expected)).toBe(true);
      expect(entry.emoji.length).toBeGreaterThan(0);
    });
  });

  it("spelling words are clean uppercase words whose tier matches their length", () => {
    expect(englishPack.spellWords.length).toBeGreaterThanOrEqual(20);
    for (const w of englishPack.spellWords) {
      expect(w.word).toMatch(/^[A-Z]+$/);
      expect(w.hint.length).toBeGreaterThan(0);
      expect(w.emoji.length).toBeGreaterThan(0);
      if (w.tier === 1) expect(w.word).toHaveLength(3);
      if (w.tier === 2) expect(w.word).toHaveLength(4);
      if (w.tier === 3) expect(w.word.length).toBeGreaterThanOrEqual(5);
    }
    // Every tier is populated.
    for (const tier of [1, 2, 3] as const) {
      expect(englishPack.spellWords.some((w) => w.tier === tier)).toBe(true);
    }
  });

  it("has number words one..twenty", () => {
    expect(englishPack.numberWords).toHaveLength(20);
    expect(englishPack.numberWords[0]).toBe("one");
    expect(englishPack.numberWords[9]).toBe("ten");
    expect(englishPack.numberWords[19]).toBe("twenty");
  });

  it("has the nine colours with valid hex swatches", () => {
    const names = englishPack.colours.map((c) => c.name);
    expect(names).toEqual([
      "red",
      "yellow",
      "blue",
      "green",
      "orange",
      "purple",
      "white",
      "black",
      "pink",
    ]);
    for (const c of englishPack.colours) {
      expect(c.hex).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it("has the eight animals", () => {
    const names = englishPack.animals.map((a) => a.name);
    expect(names).toEqual([
      "dog",
      "cat",
      "bird",
      "fish",
      "sheep",
      "cow",
      "horse",
      "duck",
    ]);
    for (const a of englishPack.animals) expect(a.emoji.length).toBeGreaterThan(0);
  });

  it("counting objects all have names and emoji", () => {
    expect(englishPack.countObjects.length).toBeGreaterThanOrEqual(5);
    for (const o of englishPack.countObjects) {
      expect(o.name.length).toBeGreaterThan(0);
      expect(o.emoji.length).toBeGreaterThan(0);
    }
  });

  it("fact questions point at real animals and colours", () => {
    const animalNames = new Set(englishPack.animals.map((a) => a.name));
    const colourNames = new Set(englishPack.colours.map((c) => c.name));
    expect(englishPack.animalFacts.length).toBeGreaterThanOrEqual(5);
    expect(englishPack.colourFacts.length).toBeGreaterThanOrEqual(5);
    for (const f of englishPack.animalFacts) {
      expect(animalNames.has(f.answerName)).toBe(true);
      expect(f.question.length).toBeGreaterThan(0);
    }
    for (const f of englishPack.colourFacts) {
      expect(colourNames.has(f.answerName)).toBe(true);
      expect(f.question.length).toBeGreaterThan(0);
    }
  });
});
