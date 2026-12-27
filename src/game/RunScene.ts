import Phaser from "phaser";
import { gameBridge, type RunStartPayload } from "@/lib/bridge";
import { GATE_BONUS_STARS, runProfileForBand, type RunProfile, type SceneId } from "@/lib/game";
import { playGateOpen, playJump, playStar } from "@/lib/sound";

export const WORLD_W = 1280;
export const WORLD_H = 720;

const GROUND_H = 104;
const KIKI_X = 300;
/** Kiki's reference height on a 720-tall stage. Her live height scales
 * with the actual viewport height (~14% of it, clamped 60..100) so she
 * stays small relative to the world on any screen — see computeLayout.
 * All item anchors are defined at this reference size and scaled. */
const BASE_KIKI_H = 100;

type SceneMode = "idle" | "run" | "gate" | "opening" | "done";

interface StarObj {
  kind: "star";
  courseX: number;
  baseY: number;
  phase: number;
  sprite: Phaser.GameObjects.Image;
  collected: boolean;
}

interface GateObj {
  kind: "gate";
  courseX: number;
  index: number;
  container: Phaser.GameObjects.Container;
  doorL: Phaser.GameObjects.Image;
  doorR: Phaser.GameObjects.Image;
  sign: Phaser.GameObjects.Container;
  triggered: boolean;
  opened: boolean;
}

interface FlagObj {
  kind: "flag";
  courseX: number;
  container: Phaser.GameObjects.Container;
}

type CourseObj = StarObj | GateObj | FlagObj;

/* Item anchor points on Kiki, in container space (feet at 0,0), tuned to
 * the idle sprite's proportions at the reference height (BASE_KIKI_H). */
const ANCHORS = {
  crown: { x: 7, y: -93 },
  eye: { x: 15, y: -76 },
  beak: { x: 33, y: -57 },
  waist: { x: -2, y: -35 },
  back: { x: -30, y: -57 },
  footL: { x: -8, y: 2 },
  footR: { x: 11, y: 2 },
};

export class RunScene extends Phaser.Scene {
  private mode: SceneMode = "idle";
  private zone: SceneId = "beach";

  /* Live viewport geometry — the game runs in Phaser Scale RESIZE mode,
   * so these track the actual canvas size (full screen during a run)
   * and everything in the world is laid out from them. */
  private viewW = WORLD_W;
  private viewH = WORLD_H;
  private groundTop = WORLD_H - GROUND_H;
  private feetY = WORLD_H - GROUND_H + 76;
  private kikiX = KIKI_X;
  private kikiH = BASE_KIKI_H;
  private itemDefs: Record<
    string,
    { x: number; y: number; ox: number; oy: number; rot?: number; scale?: number }
  > = {};

  private bgTile!: Phaser.GameObjects.TileSprite;
  private groundTile!: Phaser.GameObjects.TileSprite;
  private clouds: Phaser.GameObjects.Image[] = [];
  private tufts: Phaser.GameObjects.Image[] = [];

  private kikiGroup!: Phaser.GameObjects.Container;
  private kiki!: Phaser.GameObjects.Image;
  private capeSprite!: Phaser.GameObjects.Image;
  private itemSprites = new Map<string, Phaser.GameObjects.Image>();
  private flame!: Phaser.GameObjects.Image;
  private shadow!: Phaser.GameObjects.Image;

  private sparkle!: Phaser.GameObjects.Particles.ParticleEmitter;
  private confetti!: Phaser.GameObjects.Particles.ParticleEmitter;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;

  private profile: RunProfile = runProfileForBand("little");
  private equipped: string[] = [];

  private distance = 0;
  private speed = 0;
  private dashUntil = 0;
  private course: CourseObj[] = [];
  private spawnIdx = 0;
  private totalGates = 0;
  private gatesPassed = 0;
  private runStars = 0;

  private vy = 0;
  private grounded = true;
  private jumpsUsed = 0;
  private runFrameTime = 0;
  private runFrameA = true;
  private lastStarSound = 0;
  private nextTuftAt = 300;

  constructor() {
    super("RunScene");
  }

  preload(): void {
    this.load.image("zone-beach", "zones/beach.webp");
    this.load.image("zone-bush", "zones/bush.webp");
    this.load.image("zone-mountains", "zones/mountains.webp");
    this.load.image("kiki-idle", "sprites/kiki-idle.png");
    this.load.image("kiki-run-a", "sprites/kiki-run-a.png");
    this.load.image("kiki-run-b", "sprites/kiki-run-b.png");
    this.load.image("kiki-jump", "sprites/kiki-jump.png");
    this.load.image("kiki-celebrate", "sprites/kiki-celebrate.png");
  }

