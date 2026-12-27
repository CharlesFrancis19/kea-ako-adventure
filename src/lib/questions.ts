import type { ContentPack } from "./content";

export type Mode = "letters" | "spelling" | "counting" | "words";

export const MODES: Mode[] = ["letters", "spelling", "counting", "words"];

/** Age bands chosen by the parent/kid on the home screen. */
export type AgeBand = "little" | "growing" | "big";

export const AGE_BANDS: AgeBand[] = ["little", "growing", "big"];

export const AGE_BAND_INFO: Record<
  AgeBand,
  { label: string; ages: string; blurb: string; emoji: string }
> = {
  little: {
    label: "Little",
    ages: "Ages 3-5",
    blurb: "Letters, colours and counting to 10",
    emoji: "🐣",
  },
  growing: {
    label: "Growing",
    ages: "Ages 6-7",
    blurb: "Spelling, counting to 20 and adding up",
    emoji: "🐥",
  },
  big: {
    label: "Big Kids",
    ages: "Ages 8-10",
    blurb: "Tricky spelling, take-aways and times tables",
    emoji: "🦅",
  },
};

export type Rng = () => number;

/** Deterministic RNG for tests (mulberry32). */
export function createSeededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Choice {
  id: string;
  /** Big label, e.g. "B", "7", "Dog". */
  label: string;
  /** Smaller helper label, e.g. the number word "seven". */
  subLabel?: string;
  emoji?: string;
  /** When set, the choice renders as a colour swatch. */
  colourHex?: string;
}

export interface CountGroup {
  emoji: string;
  count: number;
  /** Objects at index >= fadedFrom render faded/crossed (subtraction). */
  fadedFrom?: number;
}

