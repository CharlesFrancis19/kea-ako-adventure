/**
 * Content pack types.
 *
 * ALL teaching content in the game comes from a ContentPack. The game logic
 * (question generators, UI) only ever talks to these types, never to a
 * specific language. Today the only pack is English (`english.ts`).
 *
 * A te reo Māori pack can be added later by creating a second file that
 * satisfies this same interface (e.g. `te-reo.ts`) and selecting it in
 * `index.ts` — no game code needs to change.
 */

export interface LetterEntry {
  /** Single uppercase letter, A-Z. */
  letter: string;
  /** Example word that starts with the letter, e.g. "Apple". */
  word: string;
  /** Big friendly picture for the word. */
  emoji: string;
}

export interface SpellWord {
  /** The word to spell, UPPERCASE, letters A-Z only, e.g. "DOG". */
  word: string;
  /** Picture shown with the word. */
  emoji: string;
  /** Friendly clue read/shown to the child, e.g. "A pet that barks". */
  hint: string;
  /**
   * Difficulty tier used by the age bands:
   * 1 = short 3-letter words (Little), 2 = 4-letter words (Growing),
   * 3 = longer 5-7 letter words (Big Kids).
   */
  tier: 1 | 2 | 3;
}

export interface FactQuestion {
  /** e.g. "Which animal can fly?" */
  question: string;
  /** `name` of the correct entry in the matching list (animals/colours). */
  answerName: string;
}

export interface CountObject {
  /** Plural name, e.g. "fish". */
  name: string;
  emoji: string;
}

export interface ColourEntry {
  /** English colour name, lowercase, e.g. "red". */
  name: string;
  /** Hex swatch used to render the colour choice. */
  hex: string;
}

export interface AnimalEntry {
  /** English animal name, lowercase, e.g. "dog". */
  name: string;
  emoji: string;
}

export interface ContentPack {
  /** Stable id, e.g. "en". */
  id: string;
  /** Human name, e.g. "English". */
  name: string;
  letters: LetterEntry[];
  spellWords: SpellWord[];
  /** Number words where index 0 is the word for 1 ("one"), index 19 for 20. */
  numberWords: string[];
  countObjects: CountObject[];
  colours: ColourEntry[];
  animals: AnimalEntry[];
  /** Big Kids comprehension questions answered from `animals`. */
  animalFacts: FactQuestion[];
  /** Big Kids comprehension questions answered from `colours`. */
  colourFacts: FactQuestion[];
}