  create(): void {
    this.makeHelperTextures();
    this.makeItemTextures();
    this.computeLayout();

    // --- backdrop: mirrored painted zone, slow parallax ---
    this.bgTile = this.add
      .tileSprite(0, 0, this.viewW, this.viewH, this.wideTexture(this.zone))
      .setOrigin(0, 0)
      .setDepth(0);
    const bgScale = this.viewH / 1152;
    this.bgTile.tileScaleX = bgScale;
    this.bgTile.tileScaleY = bgScale;

    // --- drifting clouds ---
    for (let i = 0; i < 4; i++) {
      const c = this.add
        .image(Phaser.Math.Between(0, this.viewW), Phaser.Math.Between(36, 190), "cloud")
        .setDepth(1)
        .setAlpha(0.8)
        .setScale(Phaser.Math.FloatBetween(0.9, 1.7));
      c.setData("f", c.scaleX);
      this.clouds.push(c);
    }

    // --- ground strip ---
    this.groundTile = this.add
      .tileSprite(0, this.groundTop, this.viewW, GROUND_H, `ground-${this.zone}`)
      .setOrigin(0, 0)
      .setDepth(2);

    // --- particles ---
    this.sparkle = this.add.particles(0, 0, "spark", {
      speed: { min: 40, max: 170 },
      lifespan: 380,
      scale: { start: 1, end: 0 },
      tint: [0xffe066, 0xffffff, 0xffc93c],
      emitting: false,
    }).setDepth(8);
    this.confetti = this.add.particles(0, 0, "spark", {
      speed: { min: 180, max: 430 },
      angle: { min: 200, max: 340 },
      gravityY: 520,
      lifespan: 950,
      scale: { start: 1.15, end: 0.3 },
      rotate: { min: 0, max: 360 },
      tint: [0xff5d8f, 0xffc93c, 0x3ec1d3, 0xffffff, 0x95e06c],
      emitting: false,
    }).setDepth(9);
    this.dust = this.add.particles(0, 0, "puff", {
      speed: { min: 25, max: 95 },
      lifespan: 460,
      scale: { start: 0.6, end: 1.6 },
      alpha: { start: 0.5, end: 0 },
      tint: 0xd9c9a3,
      emitting: false,
    }).setDepth(3);

    // --- Kiki ---
    this.shadow = this.add
      .image(this.kikiX, this.feetY + 10, "shadow")
      .setDepth(4)
      .setAlpha(0.32)
      .setDisplaySize(76, 15);
    this.buildKiki();

    // --- bridge wiring ---
    gameBridge.on("start-run", (p) => this.startRun(p as RunStartPayload));
    gameBridge.on("stop-run", () => this.stopRun());
    gameBridge.on("gate-open", () => this.openGate());
    gameBridge.on("wrong", () => this.shakeKiki());
    gameBridge.on("equip", (p) => {
      if (Array.isArray(p)) this.setEquipped(p as string[]);
    });
    gameBridge.on("set-zone", (p) => {
      if (typeof p === "string") this.setZone(p as SceneId);
    });
    gameBridge.on("celebrate", () => this.idleCelebrate());

    this.setZone(gameBridge.lastZone);
    this.setEquipped(gameBridge.lastEquipped);

    // --- jump input ---
    this.input.on("pointerdown", () => this.tryJump());
    this.input.keyboard?.on("keydown-SPACE", () => this.tryJump());
    this.input.keyboard?.on("keydown-UP", () => this.tryJump());

    // --- follow the canvas when it resizes (fullscreen runs, rotation) ---
    this.scale.on("resize", (size: Phaser.Structs.Size) => {
      this.handleResize(size.width, size.height);
    });
    this.handleResize(this.scale.width, this.scale.height);

    gameBridge.emit("scene-ready");
  }

  /* ------------------------------ layout ------------------------------- */

  /** Recompute world geometry from the current canvas size. */
  private computeLayout(): void {
    const w = this.scale.width || WORLD_W;
    const h = this.scale.height || WORLD_H;
    this.viewW = w;
    this.viewH = h;
    this.groundTop = h - GROUND_H;
    this.feetY = this.groundTop + 76;
    this.kikiX = Math.round(Phaser.Math.Clamp(w * 0.24, 110, KIKI_X));
    // ~14% of the play-area height, so the world feels big around her
    // in portrait and landscape alike.
    this.kikiH = Math.round(Phaser.Math.Clamp(h * 0.14, 60, BASE_KIKI_H));
  }

  /** Scale factor for everything pinned to Kiki's body. */
  private get kikiF(): number {
    return this.kikiH / BASE_KIKI_H;
  }

  /** Re-apply Kiki's size and every item anchor at the current scale. */
  private applyKikiScale(): void {
    if (!this.kiki) return;
    const f = this.kikiF;
    this.setKikiTexture(this.kiki.texture.key);
    this.capeSprite.setPosition(-23 * f, -64 * f).setScale(0.32 * f);
    for (const [id, d] of Object.entries(this.itemDefs)) {
      const s = this.itemSprites.get(id);
      if (s) s.setPosition(d.x * f, d.y * f).setScale((d.scale ?? 1) * f);
    }
    this.flame
      .setPosition((ANCHORS.back.x - 13) * f, (ANCHORS.back.y + 27) * f)
      .setScale(0.31 * f);
  }

  /** Re-lay the world out after the canvas changes size. */
  private handleResize(w: number, h: number): void {
    if (!w || !h || !this.bgTile) return;
    this.computeLayout();
    this.bgTile.setSize(this.viewW, this.viewH);
    const bgScale = this.viewH / 1152;
    this.bgTile.tileScaleX = bgScale;
    this.bgTile.tileScaleY = bgScale;
    this.groundTile.setPosition(0, this.groundTop);
    this.groundTile.setSize(this.viewW, GROUND_H);
    this.kikiGroup.setX(this.kikiX);
    if (this.grounded) this.kikiGroup.setY(this.feetY);
    this.shadow.setPosition(this.kikiX, this.feetY + 10);
    this.applyKikiScale();
    // Clouds were sized for a wide stage — shrink them on narrow ones.
    const cloudScale = Phaser.Math.Clamp(this.viewW / WORLD_W, 0.38, 1);
    for (const c of this.clouds) {
      c.setScale((c.getData("f") as number) * cloudScale);
    }
  }

  /* --------------------------- Kiki & items ---------------------------- */

  private buildKiki(): void {
    this.capeSprite = this.add
      .image(-23, -64, "item-cape")
      .setOrigin(0.88, 0.1)
      .setScale(0.32)
      .setVisible(false);
    this.kiki = this.add.image(0, 0, "kiki-idle").setOrigin(0.5, 1);
    this.setKikiTexture("kiki-idle");

    this.kikiGroup = this.add.container(this.kikiX, this.feetY, [this.capeSprite, this.kiki]);
    this.kikiGroup.setDepth(5);

    const defs: typeof this.itemDefs = {
      "cone-hat": { x: 10, y: -91, ox: 0.5, oy: 1, rot: -0.06, scale: 0.43 },
      "party-hat": { x: 10, y: -91, ox: 0.5, oy: 1, rot: 0.1, scale: 0.41 },
      "banana-hat": { x: 10, y: -90, ox: 0.5, oy: 1, rot: -0.04, scale: 0.41 },
      "flower-crown": { x: 7, y: -99, ox: 0.5, oy: 0.45, rot: 0.04, scale: 0.32 },
      "pineapple-shades": { ...ANCHORS.eye, ox: 0.5, oy: 0.5, scale: 0.31 },
      moustache: { ...ANCHORS.beak, ox: 0.5, oy: 0.5, scale: 0.28 },
      tutu: { ...ANCHORS.waist, ox: 0.5, oy: 0.32, scale: 0.34 },
      gumboots: { x: 1, y: 2, ox: 0.5, oy: 0.72, scale: 0.28 },
      rocket: { ...ANCHORS.back, ox: 0.5, oy: 0.5, rot: -0.32, scale: 0.31 },
    };
    this.itemDefs = defs;
    for (const [id, d] of Object.entries(defs)) {
      const s = this.add
        .image(d.x, d.y, `item-${id}`)
        .setOrigin(d.ox, d.oy)
        .setScale(d.scale ?? 1)
        .setRotation(d.rot ?? 0)
        .setVisible(false);
      this.itemSprites.set(id, s);
      this.kikiGroup.add(s);
    }
    // Rocket flame sits under the rocket, shown only mid-jump.
    this.flame = this.add
      .image(ANCHORS.back.x - 13, ANCHORS.back.y + 27, "item-flame")
      .setOrigin(0.5, 0)
      .setScale(0.31)
      .setVisible(false);
    this.kikiGroup.add(this.flame);
    // The cape must render behind the body.
    this.kikiGroup.sendToBack(this.capeSprite);
  }

