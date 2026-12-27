import Phaser from "phaser";

/**
 * Kiki the Kea — a multi-part vector character built entirely from Phaser
 * Graphics (no image assets). Parts are separate objects so the scene can
 * animate them independently:
 *
 *   container
 *   ├─ behindLayer   (cape, rocket backpack)
 *   ├─ tail
 *   ├─ body          (body + belly + legs + feet)
 *   ├─ feetLayer     (red gumboots)
 *   ├─ waistLayer    (pink tutu)
 *   ├─ wing          (pivots at the shoulder — flaps!)
 *   └─ headGroup     (pivots at the neck — nods and shakes)
 *      ├─ head       (head, beak, eye)
 *      └─ headLayer  (hats, flower crown, shades, moustache)
 *
 * Local origin (0,0) is the ground point between Kiki's feet.
 * Kiki faces RIGHT. Total height ≈ 150 units.
 */

const BODY = 0x5c8a3c;
const BODY_DARK = 0x476e2c;
const BELLY = 0x93c06f;
const HEAD_GREEN = 0x6fa04a;
const WING_ORANGE = 0xe8762d;
const BEAK = 0x4a4a4a;
const FOOT = 0x8a6d3b;

export interface KikiRig {
  container: Phaser.GameObjects.Container;
  headGroup: Phaser.GameObjects.Container;
  headG: Phaser.GameObjects.Graphics;
  wing: Phaser.GameObjects.Graphics;
  bodyAll: Phaser.GameObjects.Container;
  setItems: (items: string[], animateNew: boolean) => void;
  getItems: () => string[];
}

interface ItemDef {
  layer: "behind" | "feet" | "waist" | "head";
  anchor: { x: number; y: number };
  draw: (g: Phaser.GameObjects.Graphics) => void;
}

function drawCape(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xe63946, 1);
  g.fillPoints(
    [
      { x: 6, y: -22 },
      { x: -34, y: -14 },
      { x: -52, y: 34 },
      { x: -28, y: 44 },
      { x: 2, y: 18 },
    ],
    true,
  );
  g.fillStyle(0xffd93b, 1);
  g.fillCircle(6, -18, 5); // gold clasp
}

function drawRocket(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xcfd8dc, 1);
  g.lineStyle(3, 0x78909c, 1);
  g.fillRoundedRect(-13, -30, 26, 48, 10);
  g.strokeRoundedRect(-13, -30, 26, 48, 10);
  g.fillStyle(0xe63946, 1);
  g.fillTriangle(-13, 18, 13, 18, 0, 30); // nose cone (bottom fin look)
  g.fillStyle(0x4fc3f7, 1);
  g.fillCircle(0, -12, 6); // window
  g.lineStyle(2, 0x78909c, 1);
  g.strokeCircle(0, -12, 6);
  // Flame
  g.fillStyle(0xff8c42, 1);
  g.fillTriangle(-7, 30, 7, 30, 0, 48);
  g.fillStyle(0xffd93b, 1);
  g.fillTriangle(-4, 30, 4, 30, 0, 41);
}

function drawGumboots(g: Phaser.GameObjects.Graphics): void {
  for (const x of [-13, 11]) {
    g.fillStyle(0xd62828, 1);
    g.fillRoundedRect(x - 6, -14, 12, 13, 3); // leg
    g.fillRoundedRect(x - 6, -5, 18, 6, 3); // foot
    g.fillStyle(0x8d0801, 1);
    g.fillRect(x - 6, -2, 18, 2); // sole line
  }
}

function drawTutu(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xff8fb3, 1);
  g.fillRoundedRect(-31, -8, 62, 11, 5); // waistband
  const colours = [0xffb3c9, 0xff8fb3, 0xffc2d4];
  for (let i = 0; i < 8; i++) {
    g.fillStyle(colours[i % colours.length], 0.95);
    g.fillCircle(-27 + i * 8, 6, 7.5); // scalloped skirt
  }
}

function drawConeHat(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xff7b1c, 1);
  g.fillPoints(
    [
      { x: -11, y: 2 },
      { x: 11, y: 2 },
      { x: 4, y: -24 },
      { x: -4, y: -24 },
    ],
    true,
  );
  g.fillStyle(0xffffff, 1);
  g.fillRect(-7, -14, 14, 6); // reflective stripe
}

