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
