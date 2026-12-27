import { describe, expect, it } from "vitest";
import {
  applyAnswer,
  applyStars,
  isLevelUp,
  levelForMode,
  pointsForCorrect,
  runProfileForBand,
  sceneForStep,
  sceneProgress,
} from "../game";
import {
  createDefaultProgress,
  loadLocalProgress,
  sanitizeProgress,
  saveLocalProgress,
  STORAGE_KEY,
  type KeyValueStorage,
  type Progress,
} from "../progress";
import { MODES, createSeededRng } from "../questions";

describe("scoring", () => {
  it("pays 10/15/20 points for levels 1/2/3", () => {
    expect(pointsForCorrect(1)).toBe(10);
    expect(pointsForCorrect(2)).toBe(15);
    expect(pointsForCorrect(3)).toBe(20);
  });

  it("a correct answer adds points; a wrong answer adds none", () => {
    const start = createDefaultProgress();
    const right = applyAnswer(start, "letters", true);
    expect(right.earned).toBe(10);
    expect(right.progress.points).toBe(10);
    expect(right.progress.totalCorrect).toBe(1);

    const wrong = applyAnswer(right.progress, "letters", false);
    expect(wrong.earned).toBe(0);
    expect(wrong.progress.points).toBe(10);
    expect(wrong.progress.totalCorrect).toBe(1);
    expect(wrong.progress.modes.letters.answered).toBe(2);
  });

  it("points NEVER decrease across a long random game", () => {
    const rng = createSeededRng(42);
    let p: Progress = createDefaultProgress();
    let correctCount = 0;
    for (let i = 0; i < 600; i++) {
      const mode = MODES[Math.floor(rng() * MODES.length)];
      const correct = rng() < 0.6;
      const before = p.points;
      p = applyAnswer(p, mode, correct).progress;
      if (correct) correctCount++;
      expect(p.points).toBeGreaterThanOrEqual(before);
    }
    expect(p.totalCorrect).toBe(correctCount);
  });
});

describe("level ramp", () => {
  it("levels up every 5 correct answers in a mode, capped at 3", () => {
    let p = createDefaultProgress();
    expect(levelForMode(p, "counting")).toBe(1);
    for (let i = 0; i < 5; i++) p = applyAnswer(p, "counting", true).progress;
    expect(levelForMode(p, "counting")).toBe(2);
    for (let i = 0; i < 5; i++) p = applyAnswer(p, "counting", true).progress;
    expect(levelForMode(p, "counting")).toBe(3);
    for (let i = 0; i < 25; i++) p = applyAnswer(p, "counting", true).progress;
    expect(levelForMode(p, "counting")).toBe(3);
    // Other modes are unaffected.
    expect(levelForMode(p, "letters")).toBe(1);
  });

  it("wrong answers do not advance the level", () => {
    let p = createDefaultProgress();
    for (let i = 0; i < 20; i++) p = applyAnswer(p, "words", false).progress;
    expect(levelForMode(p, "words")).toBe(1);
  });

  it("isLevelUp fires exactly on the tipping answer", () => {
    let p = createDefaultProgress();
    for (let i = 0; i < 4; i++) {
      const out = applyAnswer(p, "letters", true);
      expect(out.levelledUp).toBe(false);
      p = out.progress;
    }
    const tipping = applyAnswer(p, "letters", true);
    expect(tipping.levelledUp).toBe(true);
    expect(isLevelUp(p, tipping.progress, "letters")).toBe(true);
  });
});

describe("trail scenes", () => {
  it("cycles beach -> bush -> mountains every 6 steps", () => {
    expect(sceneForStep(0)).toBe("beach");
    expect(sceneForStep(5)).toBe("beach");
    expect(sceneForStep(6)).toBe("bush");
    expect(sceneForStep(11)).toBe("bush");
    expect(sceneForStep(12)).toBe("mountains");
    expect(sceneForStep(17)).toBe("mountains");
    expect(sceneForStep(18)).toBe("beach");
  });

  it("sceneProgress runs 0..1 within a scene", () => {
    expect(sceneProgress(0)).toBe(0);
    expect(sceneProgress(3)).toBe(0.5);
    expect(sceneProgress(6)).toBe(0);
    expect(sceneProgress(9)).toBe(0.5);
  });
});