  private setKikiTexture(key: string): void {
    this.kiki.setTexture(key);
    const frame = this.kiki.frame;
    const ratio = frame.width / frame.height;
    this.kiki.setDisplaySize(this.kikiH * ratio, this.kikiH);
  }

  private setEquipped(items: string[]): void {
    this.equipped = items;
    for (const [id, sprite] of this.itemSprites) {
      sprite.setVisible(items.includes(id));
    }
    this.capeSprite.setVisible(items.includes("cape"));
    if (!items.includes("rocket")) this.flame.setVisible(false);
  }

  /* ------------------------------ zones -------------------------------- */

  private wideCache = new Map<SceneId, string>();

  /** Mirror-extend a zone painting so the tile wrap has no hard seam. */
  private wideTexture(zone: SceneId): string {
    const cached = this.wideCache.get(zone);
    if (cached) return cached;
    const key = `zone-${zone}`;
    const src = this.textures.get(key).getSourceImage() as HTMLImageElement;
    const wideKey = `${key}-wide`;
    if (this.textures.exists(wideKey)) {
      this.wideCache.set(zone, wideKey);
      return wideKey;
    }
    const tex = this.textures.createCanvas(wideKey, src.width * 2, src.height);
    if (!tex) return key;
    const ctx = tex.getContext();
    ctx.drawImage(src, 0, 0);
    ctx.save();
    ctx.translate(src.width * 2, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(src, 0, 0);
    ctx.restore();
    tex.refresh();
    this.wideCache.set(zone, wideKey);
    return wideKey;
  }

  private setZone(zone: SceneId): void {
    if (this.mode === "run" || this.mode === "gate" || this.mode === "opening") return;
    this.zone = zone;
    this.bgTile.setTexture(this.wideTexture(zone));
    this.groundTile.setTexture(`ground-${zone}`);
  }

  /* --------------------------- run lifecycle --------------------------- */

  private startRun(payload: RunStartPayload): void {
    this.clearCourse();
    if (this.breathing) {
      this.breathing.stop();
      this.breathing = null;
    }
    this.zone = payload.zone;
    this.bgTile.setTexture(this.wideTexture(payload.zone));
    this.groundTile.setTexture(`ground-${payload.zone}`);
    this.profile = runProfileForBand(payload.band);
    this.totalGates = payload.gates;
    this.setEquipped(payload.equipped);
    this.distance = 0;
    this.runStars = 0;
    this.gatesPassed = 0;
    this.speed = this.profile.baseSpeed * 0.6;
    this.vy = 0;
    this.grounded = true;
    this.jumpsUsed = 0;
    this.buildCourse(payload.gates);
    this.mode = "run";
    this.setKikiTexture("kiki-run-a");
  }

  private stopRun(): void {
    this.clearCourse();
    this.mode = "idle";
    this.speed = 0;
    this.vy = 0;
    this.grounded = true;
    this.kikiGroup.setPosition(this.kikiX, this.feetY);
    this.kikiGroup.setScale(1, 1);
    this.kikiGroup.setRotation(0);
    this.setKikiTexture("kiki-idle");
    this.startBreathing();
  }

  private clearCourse(): void {
    for (const obj of this.course) {
      if (obj.kind === "star") obj.sprite?.destroy();
      else obj.container?.destroy();
    }
    this.course = [];
    this.spawnIdx = 0;
    for (const t of this.tufts) t.destroy();
    this.tufts = [];
  }

  private buildCourse(gates: number): void {
    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    const objs: CourseObj[] = [];
    let x = 950; // breathing room before the fun starts

    const starLine = (at: number, y: number, n: number, gap = 66) => {
      for (let i = 0; i < n; i++) {
        objs.push({
          kind: "star",
          courseX: at + i * gap,
          baseY: y,
          phase: Math.random() * Math.PI * 2,
          sprite: undefined as unknown as Phaser.GameObjects.Image,
          collected: false,
        });
      }
    };
    const starArc = (at: number) => {
      const n = 6;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        objs.push({
          kind: "star",
          courseX: at + t * 340,
          baseY: this.feetY - 52 - Math.sin(t * Math.PI) * 138,
          phase: Math.random() * Math.PI * 2,
          sprite: undefined as unknown as Phaser.GameObjects.Image,
          collected: false,
        });
      }
    };

    for (let g = 0; g < gates; g++) {
      const segLen = rand(1650, 2000);
      // Two star patterns per segment, placed along the way.
      const p1 = Math.random();
      if (p1 < 0.45) starLine(x + segLen * 0.22, this.feetY - 50, 5);
      else starArc(x + segLen * 0.16);
      const p2 = Math.random();
      if (p2 < 0.5) starArc(x + segLen * 0.55);
      else starLine(x + segLen * 0.6, this.feetY - 50, 4);
      x += segLen;
      objs.push({
        kind: "gate",
        courseX: x,
        index: g + 1,
        container: undefined as unknown as Phaser.GameObjects.Container,
        doorL: undefined as unknown as Phaser.GameObjects.Image,
        doorR: undefined as unknown as Phaser.GameObjects.Image,
        sign: undefined as unknown as Phaser.GameObjects.Container,
        triggered: false,
        opened: false,
      });
      x += 420; // gap after the gate before the next segment
    }
    x += 700;
    objs.push({
      kind: "flag",
      courseX: x,
      container: undefined as unknown as Phaser.GameObjects.Container,
    });
    objs.sort((a, b) => a.courseX - b.courseX);
    this.course = objs;
    this.spawnIdx = 0;
  }

