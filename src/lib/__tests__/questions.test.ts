import { describe, expect, it } from "vitest";
import { englishPack as pack } from "../content/english";
import {
  AGE_BANDS,
  MODES,
  createSeededRng,
  generateQuestion,
  type Question,
} from "../questions";

const ITERATIONS = 150;

function correctChoice(q: Question) {
  const c = q.choices.find((ch) => ch.id === q.correctChoiceId);
  if (!c) throw new Error(`correctChoiceId ${q.correctChoiceId} not in choices`);
  return c;
}

function expectWellFormed(q: Question) {
  expect(q.choices).toHaveLength(3);
  expect(new Set(q.choices.map((c) => c.id)).size).toBe(3);
  expect(q.choices.some((c) => c.id === q.correctChoiceId)).toBe(true);
  expect(q.prompt.length).toBeGreaterThan(0);
}

describe("question generators — well-formed for every mode, band and level", () => {
  for (const mode of MODES) {
    for (const band of AGE_BANDS) {
      for (const level of [1, 2, 3]) {
        it(`${mode} / ${band} / level ${level}`, () => {
          for (let i = 0; i < ITERATIONS; i++) {
            const q = generateQuestion(
              pack,
              mode,
              band,
              level,
              createSeededRng(i * 7919 + level * 131 + mode.length),
            );
            expectWellFormed(q);
            expect(q.mode).toBe(mode);
            expect(q.band).toBe(band);
            expect(q.level).toBe(level);
          }
        });
      }
    }
  }
});

describe("letters questions", () => {
  it("choices are always single letters and the answer is a real letter", () => {
    for (const band of AGE_BANDS) {
      for (let i = 0; i < ITERATIONS; i++) {
        const q = generateQuestion(pack, "letters", band, 1, createSeededRng(i + 5));
        for (const c of q.choices) expect(c.label).toMatch(/^[A-Za-z]$/);
        expect(correctChoice(q).label).toMatch(/^[A-Za-z]$/);
      }
    }
  });

  it("little level 1 asks for the letter a real pack word starts with", () => {
    for (let i = 0; i < ITERATIONS; i++) {
      const q = generateQuestion(pack, "letters", "little", 1, createSeededRng(i + 11));
      const entry = pack.letters.find((l) => q.prompt.includes(l.word));
      expect(entry).toBeDefined();
      expect(correctChoice(q).label).toBe(entry!.letter);
    }
  });

  it("growing level 3 asks for the next letter in the alphabet", () => {
    for (let i = 0; i < ITERATIONS; i++) {
      const q = generateQuestion(pack, "letters", "growing", 3, createSeededRng(i + 21));
      const m = q.prompt.match(/after ([A-Z])/);
      expect(m).not.toBeNull();
      const idx = m![1].charCodeAt(0) - 65;
      const expected = String.fromCharCode(65 + ((idx + 1) % 26));
      expect(correctChoice(q).label).toBe(expected);
    }
  });

  it("big level 2 answer is always a vowel", () => {
    for (let i = 0; i < ITERATIONS; i++) {
      const q = generateQuestion(pack, "letters", "big", 2, createSeededRng(i + 31));
      expect("AEIOU").toContain(correctChoice(q).label);
      const vowels = q.choices.filter((c) => "AEIOU".includes(c.label));
      expect(vowels).toHaveLength(1);
    }
  });

  it("big level 3 sequence tiles are consecutive and the answer continues them", () => {
    for (let i = 0; i < ITERATIONS; i++) {
      const q = generateQuestion(pack, "letters", "big", 3, createSeededRng(i + 41));
      expect(q.tiles).toHaveLength(4);
      expect(q.tiles![3]).toBe("_");
      const codes = q.tiles!.slice(0, 3).map((t) => t.charCodeAt(0));
      expect(codes[1] - codes[0]).toBe(1);
      expect(codes[2] - codes[1]).toBe(1);
      expect(correctChoice(q).label.charCodeAt(0) - codes[2]).toBe(1);
    }
  });
});

describe("spelling questions", () => {
  it("filling the blank with the correct letter always makes a real pack word", () => {
    const words = new Set(pack.spellWords.map((w) => w.word));
    for (const band of AGE_BANDS) {
      for (const level of [1, 2, 3]) {
        for (let i = 0; i < ITERATIONS; i++) {
          const q = generateQuestion(pack, "spelling", band, level, createSeededRng(i + 51));
          expect(q.tiles).toBeDefined();
          expect(q.tiles!.filter((t) => t === "_")).toHaveLength(1);
          const filled = q.tiles!
            .map((t) => (t === "_" ? correctChoice(q).label : t))
            .join("");
          expect(words.has(filled)).toBe(true);
        }
      }
    }
  });

  it("little band only uses 3-letter words", () => {
    for (let i = 0; i < ITERATIONS; i++) {
      const q = generateQuestion(pack, "spelling", "little", 1, createSeededRng(i + 61));
      expect(q.tiles).toHaveLength(3);
      expect(q.tiles![0]).toBe("_"); // missing first letter: D _ G style
    }
  });

  it("big kids levels 2-3 use longer words (5+ letters)", () => {
    for (const level of [2, 3]) {
      for (let i = 0; i < ITERATIONS; i++) {
        const q = generateQuestion(pack, "spelling", "big", level, createSeededRng(i + 71));
        expect(q.tiles!.length).toBeGreaterThanOrEqual(5);
      }
    }
  });
});