export interface Question {
  mode: Mode;
  band: AgeBand;
  level: number;
  /** Main question text. */
  prompt: string;
  /** Extra friendly hint text. */
  promptSub?: string;
  /** One big picture shown with the question. */
  bigEmoji?: string;
  /** When set, a big colour swatch is shown with the question. */
  swatchHex?: string;
  /** Letter tiles (spelling blanks / letter sequences), "_" = missing. */
  tiles?: string[];
  /** Object groups to render for counting / picture maths. */
  countGroups?: CountGroup[];
  choices: Choice[];
  correctChoiceId: string;
}

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function shuffle<T>(rng: Rng, arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Pick `n` distinct distractors from a pool, excluding the correct value. */
function distractors<T>(
  rng: Rng,
  pool: readonly T[],
  correct: T,
  n: number,
  key: (t: T) => string,
): T[] {
  const seen = new Set([key(correct)]);
  const out: T[] = [];
  for (const item of shuffle(rng, [...pool])) {
    if (out.length >= n) break;
    if (!seen.has(key(item))) {
      seen.add(key(item));
      out.push(item);
    }
  }
  return out;
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const VOWELS = ["A", "E", "I", "O", "U"];
const CONSONANTS = ALPHABET.filter((l) => !VOWELS.includes(l));

function letterChoices(
  rng: Rng,
  correctLetter: string,
  caseOf: (l: string) => string,
): Choice[] {
  const wrong = distractors(rng, ALPHABET, correctLetter, 2, (l) => l);
  return shuffle(rng, [correctLetter, ...wrong]).map((l) => ({
    id: `letter-${l}`,
    label: caseOf(l),
  }));
}

/* ------------------------------- Letters ------------------------------- */

function generateLetters(
  pack: ContentPack,
  band: AgeBand,
  level: number,
  rng: Rng,
): Question {
  const entry = pick(rng, pack.letters);
  const base = { mode: "letters" as Mode, band, level };

  if (band === "little") {
    if (level <= 1) {
      return {
        ...base,
        prompt: `${entry.letter} is for… ${entry.word}!`,
        promptSub: "Tap the matching letter!",
        bigEmoji: entry.emoji,
        choices: letterChoices(rng, entry.letter, (l) => l),
        correctChoiceId: `letter-${entry.letter}`,
      };
    }
    if (level === 2) {
      return {
        ...base,
        prompt: `Tap the BIG letter that matches “${entry.letter.toLowerCase()}”`,
        promptSub: `${entry.letter} is for ${entry.word}`,
        bigEmoji: entry.emoji,
        choices: letterChoices(rng, entry.letter, (l) => l),
        correctChoiceId: `letter-${entry.letter}`,
      };
    }
    return {
      ...base,
      prompt: `Tap the small letter that matches “${entry.letter}”`,
      promptSub: `${entry.letter} is for ${entry.word}`,
      bigEmoji: entry.emoji,
      choices: letterChoices(rng, entry.letter, (l) => l.toLowerCase()),
      correctChoiceId: `letter-${entry.letter}`,
    };
  }

  if (band === "growing") {
    if (level <= 1) {
      return {
        ...base,
        prompt: `What letter does “${entry.word}” start with?`,
        bigEmoji: entry.emoji,
        choices: letterChoices(rng, entry.letter, (l) => l),
        correctChoiceId: `letter-${entry.letter}`,
      };
    }
    if (level === 2) {
      const lastLetter = entry.word.replace(/[^A-Za-z]/g, "").slice(-1).toUpperCase();
      return {
        ...base,
        prompt: `What letter does “${entry.word}” end with?`,
        bigEmoji: entry.emoji,
        choices: letterChoices(rng, lastLetter, (l) => l),
        correctChoiceId: `letter-${lastLetter}`,
      };
    }
    // Level 3: which letter comes next in the alphabet?
    const idx = ALPHABET.indexOf(entry.letter);
    const target = ALPHABET[(idx + 1) % 26];
    return {
      ...base,
      prompt: `Which letter comes after ${entry.letter} in the alphabet?`,
      promptSub: "Sing the alphabet song in your head!",
      choices: letterChoices(rng, target, (l) => l),
      correctChoiceId: `letter-${target}`,
    };
  }

  // Big Kids
  if (level <= 1) {
    const idx = ALPHABET.indexOf(entry.letter);
    const forward = rng() < 0.5;
    const target = ALPHABET[(idx + (forward ? 1 : 25)) % 26];
    return {
      ...base,
      prompt: `Which letter comes ${forward ? "after" : "before"} ${entry.letter}?`,
      choices: letterChoices(rng, target, (l) => l),
      correctChoiceId: `letter-${target}`,
    };
  }
  if (level === 2) {
    // Vowel hunt: one vowel among consonants.
    const vowel = pick(rng, VOWELS);
    const wrong = distractors(rng, CONSONANTS, vowel, 2, (l) => l);
    return {
      ...base,
      prompt: "Tap the vowel letter!",
      promptSub: "Vowels are A, E, I, O, U",
      choices: shuffle(rng, [vowel, ...wrong]).map((l) => ({
        id: `letter-${l}`,
        label: l,
      })),
      correctChoiceId: `letter-${vowel}`,
    };
  }
  // Level 3: complete the alphabet sequence A B C ?
  const start = Math.floor(rng() * 23);
  const seq = ALPHABET.slice(start, start + 3);
  const target = ALPHABET[start + 3];
  return {
    ...base,
    prompt: "Which letter comes next?",
    tiles: [...seq, "_"],
    choices: letterChoices(rng, target, (l) => l),
    correctChoiceId: `letter-${target}`,
  };
}

/* ------------------------------- Spelling ------------------------------ */

function generateSpelling(
  pack: ContentPack,
  band: AgeBand,
  level: number,
  rng: Rng,
): Question {
  let pool = pack.spellWords;
  if (band === "little") pool = pack.spellWords.filter((w) => w.tier === 1);
  else if (band === "growing")
    pool = pack.spellWords.filter((w) =>
      level <= 1 ? w.tier === 1 : w.tier === 2,
    );
  else
    pool = pack.spellWords.filter((w) =>
      level <= 1 ? w.tier === 2 : w.tier === 3,
    );
  const entry = pick(rng, pool.length > 0 ? pool : pack.spellWords);

  let blankIndex: number;
  if (band === "little") blankIndex = 0;
  else if (band === "growing") {
    blankIndex =
      level <= 1
        ? rng() < 0.5
          ? 0
          : Math.floor(entry.word.length / 2)
        : level === 2
          ? Math.floor(entry.word.length / 2)
          : entry.word.length - 1;
  } else {
    blankIndex =
      level === 2
        ? Math.floor(entry.word.length / 2)
        : Math.floor(rng() * entry.word.length);
  }

  const answerLetter = entry.word[blankIndex];
  const tiles = entry.word
    .split("")
    .map((ch, i) => (i === blankIndex ? "_" : ch));

  // Distractors: other letters from the word first (plausible), then alphabet.
  const inWord = entry.word.split("").filter((ch) => ch !== answerLetter);
  const wrongPool = [...new Set([...inWord, ...ALPHABET])];
  const wrong = distractors(rng, wrongPool, answerLetter, 2, (l) => l);
  const letters = shuffle(rng, [answerLetter, ...wrong]);

  return {
    mode: "spelling",
    band,
    level,
    prompt: "Which letter finishes the word?",
    promptSub: entry.hint,
    bigEmoji: entry.emoji,
    tiles,
    choices: letters.map((l) => ({ id: `letter-${l}`, label: l })),
    correctChoiceId: `letter-${answerLetter}`,
  };
}

/* ------------------------------- Counting ------------------------------ */

function numberChoices(rng: Rng, pack: ContentPack, answer: number): Choice[] {
  const offsets = shuffle(rng, [1, -1, 2, -2, 3, -3, 4, -4, 5, 10, -10]);
  const values = new Set([answer]);
  for (const off of offsets) {
    if (values.size >= 3) break;
    const v = answer + off;
    if (v >= 0 && v <= 100) values.add(v);
  }
  let bump = 1;
  while (values.size < 3) values.add(answer + bump++);
  return shuffle(rng, [...values]).map((v) => ({
    id: `num-${v}`,
    label: String(v),
    subLabel:
      v >= 1 && v <= pack.numberWords.length ? pack.numberWords[v - 1] : undefined,
  }));
}

function countingQuestion(
  pack: ContentPack,
  band: AgeBand,
  level: number,
  partial: Omit<Question, "mode" | "band" | "level" | "choices" | "correctChoiceId">,
  answer: number,
  rng: Rng,
): Question {
  return {
    mode: "counting",
    band,
    level,
    ...partial,
    choices: numberChoices(rng, pack, answer),
    correctChoiceId: `num-${answer}`,
  };
}

function generateCounting(
  pack: ContentPack,
  band: AgeBand,
  level: number,
  rng: Rng,
): Question {
  const obj = pick(rng, pack.countObjects);
  const rand = (min: number, max: number) =>
    min + Math.floor(rng() * (max - min + 1));

  if (band === "little") {
    const [min, max] = level <= 1 ? [1, 5] : level === 2 ? [3, 8] : [5, 10];
    const count = rand(min, max);
    return countingQuestion(
      pack,
      band,
      level,
      {
        prompt: `How many ${obj.name} can you count?`,
        promptSub: "Point at each one and count out loud!",
        countGroups: [{ emoji: obj.emoji, count }],
      },
      count,
      rng,
    );
  }

  if (band === "growing") {
    if (level >= 3) {
      const a = rand(2, 9);
      const b = rand(2, 9);
      return countingQuestion(
        pack,
        band,
        level,
        {
          prompt: `How many ${obj.name} are there altogether?`,
          promptSub: `${a} + ${b} = ?`,
          countGroups: [
            { emoji: obj.emoji, count: a },
            { emoji: obj.emoji, count: b },
          ],
        },
        a + b,
        rng,
      );
    }
    const [min, max] = level <= 1 ? [8, 15] : [12, 20];
    const count = rand(min, max);
    return countingQuestion(
      pack,
      band,
      level,
      {
        prompt: `How many ${obj.name} can you count?`,
        promptSub: "Take your time, count them all!",
        countGroups: [{ emoji: obj.emoji, count }],
      },
      count,
      rng,
    );
  }

  // Big Kids
  if (level <= 1) {
    const a = rand(3, 9);
    const b = rand(3, 9);
    return countingQuestion(
      pack,
      band,
      level,
      {
        prompt: `How many ${obj.name} are there altogether?`,
        promptSub: `${a} + ${b} = ?`,
        countGroups: [
          { emoji: obj.emoji, count: a },
          { emoji: obj.emoji, count: b },
        ],
      },
      a + b,
      rng,
    );
  }
  if (level === 2) {
    const a = rand(7, 15);
    const b = rand(2, a - 2);
    return countingQuestion(
      pack,
      band,
      level,
      {
        prompt: `You have ${a} ${obj.name}. ${b} swim away! How many are left?`,
        promptSub: `${a} − ${b} = ?`,
        countGroups: [{ emoji: obj.emoji, count: a, fadedFrom: a - b }],
      },
      a - b,
      rng,
    );
  }
  // Level 3: multiplication as groups of objects.
  const groups = rand(2, 5);
  const per = rand(2, 5);
  return countingQuestion(
    pack,
    band,
    level,
    {
      prompt: `${groups} groups of ${per} ${obj.name}. How many ${obj.name} altogether?`,
      promptSub: `${groups} × ${per} = ?`,
      countGroups: Array.from({ length: groups }, () => ({
        emoji: obj.emoji,
        count: per,
      })),
    },
    groups * per,
    rng,
  );
}

/* -------------------------------- Words -------------------------------- */

function animalPictureChoices(
  rng: Rng,
  pack: ContentPack,
  answerName: string,
): { choices: Choice[]; correctChoiceId: string } {
  const animal = pack.animals.find((a) => a.name === answerName)!;
  const wrong = distractors(rng, pack.animals, animal, 2, (a) => a.name);
  return {
    choices: shuffle(rng, [animal, ...wrong]).map((a) => ({
      id: `animal-${a.name}`,
      label: a.name,
      emoji: a.emoji,
    })),
    correctChoiceId: `animal-${animal.name}`,
  };
}

function animalWordChoices(
  rng: Rng,
  pack: ContentPack,
  answerName: string,
): { choices: Choice[]; correctChoiceId: string } {
  const animal = pack.animals.find((a) => a.name === answerName)!;
  const wrong = distractors(rng, pack.animals, animal, 2, (a) => a.name);
  return {
    choices: shuffle(rng, [animal, ...wrong]).map((a) => ({
      id: `animal-${a.name}`,
      label: a.name,
    })),
    correctChoiceId: `animal-${animal.name}`,
  };
}

function colourSwatchChoices(
  rng: Rng,
  pack: ContentPack,
  answerName: string,
): { choices: Choice[]; correctChoiceId: string } {
  const colour = pack.colours.find((c) => c.name === answerName)!;
  const wrong = distractors(rng, pack.colours, colour, 2, (c) => c.name);
  return {
    choices: shuffle(rng, [colour, ...wrong]).map((c) => ({
      id: `colour-${c.name}`,
      label: c.name,
      colourHex: c.hex,
    })),
    correctChoiceId: `colour-${colour.name}`,
  };
}

function colourWordChoices(
  rng: Rng,
  pack: ContentPack,
  answerName: string,
): { choices: Choice[]; correctChoiceId: string } {
  const colour = pack.colours.find((c) => c.name === answerName)!;
  const wrong = distractors(rng, pack.colours, colour, 2, (c) => c.name);
  return {
    choices: shuffle(rng, [colour, ...wrong]).map((c) => ({
      id: `colour-${c.name}`,
      label: c.name,
    })),
    correctChoiceId: `colour-${colour.name}`,
  };
}

function generateWords(
  pack: ContentPack,
  band: AgeBand,
  level: number,
  rng: Rng,
): Question {
  const base = { mode: "words" as Mode, band, level };
  const animal = pick(rng, pack.animals);
  const colour = pick(rng, pack.colours);

  if (band === "big" && level >= 3) {
    // Comprehension facts.
    if (rng() < 0.5) {
      const fact = pick(rng, pack.animalFacts);
      return {
        ...base,
        prompt: fact.question,
        promptSub: "Think carefully!",
        ...animalWordChoices(rng, pack, fact.answerName),
      };
    }
    const fact = pick(rng, pack.colourFacts);
    return {
      ...base,
      prompt: fact.question,
      promptSub: "Think carefully!",
      ...colourWordChoices(rng, pack, fact.answerName),
    };
  }

  // Word -> picture/swatch for younger/lower levels; reverse as levels rise.
  const reverse =
    band === "little"
      ? level >= 3
      : band === "growing"
        ? level >= 2
        : level >= 1;
  const useColour =
    band === "little"
      ? level === 2
      : band === "growing"
        ? level === 2 || (level >= 3 && rng() < 0.5) // L3 mixes animals + colours
        : level === 2;

  if (useColour) {
    if (reverse && !(band === "little")) {
      return {
        ...base,
        prompt: "What colour is this?",
        promptSub: "Tap the right word!",
        swatchHex: colour.hex,
        ...colourWordChoices(rng, pack, colour.name),
      };
    }
    return {
      ...base,
      prompt: `Tap the colour: ${colour.name}`,
      promptSub: "Which one is that colour?",
      ...colourSwatchChoices(rng, pack, colour.name),
    };
  }

  if (reverse) {
    return {
      ...base,
      prompt: "What is this animal called?",
      promptSub: "Tap the right word!",
      bigEmoji: animal.emoji,
      ...animalWordChoices(rng, pack, animal.name),
    };
  }
  return {
    ...base,
    prompt: `Tap the picture for: ${animal.name}`,
    promptSub: "Which animal is it?",
    ...animalPictureChoices(rng, pack, animal.name),
  };
}

/* ------------------------------ Entry point ---------------------------- */

export function generateQuestion(
  pack: ContentPack,
  mode: Mode,
  band: AgeBand,
  level: number,
  rng: Rng = Math.random,
): Question {
  const lvl = Math.min(3, Math.max(1, Math.floor(level) || 1));
  switch (mode) {
    case "letters":
      return generateLetters(pack, band, lvl, rng);
    case "spelling":
      return generateSpelling(pack, band, lvl, rng);
    case "counting":
      return generateCounting(pack, band, lvl, rng);
    case "words":
      return generateWords(pack, band, lvl, rng);
  }
}
