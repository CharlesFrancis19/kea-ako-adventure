import { describe, expect, it } from "vitest";
import { buyItem, canAfford, getItem, SHOP_ITEMS, toggleEquip } from "../shop";

describe("shop catalogue", () => {
  it("has the ten goofy items with unique ids and positive prices", () => {
    expect(SHOP_ITEMS).toHaveLength(10);
    const ids = SHOP_ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([
      "cone-hat",
      "pineapple-shades",
      "gumboots",
      "cape",
      "tutu",
      "moustache",
      "flower-crown",
      "party-hat",
      "rocket",
      "banana-hat",
    ]);
    for (const item of SHOP_ITEMS) {
      expect(item.price).toBeGreaterThan(0);
      expect(item.name.length).toBeGreaterThan(0);
    }
  });
});

describe("buyItem", () => {
  it("buys an affordable item and deducts the price", () => {
    const cape = getItem("cape")!;
    const res = buyItem(100, [], "cape");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.points).toBe(100 - cape.price);
      expect(res.ownedItems).toEqual(["cape"]);
    }
  });

  it("refuses when the player cannot afford it", () => {
    const res = buyItem(10, [], "rocket");
    expect(res).toEqual({ ok: false, reason: "not-enough-points" });
  });

  it("never sells the same item twice", () => {
    const first = buyItem(500, [], "tutu");
    expect(first.ok).toBe(true);
    if (first.ok) {
      const second = buyItem(first.points, first.ownedItems, "tutu");
      expect(second).toEqual({ ok: false, reason: "already-owned" });
    }
  });

  it("refuses unknown items", () => {
    expect(buyItem(9999, [], "jetpack-deluxe")).toEqual({
      ok: false,
      reason: "unknown-item",
    });
  });

  it("allows buying with exactly the right number of points", () => {
    const cone = getItem("cone-hat")!;
    expect(canAfford(cone.price, cone)).toBe(true);
    const res = buyItem(cone.price, [], "cone-hat");
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.points).toBe(0);
  });
});

describe("toggleEquip", () => {
  it("equips an owned item and unequips it again", () => {
    const owned = ["cape", "tutu"];
    const equipped = toggleEquip(owned, [], "cape");
    expect(equipped).toEqual(["cape"]);
    expect(toggleEquip(owned, equipped!, "cape")).toEqual([]);
  });

  it("cannot equip an item that is not owned", () => {
    expect(toggleEquip([], [], "cape")).toBeNull();
    expect(toggleEquip(["tutu"], [], "cape")).toBeNull();
  });

  it("keeps other equipped items when toggling one", () => {
    const next = toggleEquip(["cape", "tutu"], ["cape"], "tutu");
    expect(next).toEqual(["cape", "tutu"]);
  });
});