describe("counting questions", () => {
  function expectedTotal(q: Question): number {
    return (q.countGroups ?? []).reduce(
      (sum, g) => sum + (g.fadedFrom ?? g.count),
      0,
    );
  }

  it("the correct choice always equals the number of objects shown", () => {
    for (const band of AGE_BANDS) {
      for (const level of [1, 2, 3]) {
        for (let i = 0; i < ITERATIONS; i++) {
          const q = generateQuestion(pack, "counting", band, level, createSeededRng(i + 81));
          expect(Number(correctChoice(q).label)).toBe(expectedTotal(q));
        }
      }
    }
  });

  it("little band never counts past 10", () => {
    for (const level of [1, 2, 3]) {
      for (let i = 0; i < ITERATIONS; i++) {
        const q = generateQuestion(pack, "counting", "little", level, createSeededRng(i + 91));
        expect(Number(correctChoice(q).label)).toBeLessThanOrEqual(10);
        expect(Number(correctChoice(q).label)).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("growing band counts up to 20 and level 3 is picture addition", () => {
    for (let i = 0; i < ITERATIONS; i++) {
      const q = generateQuestion(pack, "counting", "growing", 2, createSeededRng(i + 101));
      expect(Number(correctChoice(q).label)).toBeLessThanOrEqual(20);
    }
    for (let i = 0; i < ITERATIONS; i++) {
      const q = generateQuestion(pack, "counting", "growing", 3, createSeededRng(i + 111));
      const m = q.promptSub!.match(/(\d+) \+ (\d+)/);
      expect(m).not.toBeNull();
      expect(Number(correctChoice(q).label)).toBe(Number(m![1]) + Number(m![2]));
      expect(q.countGroups).toHaveLength(2);
    }
  });

  it("big kids level 2 is subtraction with faded objects", () => {
    for (let i = 0; i < ITERATIONS; i++) {
      const q = generateQuestion(pack, "counting", "big", 2, createSeededRng(i + 121));
      const m = q.promptSub!.match(/(\d+) − (\d+)/);
      expect(m).not.toBeNull();
      expect(Number(correctChoice(q).label)).toBe(Number(m![1]) - Number(m![2]));
      expect(q.countGroups![0].fadedFrom).toBe(Number(m![1]) - Number(m![2]));
    }
  });

  it("big kids level 3 is multiplication in groups", () => {
    for (let i = 0; i < ITERATIONS; i++) {
      const q = generateQuestion(pack, "counting", "big", 3, createSeededRng(i + 131));
      const m = q.promptSub!.match(/(\d+) × (\d+)/);
      expect(m).not.toBeNull();
      expect(Number(correctChoice(q).label)).toBe(Number(m![1]) * Number(m![2]));
      expect(q.countGroups).toHaveLength(Number(m![1]));
      for (const g of q.countGroups!) expect(g.count).toBe(Number(m![2]));
    }
  });

  it("number choices carry the English number word for 1-20", () => {
    for (let i = 0; i < ITERATIONS; i++) {
      const q = generateQuestion(pack, "counting", "growing", 2, createSeededRng(i + 141));
      const c = correctChoice(q);
      const n = Number(c.label);
      if (n >= 1 && n <= 20) expect(c.subLabel).toBe(pack.numberWords[n - 1]);
    }
  });
});

describe("words & colours questions", () => {
  it("word->picture questions: the correct picture matches the named animal", () => {
    let seen = 0;
    for (let i = 0; i < ITERATIONS; i++) {
      const q = generateQuestion(pack, "words", "little", 1, createSeededRng(i + 151));
      const animal = pack.animals.find((a) => q.prompt.includes(a.name));
      expect(animal).toBeDefined();
      expect(correctChoice(q).emoji).toBe(animal!.emoji);
      seen++;
    }
    expect(seen).toBe(ITERATIONS);
  });

  it("colour swatch questions: choices are real colours", () => {
    const names = new Set(pack.colours.map((c) => c.name));
    for (let i = 0; i < ITERATIONS; i++) {
      const q = generateQuestion(pack, "words", "little", 2, createSeededRng(i + 161));
      for (const c of q.choices) {
        expect(c.colourHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(names.has(c.label)).toBe(true);
      }
      const colour = pack.colours.find((c) => q.prompt.includes(c.name));
      expect(correctChoice(q).label).toBe(colour!.name);
    }
  });

  it("swatch->word questions: the shown swatch matches the correct word", () => {
    for (const band of ["growing", "big"] as const) {
      for (let i = 0; i < ITERATIONS; i++) {
        const q = generateQuestion(pack, "words", band, 2, createSeededRng(i + 171));
        expect(q.swatchHex).toBeDefined();
        const colour = pack.colours.find((c) => c.name === correctChoice(q).label);
        expect(colour!.hex).toBe(q.swatchHex);
      }
    }
  });

  it("big kids level 3 facts: the correct answer is the fact's answer", () => {
    const facts = [...pack.animalFacts, ...pack.colourFacts];
    for (let i = 0; i < ITERATIONS; i++) {
      const q = generateQuestion(pack, "words", "big", 3, createSeededRng(i + 181));
      const fact = facts.find((f) => f.question === q.prompt);
      expect(fact).toBeDefined();
      expect(correctChoice(q).label).toBe(fact!.answerName);
    }
  });
});