  /* ------------------------------ gameplay ----------------------------- */

  private tryJump(): void {
    if (this.mode !== "run" && this.mode !== "opening") return;
    if (this.grounded) {
      this.vy = this.profile.jumpVelocity;
      this.grounded = false;
      this.jumpsUsed = 1;
      playJump();
      this.setKikiTexture("kiki-jump");
      this.tweens.add({
        targets: this.kikiGroup,
        scaleY: 1.1,
        scaleX: 0.94,
        duration: 110,
        yoyo: true,
        ease: "Quad.easeOut",
      });
    } else if (this.jumpsUsed <= this.profile.bonusJumps) {
      this.vy = this.profile.jumpVelocity * 0.92;
      this.jumpsUsed += 1;
      playJump();
    }
  }

  private land(): void {
    this.grounded = true;
    this.vy = 0;
    this.jumpsUsed = 0;
    this.kikiGroup.y = this.feetY;
    this.kikiGroup.setRotation(0);
    this.setKikiTexture("kiki-run-a");
    this.dust.explode(7, this.kikiX - 6, this.feetY + 8);
    this.tweens.add({
      targets: this.kikiGroup,
      scaleY: 0.84,
      scaleX: 1.1,
      duration: 90,
      yoyo: true,
      ease: "Quad.easeOut",
    });
  }

  private shakeKiki(): void {
    if (this.mode !== "gate") return;
    this.tweens.add({
      targets: this.kikiGroup,
      x: this.kikiX - 9,
      duration: 55,
      yoyo: true,
      repeat: 3,
      ease: "Sine.easeInOut",
      onComplete: () => this.kikiGroup.setX(this.kikiX),
    });
  }

  private idleCelebrate(): void {
    if (this.mode !== "idle") return;
    this.setKikiTexture("kiki-celebrate");
    this.confetti.explode(22, this.kikiX, this.feetY - 110);
    this.tweens.add({
      targets: this.kikiGroup,
      y: this.feetY - 20,
      duration: 220,
      yoyo: true,
      ease: "Quad.easeOut",
      onComplete: () => {
        this.kikiGroup.setY(this.feetY);
        if (this.mode === "idle") this.setKikiTexture("kiki-idle");
      },
    });
  }

  private breathing: Phaser.Tweens.Tween | null = null;

