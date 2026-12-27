import type { Mode } from "./questions";
import type { Progress } from "./progress";

/** Star points for a correct answer at level 1. Higher levels pay more. */
export const BASE_POINTS = 10;
/** Extra points per level above 1. */
export const LEVEL_BONUS = 5;
/** Correct answers at a level before the next level unlocks. */
export const CORRECTS_PER_LEVEL = 5;
export const MAX_LEVEL = 3;

export function pointsForCorrect(level: number): number {
  const lvl = Math.min(MAX_LEVEL, Math.max(1, Math.floor(level) || 1));
  return BASE_POINTS + (lvl - 1) * LEVEL_BONUS;
}

/** Current level (1..MAX_LEVEL) for a mode, derived from correct answers. */
export function levelForMode(progress: Progress, mode: Mode): number {
  const correct = progress.modes[mode]?.correct ?? 0;
  return Math.min(MAX_LEVEL, 1 + Math.floor(correct / CORRECTS_PER_LEVEL));
}

/** True when this correct answer tips the mode into the next level. */
export function isLevelUp(before: Progress, after: Progress, mode: Mode): boolean {
  return levelForMode(after, mode) > levelForMode(before, mode);
}

export interface AnswerOutcome {
  progress: Progress;
  /** Points earned by this answer (0 for a wrong answer). */
  earned: number;
  levelledUp: boolean;
}

/**
 * Apply an answer to progress. Points ONLY ever increase, and only on a
 * correct answer. Wrong answers are recorded (for level maths) but cost
 * nothing — no punishment, ever.
 */
export function applyAnswer(
  progress: Progress,
  mode: Mode,
  correct: boolean,
): AnswerOutcome {
  const level = levelForMode(progress, mode);
  const earned = correct ? pointsForCorrect(level) : 0;
  const modeStats = progress.modes[mode] ?? { correct: 0, answered: 0 };
  const next: Progress = {
    ...progress,
    points: progress.points + earned,
    totalCorrect: progress.totalCorrect + (correct ? 1 : 0),
    modes: {
      ...progress.modes,
      [mode]: {
        correct: modeStats.correct + (correct ? 1 : 0),
        answered: modeStats.answered + 1,
      },
    },
  };
  return { progress: next, earned, levelledUp: correct && isLevelUp(progress, next, mode) };
}

/* ------------------------------ Trail scenes --------------------------- */

export type SceneId = "beach" | "bush" | "mountains";

export const SCENE_ORDER: SceneId[] = ["beach", "bush", "mountains"];

/** Correct answers spent in each scene before Kiki moves on. */
export const STEPS_PER_SCENE = 6;

/** Which scene Kiki is in after `step` correct answers this session. */
export function sceneForStep(step: number): SceneId {
  const idx = Math.floor(Math.max(0, step) / STEPS_PER_SCENE) % SCENE_ORDER.length;
  return SCENE_ORDER[idx];
}

/** 0..1 progress of Kiki across the current scene. */
export function sceneProgress(step: number): number {
  return (Math.max(0, step) % STEPS_PER_SCENE) / STEPS_PER_SCENE;
}

/* ------------------------- v2: the big run ----------------------------- */

import type { AgeBand } from "./questions";

/**
 * Add collected stars to the wallet. Stars are the same currency as
 * answer points (one wallet — see progress.points), and the total only
 * ever goes up: a run can add stars, it can never take them away.
 */
export function applyStars(progress: Progress, stars: number): Progress {
  const add = Math.max(0, Math.floor(stars) || 0);
  if (add === 0) return progress;
  return { ...progress, points: progress.points + add };
}

/** Bonus stars that burst out of a gate when Kiki smashes through it. */
export const GATE_BONUS_STARS = 3;

export interface RunProfile {
  /** Question gates in one run. */
  gates: number;
  /** Starting scroll speed, world px/s. */
  baseSpeed: number;
  /** Top scroll speed as the run warms up, world px/s. */
  maxSpeed: number;
  /** Gravity, px/s^2 (lower = floatier, more forgiving). */
  gravity: number;
  /** Initial jump velocity, px/s (negative = up). */
  jumpVelocity: number;
  /** Extra mid-air jumps allowed (the Little band gets a safety hop). */
  bonusJumps: number;
}

/**
 * How a run feels for each age band. Little kids get a slower, floatier
 * run with a bonus mid-air hop and no way to fail; Big Kids get a
 * brisker run with snappier jumps.
 */
export function runProfileForBand(band: AgeBand): RunProfile {
  switch (band) {
    case "little":
      return {
        gates: 6,
        baseSpeed: 250,
        maxSpeed: 330,
        gravity: 1450,
        jumpVelocity: -620,
        bonusJumps: 1,
      };
    case "growing":
      return {
        gates: 7,
        baseSpeed: 310,
        maxSpeed: 420,
        gravity: 1700,
        jumpVelocity: -690,
        bonusJumps: 0,
      };
    case "big":
      return {
        gates: 8,
        baseSpeed: 360,
        maxSpeed: 500,
        gravity: 1900,
        jumpVelocity: -740,
        bonusJumps: 0,
      };
  }
}