function drawPartyHat(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xff5d8f, 1);
  g.fillTriangle(-10, 2, 10, 2, 0, -26);
  g.fillStyle(0xffd93b, 1);
  g.fillTriangle(-6, -8, 6, -8, 0, -18);
  g.fillCircle(0, -29, 5.5); // pompom
}

function drawBananaHat(g: Phaser.GameObjects.Graphics): void {
  g.lineStyle(10, 0xffd93b, 1);
  g.beginPath();
  g.arc(0, 2, 14, Phaser.Math.DegToRad(195), Phaser.Math.DegToRad(345), false);
  g.strokePath();
  g.lineStyle(4, 0xe0a800, 1);
  g.beginPath();
  g.arc(0, 2, 14, Phaser.Math.DegToRad(210), Phaser.Math.DegToRad(330), false);
  g.strokePath();
  g.fillStyle(0x6a994e, 1);
  g.fillRect(-2, -16, 4, 6); // stem
}

function drawFlowerCrown(g: Phaser.GameObjects.Graphics): void {
  const petalColours = [0xff5d8f, 0xffffff, 0xffd93b, 0xb388ff, 0xff8c42];
  for (let i = 0; i < 5; i++) {
    const x = -16 + i * 8;
    const y = -Math.sin((i / 4) * Math.PI) * 4;
    g.fillStyle(petalColours[i % petalColours.length], 1);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      g.fillCircle(x + Math.cos(a) * 3.4, y + Math.sin(a) * 3.4, 2.8);
    }
    g.fillStyle(0xffb703, 1);
    g.fillCircle(x, y, 2.4);
  }
}

function drawShades(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0xffd93b, 1);
  g.fillRoundedRect(-19, -8, 17, 14, 5); // left lens
  g.fillRoundedRect(2, -8, 17, 14, 5); // right lens
  g.fillRect(-3, -4, 6, 4); // bridge
  g.lineStyle(2, 0xd9a404, 0.8);
  g.lineBetween(-16, -6, -5, 4);
  g.lineBetween(-16, 4, -5, -6);
  g.lineBetween(5, -6, 16, 4);
  g.lineBetween(5, 4, 16, -6);
  // Pineapple leaf tuft
  g.fillStyle(0x43a047, 1);
  g.fillTriangle(-2, -8, 3, -8, 0, -18);
  g.fillTriangle(-6, -8, -1, -8, -5, -16);
  g.fillTriangle(2, -8, 7, -8, 6, -16);
}

function drawMoustache(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(0x2b2b2b, 1);
  g.fillEllipse(-4, 2, 17, 8);
  g.fillEllipse(15, 2, 17, 8);
  g.fillCircle(-12, 4, 3.5); // curls
  g.fillCircle(23, 4, 3.5);
}

const ITEM_DEFS: Record<string, ItemDef> = {
  cape: { layer: "behind", anchor: { x: 8, y: -78 }, draw: drawCape },
  rocket: { layer: "behind", anchor: { x: -34, y: -84 }, draw: drawRocket },
  gumboots: { layer: "feet", anchor: { x: 0, y: -2 }, draw: drawGumboots },
  tutu: { layer: "waist", anchor: { x: 0, y: -44 }, draw: drawTutu },
  "cone-hat": { layer: "head", anchor: { x: -2, y: -17 }, draw: drawConeHat },
  "party-hat": { layer: "head", anchor: { x: -2, y: -17 }, draw: drawPartyHat },
  "banana-hat": { layer: "head", anchor: { x: -2, y: -13 }, draw: drawBananaHat },
  "flower-crown": { layer: "head", anchor: { x: 0, y: -14 }, draw: drawFlowerCrown },
  "pineapple-shades": { layer: "head", anchor: { x: 2, y: -2 }, draw: drawShades },
  moustache: { layer: "head", anchor: { x: 12, y: 11 }, draw: drawMoustache },
};