  private startBreathing(): void {
    if (this.breathing) return;
    this.breathing = this.tweens.add({
      targets: this.kiki,
      scaleY: this.kiki.scaleY * 1.025,
      duration: 950,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  private openGate(): void {
    if (this.mode !== "gate") return;
    const gate = this.course.find(
      (o): o is GateObj => o.kind === "gate" && o.triggered && !o.opened,
    );
    if (!gate) return;
    gate.opened = true;
    this.mode = "opening";
    this.gatesPassed += 1;
    playGateOpen();
    const gx = gate.container.x;
    this.confetti.explode(30, gx, this.feetY - 215);
    this.tweens.add({
      targets: gate.doorL,
      rotation: -1.85,
      y: gate.doorL.y + 46,
      alpha: 0,
      duration: 480,
      ease: "Cubic.easeIn",
    });
    this.tweens.add({
      targets: gate.doorR,
      rotation: 1.85,
      y: gate.doorR.y + 46,
      alpha: 0,
      duration: 480,
      ease: "Cubic.easeIn",
    });
    this.tweens.add({
      targets: gate.sign,
      y: gate.sign.y + 250,
      rotation: 0.7,
      alpha: 0,
      duration: 520,
      ease: "Bounce.easeOut",
    });
    // Bonus stars spill out just past the gate for Kiki to scoop up.
    for (let i = 0; i < GATE_BONUS_STARS; i++) {
      const star = this.makeStarSprite(gx + 250 + i * 74, this.feetY - 50);
      this.course.push({
        kind: "star",
        courseX: this.distance + (gx + 250 + i * 74 - this.kikiX),
        baseY: this.feetY - 50,
        phase: Math.random() * Math.PI * 2,
        sprite: star,
        collected: false,
      });
    }
    this.dashUntil = this.time.now + 650;
    this.setKikiTexture("kiki-run-a");
    // Once she's through, the run (and the next gate) is live again.
    this.time.delayedCall(500, () => {
      if (this.mode === "opening") this.mode = "run";
    });
  }

  private finishRun(): void {
    this.mode = "done";
    this.setKikiTexture("kiki-celebrate");
    this.confetti.explode(34, this.kikiX + 30, this.feetY - 150);
    this.time.delayedCall(280, () =>
      this.confetti.explode(24, this.kikiX - 60, this.feetY - 185),
    );
    this.tweens.add({
      targets: this.kikiGroup,
      y: this.feetY - 26,
      duration: 240,
      yoyo: true,
      repeat: 1,
      ease: "Quad.easeOut",
      onComplete: () => this.kikiGroup.setY(this.feetY),
    });
    gameBridge.emit("run-finished", {
      stars: this.runStars,
      gates: this.gatesPassed,
    });
  }

  /* ------------------------------ spawning ----------------------------- */

  private makeStarSprite(x: number, y: number): Phaser.GameObjects.Image {
    return this.add
      .image(x, y, "star")
      .setDepth(3)
      .setScale(0.5);
  }

  private spawnObject(obj: CourseObj): void {
    // Bonus stars from a burst gate arrive pre-spawned — never double-make.
    if (obj.kind === "star" ? !!obj.sprite : !!obj.container) return;
    const x = this.kikiX + (obj.courseX - this.distance);
    if (obj.kind === "star") {
      obj.sprite = this.makeStarSprite(x, obj.baseY);
    } else if (obj.kind === "gate") {
      const postL = this.add.image(-196, 0, "gate-post").setOrigin(0.5, 1);
      const postR = this.add.image(196, 0, "gate-post").setOrigin(0.5, 1);
      const bar = this.add.image(0, -368, "gate-bar").setOrigin(0.5, 0.5);
      const doorL = this.add.image(-168, -150, "gate-door").setOrigin(0, 0.5);
      const doorR = this.add
        .image(168, -150, "gate-door")
        .setOrigin(1, 0.5)
        .setFlipX(true);
      const signBg = this.add.image(0, 0, "gate-sign");
      const signText = this.add
        .text(0, -4, "?", {
          fontFamily: "Arial, sans-serif",
          fontSize: "54px",
          fontStyle: "bold",
          color: "#fff7e0",
        })
        .setOrigin(0.5, 0.5);
      const sign = this.add.container(0, -318, [signBg, signText]);
      const container = this.add
        .container(x, this.feetY, [doorL, doorR, postL, postR, bar, sign])
        .setDepth(3)
        // ~2.2x Kiki's height at any screen size: a big door she bursts
        // through, while the world still feels spacious around her.
        .setScale(0.55 * this.kikiF);
      obj.container = container;
      obj.doorL = doorL;
      obj.doorR = doorR;
      obj.sign = sign;
    } else {
      const pole = this.add.image(0, 0, "flag-pole").setOrigin(0.5, 1);
      const flag = this.add.image(8, -288, "flag").setOrigin(0, 0.5);
      obj.container = this.add
        .container(x, this.feetY, [pole, flag])
        .setDepth(3)
        .setScale(0.75 * this.kikiF);
    }
  }

  private spawnTuft(x: number): void {
    const kinds =
      this.zone === "beach"
        ? ["tuft", "shell", "rock"]
        : this.zone === "bush"
          ? ["tuft", "tuft", "rock"]
          : ["rock", "tuft", "rock"];
    const kind = kinds[Phaser.Math.Between(0, kinds.length - 1)];
    const t = this.add
      .image(x, this.feetY + Phaser.Math.Between(16, 44), kind)
      .setDepth(6)
      .setScale(Phaser.Math.FloatBetween(0.55, 1.05))
      .setAlpha(0.95);
    this.tufts.push(t);
  }

  /* ------------------------------- update ------------------------------ */

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs, 50) / 1000;

    // Target speed by state.
    let target = 0;
    if (this.mode === "run" || this.mode === "opening") {
      const warm = Math.min(
        1,
        this.distance / Math.max(1, this.totalGates * 1900),
      );
      target =
        this.profile.baseSpeed +
        (this.profile.maxSpeed - this.profile.baseSpeed) * warm * 0.7;
      if (this.time.now < this.dashUntil) target *= 1.55;
    }
    const lerpRate = this.mode === "gate" || this.mode === "done" ? 7 : 2.2;
    this.speed += (target - this.speed) * Math.min(1, lerpRate * dt);
    if (Math.abs(this.speed) < 0.5 && target === 0) this.speed = 0;
    const eff = this.speed;

    if (this.mode === "idle") {
      this.bgTile.tilePositionX += (7 * dt) / 0.625;
      if (!this.breathing) this.startBreathing();
    } else if (eff > 0) {
      this.distance += eff * dt;
      this.bgTile.tilePositionX += (eff * 0.22 * dt) / 0.625;
      this.groundTile.tilePositionX += eff * dt;
    }

    // Clouds always drift.
    for (const c of this.clouds) {
      c.x -= (7 + eff * 0.05) * dt;
      if (c.x < -240) {
        c.x = this.viewW + 240;
        c.y = Phaser.Math.Between(36, 190);
      }
    }

    // Spawn course objects as they approach.
    if (this.mode === "run" || this.mode === "opening" || this.mode === "gate") {
      while (
        this.spawnIdx < this.course.length &&
        this.course[this.spawnIdx].courseX - this.distance < this.viewW + 260 - this.kikiX
      ) {
        this.spawnObject(this.course[this.spawnIdx]);
        this.spawnIdx += 1;
      }
      if (this.distance > this.nextTuftAt) {
        this.spawnTuft(this.viewW + 80);
        this.nextTuftAt = this.distance + Phaser.Math.Between(340, 620);
      }
    }

    // Move + process course objects.
    const kikiCentreY = this.kikiGroup.y - this.kikiH / 2;
    const starRx = 30 + 28 * this.kikiF;
    const starRy = 36 + 36 * this.kikiF;
    for (const obj of this.course) {
      if (obj.kind === "star") {
        if (!obj.sprite || obj.collected) continue;
        obj.sprite.x -= eff * dt;
        obj.sprite.y =
          obj.baseY + Math.sin(this.time.now / 300 + obj.phase) * 6;
        obj.sprite.rotation += dt * 1.6;
        if (
          Math.abs(obj.sprite.x - this.kikiX) < starRx &&
          Math.abs(obj.sprite.y - kikiCentreY) < starRy
        ) {
          obj.collected = true;
          this.runStars += 1;
          this.sparkle.explode(9, obj.sprite.x, obj.sprite.y);
          if (this.time.now - this.lastStarSound > 70) {
            playStar();
            this.lastStarSound = this.time.now;
          }
          obj.sprite.destroy();
          gameBridge.emit("star", this.runStars);
        } else if (obj.sprite.x < -80) {
          obj.collected = true; // missed — just retire it, no penalty
          obj.sprite.destroy();
        }
      } else if (obj.kind === "gate") {
        if (!obj.container) continue;
        obj.container.x -= eff * dt;
        if (
          this.mode === "run" &&
          !obj.triggered &&
          obj.container.x <= this.kikiX + 300
        ) {
          obj.triggered = true;
          this.mode = "gate";
          this.setKikiTexture("kiki-idle");
          gameBridge.emit("gate-reached", obj.index);
        }
        if (obj.container.x < -340) obj.container.destroy();
      } else {
        if (!obj.container) continue;
        obj.container.x -= eff * dt;
        if (
          (this.mode === "run" || this.mode === "opening") &&
          obj.container.x <= this.kikiX + 56
        ) {
          obj.container.x = this.kikiX + 56;
          this.finishRun();
        }
      }
    }

    // Move tufts.
    for (let i = this.tufts.length - 1; i >= 0; i--) {
      const t = this.tufts[i];
      t.x -= eff * dt;
      if (t.x < -90) {
        t.destroy();
        this.tufts.splice(i, 1);
      }
    }

    // Kiki vertical physics.
    if (!this.grounded) {
      this.vy += this.profile.gravity * dt;
      let y = this.kikiGroup.y + this.vy * dt;
      if (y >= this.feetY) {
        y = this.feetY;
        this.kikiGroup.y = y;
        if (this.mode === "run" || this.mode === "opening") this.land();
        else {
          this.grounded = true;
          this.vy = 0;
          this.kikiGroup.setRotation(0);
          if (this.mode === "gate") this.setKikiTexture("kiki-idle");
        }
      } else {
        this.kikiGroup.y = y;
      }
      this.kikiGroup.setRotation(
        Phaser.Math.Clamp(this.vy / 5200, -0.13, 0.17),
      );
      this.flame.setVisible(
        this.equipped.includes("rocket") && this.vy < 240,
      );
      if (this.flame.visible) {
        this.flame.setScale((0.28 + Math.random() * 0.11) * this.kikiF);
      }
    } else {
      this.flame.setVisible(false);
      // Run-cycle leg swap while grounded and moving.
      if ((this.mode === "run" || this.mode === "opening") && eff > 30) {
        this.runFrameTime += deltaMs;
        if (this.runFrameTime > 128) {
          this.runFrameTime = 0;
          this.runFrameA = !this.runFrameA;
          this.setKikiTexture(this.runFrameA ? "kiki-run-a" : "kiki-run-b");
        }
        this.kikiGroup.y =
          this.feetY - Math.abs(Math.sin(this.time.now / 64)) * 3.2;
      }
    }

    // Shadow tracks jump height.
    const airH = this.feetY - this.kikiGroup.y;
    const shScale = Phaser.Math.Clamp(1 - airH / 620, 0.55, 1);
    this.shadow.setDisplaySize(
      76 * this.kikiF * shScale,
      15 * this.kikiF * shScale,
    );
    this.shadow.setAlpha(0.32 * shScale);
  }

  /* ------------------------- procedural textures ------------------------ */

  private makeHelperTextures(): void {
    const g = this.make.graphics({ x: 0, y: 0 }, false);

    // Sparkle dot (soft round particle)
    g.clear();
    g.fillStyle(0xffffff, 1);
    g.fillCircle(8, 8, 7);
    g.generateTexture("spark", 16, 16);

    // Dust puff
    g.clear();
    g.fillStyle(0xffffff, 0.55);
    g.fillCircle(16, 16, 15);
    g.fillStyle(0xffffff, 0.35);
    g.fillCircle(10, 12, 9);
    g.fillCircle(23, 13, 8);
    g.generateTexture("puff", 32, 32);

    // Ground shadow ellipse
    g.clear();
    g.fillStyle(0x1d2b16, 1);
    g.fillEllipse(70, 14, 136, 26);
    g.generateTexture("shadow", 140, 28);

    // Cloud: layered low-alpha ellipses — a soft wisp that melts into the
    // painted sky instead of a solid white oval.
    g.clear();
    g.fillStyle(0xffffff, 0.3);
    g.fillEllipse(150, 62, 296, 82);
    g.fillEllipse(88, 70, 180, 58);
    g.fillEllipse(216, 70, 196, 64);
    g.fillStyle(0xffffff, 0.34);
    g.fillEllipse(150, 52, 205, 54);
    g.fillEllipse(110, 60, 150, 44);
    g.generateTexture("cloud", 300, 110);

    // Star (the collectible)
    g.clear();
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI / 5) * i - Math.PI / 2;
      const rad = i % 2 === 0 ? 33 : 14.5;
      pts.push({ x: 36 + Math.cos(ang) * rad, y: 36 + Math.sin(ang) * rad });
    }
    g.lineStyle(4, 0xd9930d, 1);
    g.fillStyle(0xffc93c, 1);
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.closePath();
    g.fillPath();
    g.strokePath();
    g.fillStyle(0xfff3b0, 1);
    g.fillCircle(28, 26, 6);
    g.generateTexture("star", 72, 72);