describe("progress sanitising and storage", () => {
  it("returns defaults for garbage input", () => {
    expect(sanitizeProgress(null)).toEqual(createDefaultProgress());
    expect(sanitizeProgress("junk")).toEqual(createDefaultProgress());
    expect(sanitizeProgress(42)).toEqual(createDefaultProgress());
  });

  it("repairs bad values: negative points, unknown items, unowned equipped", () => {
    const fixed = sanitizeProgress({
      version: 1,
      displayName: "Aroha",
      ageBand: "big",
      points: -50,
      totalCorrect: 3,
      ownedItems: ["cape", "jetpack", "cape"],
      equippedItems: ["cape", "tutu"],
      muted: "yes",
      modes: { letters: { correct: 2, answered: 1 } },
    });
    expect(fixed.points).toBe(0);
    expect(fixed.ownedItems).toEqual(["cape"]);
    expect(fixed.equippedItems).toEqual(["cape"]);
    expect(fixed.muted).toBe(false);
    expect(fixed.ageBand).toBe("big");
    expect(fixed.modes.letters.correct).toBe(2);
    expect(fixed.modes.letters.answered).toBe(2); // answered >= correct
  });

  it("rejects an unknown age band", () => {
    expect(sanitizeProgress({ ageBand: "gigantic" }).ageBand).toBe("little");
  });

  it("round-trips through storage", () => {
    const store = new Map<string, string>();
    const storage: KeyValueStorage = {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
    };
    const p = createDefaultProgress();
    p.points = 120;
    p.ownedItems = ["rocket"];
    p.equippedItems = ["rocket"];
    saveLocalProgress(storage, p);
    expect(store.has(STORAGE_KEY)).toBe(true);
    expect(loadLocalProgress(storage)).toEqual(p);
  });

  it("survives corrupt stored JSON", () => {
    const storage: KeyValueStorage = {
      getItem: () => "{not json",
      setItem: () => undefined,
    };
    expect(loadLocalProgress(storage)).toEqual(createDefaultProgress());
  });
});

describe("v2 run stars and profiles", () => {
  it("applyStars adds collected stars to the same wallet", () => {
    const start = { ...createDefaultProgress(), points: 25 };
    const next = applyStars(start, 17);
    expect(next.points).toBe(42);
    // The original progress object is untouched (immutable update).
    expect(start.points).toBe(25);
  });

  it("applyStars never subtracts: zero, negative and junk inputs are no-ops", () => {
    const start = { ...createDefaultProgress(), points: 10 };
    expect(applyStars(start, 0).points).toBe(10);
    expect(applyStars(start, -5).points).toBe(10);
    expect(applyStars(start, Number.NaN).points).toBe(10);
    expect(applyStars(start, 3.9).points).toBe(13);
  });

  it("run profiles: 6/7/8 gates, Little is slowest and gets a bonus jump", () => {
    const little = runProfileForBand("little");
    const growing = runProfileForBand("growing");
    const big = runProfileForBand("big");
    expect(little.gates).toBe(6);
    expect(growing.gates).toBe(7);
    expect(big.gates).toBe(8);
    expect(little.baseSpeed).toBeLessThan(growing.baseSpeed);
    expect(growing.baseSpeed).toBeLessThan(big.baseSpeed);
    expect(little.bonusJumps).toBe(1);
    expect(growing.bonusJumps).toBe(0);
    expect(big.bonusJumps).toBe(0);
    // Floatier for little kids = gentler gravity.
    expect(little.gravity).toBeLessThan(big.gravity);
  });
});