export function buildKiki(scene: Phaser.Scene): KikiRig {
  /* ------------------------------ behind ------------------------------ */
  const behindLayer = scene.add.container(0, 0);

  /* -------------------------------- tail ------------------------------ */
  const tail = scene.add.graphics();
  tail.fillStyle(BODY_DARK, 1);
  tail.fillTriangle(-30, -46, -58, -30, -34, -30);
  tail.fillTriangle(-32, -40, -60, -16, -36, -22);
  tail.fillStyle(WING_ORANGE, 1);
  tail.fillTriangle(-52, -28, -58, -30, -53, -22);

  /* -------------------------------- body ------------------------------ */
  const body = scene.add.graphics();
  // legs
  body.fillStyle(FOOT, 1);
  body.fillRect(-15, -26, 5, 22);
  body.fillRect(9, -26, 5, 22);
  // feet
  body.fillEllipse(-12, -2, 15, 6);
  body.fillEllipse(13, -2, 15, 6);
  // main body
  body.fillStyle(BODY, 1);
  body.fillEllipse(0, -58, 82, 70);
  // belly
  body.fillStyle(BELLY, 1);
  body.fillEllipse(8, -48, 52, 44);

  const feetLayer = scene.add.container(0, 0);
  const waistLayer = scene.add.container(0, 0);

  /* -------------------------------- wing ------------------------------ */
  // Pivot at the shoulder (8,-80); the wing shape hangs down from there.
  const wing = scene.add.graphics({ x: 8, y: -80 });
  wing.fillStyle(BODY_DARK, 1);
  wing.fillEllipse(-4, 24, 30, 52);
  wing.fillStyle(WING_ORANGE, 1);
  wing.fillEllipse(-2, 30, 20, 38); // orange underwing flash

  /* -------------------------------- head ------------------------------ */
  const headGroup = scene.add.container(30, -102);
  const head = scene.add.graphics();
  head.fillStyle(HEAD_GREEN, 1);
  head.fillCircle(0, 0, 22);
  head.fillStyle(BELLY, 0.85);
  head.fillCircle(7, 6, 11); // cheek
  // Kea beak: long, slim and curved — drawn as two tapered shapes.
  head.fillStyle(BEAK, 1);
  head.fillPoints(
    [
      { x: 13, y: -9 },
      { x: 37, y: -3 },
      { x: 40, y: 3 },
      { x: 15, y: 3 },
    ],
    true,
  );
  head.fillStyle(0x666666, 1);
  head.fillPoints(
    [
      { x: 14, y: 4 },
      { x: 31, y: 5 },
      { x: 28, y: 10 },
      { x: 15, y: 9 },
    ],
    true,
  );
  // Eye: white, pupil, cheeky highlight.
  head.fillStyle(0xffffff, 1);
  head.fillCircle(7, -5, 6);
  head.fillStyle(0x1a1a1a, 1);
  head.fillCircle(8.5, -5, 3.1);
  head.fillStyle(0xffffff, 1);
  head.fillCircle(9.8, -6.4, 1.2);

  const headLayer = scene.add.container(0, 0);
  headGroup.add([head, headLayer]);

  const bodyAll = scene.add.container(0, 0, [
    behindLayer,
    tail,
    body,
    feetLayer,
    waistLayer,
    wing,
    headGroup,
  ]);
  const container = scene.add.container(0, 0, [bodyAll]);

  /* ------------------------------- items ------------------------------ */
  const layers: Record<ItemDef["layer"], Phaser.GameObjects.Container> = {
    behind: behindLayer,
    feet: feetLayer,
    waist: waistLayer,
    head: headLayer,
  };
  const itemObjects = new Map<string, Phaser.GameObjects.Graphics>();
  let currentItems: string[] = [];

  function setItems(items: string[], animateNew: boolean): void {
    const next = items.filter((id) => ITEM_DEFS[id]);
    // Remove unequipped.
    for (const [id, obj] of [...itemObjects.entries()]) {
      if (!next.includes(id)) {
        obj.destroy();
        itemObjects.delete(id);
      }
    }
    // Add newly equipped (with a pop-in bounce).
    for (const id of next) {
      if (itemObjects.has(id)) continue;
      const def = ITEM_DEFS[id];
      const g = scene.add.graphics({ x: def.anchor.x, y: def.anchor.y });
      def.draw(g);
      layers[def.layer].add(g);
      itemObjects.set(id, g);
      if (animateNew) {
        g.setScale(0.1);
        scene.tweens.add({
          targets: g,
          scale: 1,
          duration: 380,
          ease: "Back.easeOut",
        });
      }
    }
    currentItems = next;
  }

  return {
    container,
    headGroup,
    headG: head,
    wing,
    bodyAll,
    setItems,
    getItems: () => [...currentItems],
  };
}
