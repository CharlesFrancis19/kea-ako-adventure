import type { ContentPack } from "./types";
import { englishPack } from "./english";

export * from "./types";
export { englishPack };

/**
 * The content pack the game currently teaches from.
 *
 * PLANNED NEXT FEATURE: a te reo Māori pack. To add it, create
 * `te-reo.ts` in this folder implementing the same `ContentPack`
 * interface and select it here (or add a language switcher that picks
 * between `englishPack` and the new pack). Nothing else in the app
 * needs to change — all generators and screens read from a ContentPack.
 */
export const activePack: ContentPack = englishPack;
