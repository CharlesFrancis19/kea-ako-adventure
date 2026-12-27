/**
 * The Goofy Shop: silly dress-up items for Kiki, bought with star points.
 * Pure rules only — rendering lives in the Phaser character rig, keyed by
 * item `id`.
 */

export interface ShopItem {
  id: string;
  name: string;
  emoji: string;
  /** Price in star points. */
  price: number;
  blurb: string;
}

export const SHOP_ITEMS: ShopItem[] = [
  { id: "cone-hat", name: "Traffic Cone Hat", emoji: "🚧", price: 40, blurb: "Safety first, silliness second" },
  { id: "pineapple-shades", name: "Pineapple Sunglasses", emoji: "🍍", price: 60, blurb: "Too cool for the beach" },
  { id: "gumboots", name: "Red Gumboots", emoji: "🥾", price: 50, blurb: "Splash in every puddle" },
  { id: "cape", name: "Superhero Cape", emoji: "🦸", price: 90, blurb: "For very brave hops" },
  { id: "tutu", name: "Pink Tutu", emoji: "🩰", price: 70, blurb: "Twirl power +10" },
  { id: "moustache", name: "Curly Moustache", emoji: "🥸", price: 30, blurb: "Instant grown-up disguise" },
  { id: "flower-crown", name: "Flower Crown", emoji: "🌸", price: 80, blurb: "Fresh from the garden" },
  { id: "party-hat", name: "Party Hat", emoji: "🎉", price: 35, blurb: "Every day is a party" },
  { id: "rocket", name: "Rocket Backpack", emoji: "🚀", price: 120, blurb: "To the Moon (almost)" },
  { id: "banana-hat", name: "Banana Hat", emoji: "🍌", price: 100, blurb: "Potassium on the head" },
];

export const SHOP_ITEM_IDS: string[] = SHOP_ITEMS.map((i) => i.id);

export function getItem(id: string): ShopItem | undefined {
  return SHOP_ITEMS.find((i) => i.id === id);
}

export function canAfford(points: number, item: ShopItem): boolean {
  return points >= item.price;
}

export type BuyResult =
  | { ok: true; points: number; ownedItems: string[] }
  | { ok: false; reason: "unknown-item" | "already-owned" | "not-enough-points" };

/**
 * Buy an item. Never charges twice for the same item, never lets points
 * go negative, never sells an item that doesn't exist.
 */
export function buyItem(
  points: number,
  ownedItems: readonly string[],
  itemId: string,
): BuyResult {
  const item = getItem(itemId);
  if (!item) return { ok: false, reason: "unknown-item" };
  if (ownedItems.includes(itemId)) return { ok: false, reason: "already-owned" };
  if (!canAfford(points, item)) return { ok: false, reason: "not-enough-points" };
  return {
    ok: true,
    points: points - item.price,
    ownedItems: [...ownedItems, itemId],
  };
}

/**
 * Equip or unequip an owned item. Returns the new equipped list, or null
 * if the item isn't owned (you can't wear what you don't have).
 */
export function toggleEquip(
  ownedItems: readonly string[],
  equippedItems: readonly string[],
  itemId: string,
): string[] | null {
  if (!ownedItems.includes(itemId)) return null;
  if (equippedItems.includes(itemId)) {
    return equippedItems.filter((i) => i !== itemId);
  }
  return [...equippedItems, itemId];
}
