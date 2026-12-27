import { MODES, type AgeBand, type Mode } from "./questions";
import { SHOP_ITEM_IDS } from "./shop";

export interface ModeStats {
  correct: number;
  answered: number;
}

export interface Progress {
  version: 1;
  /** Name the parent/kid typed in — shown in greetings. */
  displayName: string;
  /** Selected age band. */
  ageBand: AgeBand;
  /** Spendable star points. Only ever goes up via correct answers. */
  points: number;
  /** Lifetime correct answers. */
  totalCorrect: number;
  ownedItems: string[];
  equippedItems: string[];
  muted: boolean;
  modes: Record<Mode, ModeStats>;
}

export const STORAGE_KEY = "kiki-ako-progress-v1";

export function createDefaultProgress(): Progress {
  return {
    version: 1,
    displayName: "",
    ageBand: "little",
    points: 0,
    totalCorrect: 0,
    ownedItems: [],
    equippedItems: [],
    muted: false,
    modes: {
      letters: { correct: 0, answered: 0 },
      spelling: { correct: 0, answered: 0 },
      counting: { correct: 0, answered: 0 },
      words: { correct: 0, answered: 0 },
    },
  };
}

const AGE_BAND_SET = new Set<string>(["little", "growing", "big"]);

function cleanItemList(value: unknown, owned?: string[]): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const v of value) {
    if (
      typeof v === "string" &&
      SHOP_ITEM_IDS.includes(v) &&
      !out.includes(v) &&
      (owned === undefined || owned.includes(v))
    ) {
      out.push(v);
    }
  }
  return out;
}

function cleanCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

/**
 * Validate/repair an unknown value (from localStorage or Firestore) into a
 * safe Progress. Anything unrecognised falls back to defaults; item lists
 * are filtered to the real catalogue; equipped must be a subset of owned;
 * points can never be negative.
 */
export function sanitizeProgress(raw: unknown): Progress {
  const base = createDefaultProgress();
  if (typeof raw !== "object" || raw === null) return base;
  const r = raw as Record<string, unknown>;

  const ownedItems = cleanItemList(r.ownedItems);
  const equippedItems = cleanItemList(r.equippedItems, ownedItems);

  const modes = { ...base.modes };
  if (typeof r.modes === "object" && r.modes !== null) {
    const rm = r.modes as Record<string, unknown>;
    for (const mode of MODES) {
      const stats = rm[mode];
      if (typeof stats === "object" && stats !== null) {
        const s = stats as Record<string, unknown>;
        modes[mode] = {
          correct: cleanCount(s.correct),
          answered: Math.max(cleanCount(s.correct), cleanCount(s.answered)),
        };
      }
    }
  }

  return {
    version: 1,
    displayName:
      typeof r.displayName === "string" ? r.displayName.slice(0, 24) : "",
    ageBand:
      typeof r.ageBand === "string" && AGE_BAND_SET.has(r.ageBand)
        ? (r.ageBand as AgeBand)
        : "little",
    points: cleanCount(r.points),
    totalCorrect: cleanCount(r.totalCorrect),
    ownedItems,
    equippedItems,
    muted: r.muted === true,
    modes,
  };
}

/* --------------------------- localStorage mode -------------------------- */

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadLocalProgress(
  storage: KeyValueStorage | null | undefined,
): Progress {
  if (!storage) return createDefaultProgress();
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    return sanitizeProgress(JSON.parse(raw));
  } catch {
    return createDefaultProgress();
  }
}

export function saveLocalProgress(
  storage: KeyValueStorage | null | undefined,
  progress: Progress,
): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Storage full/blocked — the game keeps running without saving.
  }
}