    // Ground strips per zone (256 x GROUND_H tiles)
    const grounds: Record<SceneId, { base: number; top: number; speck: number; dark: number }> = {
      beach: { base: 0xe9cd8a, top: 0xf7e3ac, speck: 0xd9b96a, dark: 0xc9a856 },
      bush: { base: 0x8a6844, top: 0xa37c50, speck: 0x75552f, dark: 0x5f4527 },
      mountains: { base: 0x8d8578, top: 0xa79c8a, speck: 0x776f60, dark: 0x655d4f },
    };
    for (const [zone, c] of Object.entries(grounds)) {
      g.clear();
      g.fillStyle(c.base, 1);
      g.fillRect(0, 0, 256, GROUND_H);
      g.fillStyle(c.top, 1);
      g.fillRect(0, 0, 256, 12);
      g.fillStyle(c.dark, 1);
      g.fillRect(0, GROUND_H - 10, 256, 10);
      g.fillStyle(c.speck, 0.8);
      for (let i = 0; i < 46; i++) {
        g.fillEllipse(
          Phaser.Math.Between(4, 252),
          Phaser.Math.Between(16, GROUND_H - 14),
          Phaser.Math.Between(4, 13),
          Phaser.Math.Between(2, 5),
        );
      }
      g.generateTexture(`ground-${zone}`, 256, GROUND_H);
    }

    // Gate post: chunky carved log
    g.clear();
    g.fillStyle(0x7a4a21, 1);
    g.fillRoundedRect(4, 6, 46, 388, 10);
    g.fillStyle(0x8f5a2a, 1);
    g.fillRoundedRect(10, 6, 16, 388, 8);
    g.fillStyle(0x5f3a17, 1);
    for (const y of [70, 160, 250, 330]) g.fillRect(4, y, 46, 7);
    g.fillStyle(0x9c6a35, 1);
    g.fillCircle(27, 16, 17);
    g.fillStyle(0x7a4a21, 1);
    g.fillCircle(27, 16, 10);
    g.generateTexture("gate-post", 54, 400);

    // Gate crossbar
    g.clear();
    g.fillStyle(0x7a4a21, 1);
    g.fillRoundedRect(2, 4, 436, 38, 9);
    g.fillStyle(0x8f5a2a, 1);
    g.fillRect(2, 8, 436, 10);
    g.fillStyle(0x5f3a17, 1);
    for (const x of [70, 160, 250, 340]) g.fillRect(x, 4, 7, 38);
    g.generateTexture("gate-bar", 440, 46);

    // Gate door: planks with a diagonal brace (hinge on the left edge)
    g.clear();
    g.fillStyle(0xa06a30, 1);
    g.fillRoundedRect(2, 4, 164, 264, 8);
    g.fillStyle(0x8a5622, 1);
    for (const x of [42, 82, 122]) g.fillRect(x, 4, 5, 264);
    g.fillStyle(0x7a4a21, 1);
    g.fillRect(2, 26, 164, 20);
    g.fillRect(2, 222, 164, 20);
    g.lineStyle(17, 0x7a4a21, 1);
    g.beginPath();
    g.moveTo(8, 240);
    g.lineTo(160, 34);
    g.strokePath();
    g.fillStyle(0x5f3a17, 1);
    for (const [x, y] of [[18, 36], [150, 36], [18, 232], [150, 232]] as const) {
      g.fillCircle(x, y, 5);
    }
    g.generateTexture("gate-door", 168, 272);

    // Gate sign: round wooden plaque
    g.clear();
    g.fillStyle(0x8f5a2a, 1);
    g.fillCircle(46, 46, 44);
    g.fillStyle(0xa8743c, 1);
    g.fillCircle(46, 46, 36);
    g.lineStyle(3, 0x5f3a17, 1);
    g.strokeCircle(46, 46, 36);
    g.generateTexture("gate-sign", 92, 92);

    // Finish flag: pole + chequered flag
    g.clear();
    g.fillStyle(0x6b4423, 1);
    g.fillRoundedRect(5, 2, 9, 296, 4);
    g.fillStyle(0xffc93c, 1);
    g.fillCircle(9, 8, 8);
    g.generateTexture("flag-pole", 20, 300);
    g.clear();
    const cell = 15;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 7; c++) {
        g.fillStyle((r + c) % 2 === 0 ? 0x22242a : 0xf5f2e8, 1);
        g.fillRect(c * cell, r * cell, cell, cell);
      }
    }
    g.lineStyle(3, 0x22242a, 1);
    g.strokeRect(0, 0, 7 * cell, 4 * cell);
    g.generateTexture("flag", 7 * cell, 4 * cell);

    // Foreground tuft / rock / shell
    g.clear();
    g.lineStyle(5, 0x4e7d32, 1);
    for (const [x, h] of [[10, 26], [22, 38], [34, 30], [45, 40], [56, 24]] as const) {
      g.beginPath();
      g.moveTo(x, 44);
      g.lineTo(x + (x < 30 ? -5 : 5), 44 - h);
      g.strokePath();
    }
    g.generateTexture("tuft", 66, 46);
    g.clear();
    g.fillStyle(0x8d9299, 1);
    g.fillEllipse(30, 26, 56, 34);
    g.fillStyle(0xa7adb5, 1);
    g.fillEllipse(24, 20, 30, 18);
    g.generateTexture("rock", 60, 44);
    g.clear();
    g.fillStyle(0xf6d9c0, 1);
    g.fillEllipse(24, 20, 42, 30);
    g.lineStyle(3, 0xd9a06a, 1);
    g.beginPath();
    g.moveTo(24, 6);
    g.lineTo(24, 34);
    g.moveTo(12, 10);
    g.lineTo(16, 32);
    g.moveTo(36, 10);
    g.lineTo(32, 32);
    g.strokePath();
    g.generateTexture("shell", 48, 40);

    g.destroy();
  }

  private makeItemTextures(): void {
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    const S = 240;

    // Traffic cone hat — tight 200x190 canvas, base plate on the bottom
    // edge so origin (0.5, 1) seats it right on the crown.
    g.clear();
    g.fillStyle(0x8a8f96, 1);
    g.fillRoundedRect(44, 172, 112, 16, 6);
    g.fillStyle(0x6d7278, 1);
    g.fillRect(44, 184, 112, 4);
    g.fillStyle(0xff7b1c, 1);
    g.beginPath();
    g.moveTo(58, 176);
    g.lineTo(100, 30);
    g.lineTo(142, 176);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xffffff, 1);
    g.beginPath();
    g.moveTo(76, 118);
    g.lineTo(124, 118);
    g.lineTo(132, 142);
    g.lineTo(68, 142);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xffa04d, 1);
    g.fillCircle(100, 24, 11);
    g.lineStyle(3, 0xd95f06, 0.65);
    g.beginPath();
    g.moveTo(100, 30);
    g.lineTo(140, 176);
    g.strokePath();
    g.generateTexture("item-cone-hat", 200, 190);

    // Party hat — tight 180x180 canvas, band on the bottom edge.
    g.clear();
    g.fillStyle(0xff5d8f, 1);
    g.beginPath();
    g.moveTo(46, 164);
    g.lineTo(90, 26);
    g.lineTo(134, 164);
    g.closePath();
    g.fillPath();
    g.lineStyle(10, 0xffc93c, 1);
    g.beginPath();
    g.moveTo(64, 122);
    g.lineTo(118, 88);
    g.strokePath();
    g.beginPath();
    g.moveTo(76, 84);
    g.lineTo(106, 62);
    g.strokePath();
    g.fillStyle(0x3ec1d3, 1);
    g.fillRect(42, 158, 96, 14);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(90, 20, 14);
    g.fillStyle(0xffe9a8, 1);
    g.fillCircle(85, 15, 5);
    g.generateTexture("item-party-hat", 180, 180);

    // Banana hat — a crescent resting over the crown. The arc's lowest
    // point touches the canvas bottom edge so origin (0.5, 1) seats the
    // dip right onto the head; tips curl down at the sides.
    g.clear();
    g.lineStyle(34, 0xffd23c, 1);
    g.beginPath();
    g.arc(115, 45, 108, Math.PI * 0.16, Math.PI * 0.84, false);
    g.strokePath();
    g.lineStyle(6, 0xd9a41c, 1);
    g.beginPath();
    g.arc(115, 45, 88, Math.PI * 0.18, Math.PI * 0.82, false);
    g.strokePath();
    g.fillStyle(0x7a4a21, 1);
    g.fillRoundedRect(203, 68, 14, 30, 6);
    g.generateTexture("item-banana-hat", 230, 170);

    // Flower crown
    g.clear();
    const cols = [0xff8fb5, 0xffffff, 0xffc93c, 0xff8fb5, 0xffffff, 0xffc93c, 0xff8fb5];
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const x = 34 + t * 172;
      const y = 118 - Math.sin(t * Math.PI) * 34;
      g.fillStyle(cols[i], 1);
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        g.fillCircle(x + Math.cos(a) * 11, y + Math.sin(a) * 11, 9);
      }
      g.fillStyle(0xff9f1c, 1);
      g.fillCircle(x, y, 6.5);
    }
    g.generateTexture("item-flower-crown", S, S);

    // Pineapple sunglasses
    g.clear();
    g.fillStyle(0xffb81c, 1);
    g.fillRoundedRect(28, 92, 184, 62, 26);
    g.fillStyle(0x2b2f36, 1);
    g.fillRoundedRect(42, 102, 66, 44, 18);
    g.fillRoundedRect(132, 102, 66, 44, 18);
    g.fillStyle(0xffffff, 0.75);
    g.fillEllipse(64, 116, 22, 10);
    g.fillEllipse(154, 116, 22, 10);
    g.fillStyle(0x3e9b4f, 1);
    g.fillTriangle(120, 66, 106, 92, 134, 92);
    g.generateTexture("item-pineapple-shades", S, S);

    // Curly moustache
    g.clear();
    g.fillStyle(0x33302e, 1);
    g.fillEllipse(76, 118, 92, 40);
    g.fillEllipse(164, 118, 92, 40);
    g.fillCircle(34, 128, 17);
    g.fillCircle(206, 128, 17);
    g.fillStyle(0xffffff, 0.16);
    g.fillEllipse(76, 106, 52, 12);
    g.fillEllipse(164, 106, 52, 12);
    g.generateTexture("item-moustache", S, S);

    // Pink tutu
    g.clear();
    g.fillStyle(0xff8fb5, 0.92);
    g.fillEllipse(120, 92, 216, 84);
    g.fillStyle(0xffa9c6, 0.95);
    g.fillEllipse(120, 80, 196, 70);
    g.fillStyle(0xff5d8f, 1);
    g.fillRoundedRect(28, 44, 184, 22, 10);
    g.fillStyle(0xffffff, 0.5);
    for (const x of [58, 96, 134, 172]) g.fillCircle(x, 108, 5);
    g.generateTexture("item-tutu", S, S);

    // Red gumboots (pair) — short shafts with a forward foot and sole;
    // content bottom is the sole at y=172.
    g.clear();
    for (const x of [58, 140]) {
      g.fillStyle(0xd7263d, 1);
      g.fillRoundedRect(x, 100, 40, 58, 9);
      g.fillRoundedRect(x, 146, 60, 24, 10);
      g.fillStyle(0xf4607c, 1);
      g.fillRect(x + 6, 106, 10, 46);
      g.fillStyle(0x8f1220, 1);
      g.fillRect(x, 164, 60, 8);
    }
    g.generateTexture("item-gumboots", S, S);

    // Superhero cape — hangs from the neck point (top-right) and flows
    // down-left with a scalloped hem. Tight 220x240 canvas.
    g.clear();
    g.fillStyle(0xb01e30, 1);
    g.beginPath();
    g.moveTo(208, 16);
    g.lineTo(118, 28);
    g.lineTo(46, 82);
    g.lineTo(24, 168);
    g.lineTo(66, 198);
    g.lineTo(94, 166);
    g.lineTo(126, 202);
    g.lineTo(158, 128);
    g.lineTo(198, 80);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xe8435f, 1);
    g.beginPath();
    g.moveTo(200, 28);
    g.lineTo(122, 40);
    g.lineTo(58, 88);
    g.lineTo(40, 160);
    g.lineTo(70, 180);
    g.lineTo(96, 148);
    g.lineTo(124, 182);
    g.lineTo(152, 122);
    g.lineTo(190, 78);
    g.closePath();
    g.fillPath();
    g.lineStyle(4, 0xb01e30, 0.5);
    g.beginPath();
    g.moveTo(150, 44);
    g.lineTo(104, 150);
    g.strokePath();
    g.generateTexture("item-cape", 220, 240);

    // Rocket backpack
    g.clear();
    g.fillStyle(0xb9c0c9, 1);
    g.fillRoundedRect(84, 52, 72, 122, 30);
    g.fillStyle(0xd7263d, 1);
    g.beginPath();
    g.moveTo(84, 78);
    g.lineTo(120, 22);
    g.lineTo(156, 78);
    g.closePath();
    g.fillPath();
    g.fillTriangle(84, 128, 56, 178, 88, 168);
    g.fillTriangle(156, 128, 184, 178, 152, 168);
    g.fillStyle(0x3ec1d3, 1);
    g.fillCircle(120, 96, 17);
    g.fillStyle(0xd9f4fa, 1);
    g.fillCircle(114, 90, 6);
    g.fillStyle(0x8a8f96, 1);
    g.fillRect(102, 172, 36, 12);
    g.generateTexture("item-rocket", S, S);

    // Rocket flame
    g.clear();
    g.fillStyle(0xff9f1c, 1);
    g.beginPath();
    g.moveTo(96, 6);
    g.lineTo(120, 74);
    g.lineTo(144, 6);
    g.closePath();
    g.fillPath();
    g.fillStyle(0xffd23c, 1);
    g.beginPath();
    g.moveTo(106, 8);
    g.lineTo(120, 50);
    g.lineTo(134, 8);
    g.closePath();
    g.fillPath();
    g.generateTexture("item-flame", S, S);

    g.destroy();
  }
}
