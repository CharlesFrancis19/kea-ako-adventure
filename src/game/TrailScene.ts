import Phaser from "phaser";
import { gameBridge } from "@/lib/bridge";
import { sceneForStep, sceneProgress, type SceneId } from "@/lib/game";
import { buildKiki, type KikiRig } from "./kiki";

export const WORLD_W = 960;
export const WORLD_H = 540;
const GROUND_Y = 468;
const START_X = 120;
const END_X = 800;

/**
 * The animated trail world: parallax sky, drifting clouds, and three
 * scenery sets (beach → bush → mountains) that crossfade as Kiki hops
 * along the trail. All artwork is drawn with Phaser Graphics — no image
 * assets. Kiki's animations (idle bounce, squash-and-stretch hop,
 * celebration backflip + confetti, kind head-shake) live here, driven by
 * events on the React↔Phaser bridge.
 */
export class TrailScene extends Phaser.Scene {
  private kiki!: KikiRig;
  private clouds: Phaser.GameObjects.Image[] = [];
  private waves: { g: Phaser.GameObjects.Graphics; baseY: number; phase: number }[] = [];
  private canopies: Phaser.GameObjects.Graphics[] = [];
  private sceneGroups = new Map<SceneId, Phaser.GameObjects.Container>();
  private currentScene: SceneId = "beach";
  private currentStep = 0;
  private hopping = false;
  private confetti!: Phaser.GameObjects.Particles.ParticleEmitter;
  private unsubs: (() => void)[] = [];

  constructor() {
    super("trail");
  }

  create(): void {
    this.makeTextures();
    this.buildSky();
    this.buildScenes();
    this.buildConfetti();

    this.kiki = buildKiki(this);
    this.kiki.container.setPosition(START_X, GROUND_Y);
    this.kiki.setItems(gameBridge.lastEquipped, false);
    this.startIdle();

    // Sync with whatever React last reported (scene may restart late).
    this.currentStep = gameBridge.lastStep;
    this.applyStep(this.currentStep, false);

    this.unsubs = [
      gameBridge.on("step", (p) => {
        if (typeof p === "number") this.applyStep(p, true);
      }),
      gameBridge.on("correct", () => this.onCorrect()),
      gameBridge.on("wrong", () => this.onWrong()),
      gameBridge.on("celebrate", () => this.onCelebrate()),
      gameBridge.on("equip", (p) => {
        if (Array.isArray(p)) {
          this.kiki.setItems(
            p.filter((x): x is string => typeof x === "string"),
            true,
          );
        }
      }),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.unsubs.forEach((u) => u());
      this.unsubs = [];
    });

    gameBridge.emit("scene-ready");
  }

  /* ------------------------------ textures ----------------------------- */

  private makeTextures(): void {
    if (!this.textures.exists("cloud")) {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0xffffff, 1);
      g.fillEllipse(45, 38, 88, 34);
      g.fillEllipse(75, 26, 62, 34);
      g.fillEllipse(105, 38, 72, 30);
      g.generateTexture("cloud", 150, 60);
      g.destroy();
    }
    if (!this.textures.exists("p-star")) {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0xffffff, 1);
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 11 : 4.6;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        pts.push({ x: 12 + Math.cos(a) * r, y: 12 + Math.sin(a) * r });
      }
      g.fillPoints(pts, true);
      g.generateTexture("p-star", 24, 24);
      g.destroy();
    }
    if (!this.textures.exists("p-dot")) {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(6, 6, 5);
      g.generateTexture("p-dot", 12, 12);
      g.destroy();
    }
    if (!this.textures.exists("sky")) {
      const ct = this.textures.createCanvas("sky", WORLD_W, WORLD_H);
      if (ct) {
        const ctx = ct.getContext();
        const grad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
        grad.addColorStop(0, "#6ec3f5");
        grad.addColorStop(0.55, "#cdeffb");
        grad.addColorStop(1, "#fdf3d8");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, WORLD_W, WORLD_H);
        ct.refresh();
      }
    }
  }

  /* -------------------------------- sky -------------------------------- */

  private buildSky(): void {
    this.add.image(0, 0, "sky").setOrigin(0, 0);

    // Sun with slowly rotating rays.
    const sun = this.add.container(838, 84);
    const rays = this.add.graphics();
    rays.lineStyle(5, 0xffd93b, 0.75);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      rays.lineBetween(
        Math.cos(a) * 40,
        Math.sin(a) * 40,
        Math.cos(a) * 52,
        Math.sin(a) * 52,
      );
    }
    const disc = this.add.graphics();
    disc.fillStyle(0xffd93b, 1);
    disc.fillCircle(0, 0, 32);
    disc.fillStyle(0xffe066, 1);
    disc.fillCircle(0, 0, 26);
    sun.add([rays, disc]);
    this.tweens.add({
      targets: rays,
      rotation: Math.PI * 2,
      duration: 60000,
      repeat: -1,
    });
    this.tweens.add({
      targets: disc,
      scale: 1.06,
      duration: 2200,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });

    // Drifting clouds (parallax layer — they move in update()).
    const cloudSpecs = [
      { x: 120, y: 64, s: 1.1, v: 11 },
      { x: 420, y: 118, s: 0.75, v: 7 },
      { x: 660, y: 48, s: 0.9, v: 9 },
      { x: 880, y: 140, s: 0.6, v: 5 },
    ];
    this.clouds = cloudSpecs.map((c) => {
      const img = this.add
        .image(c.x, c.y, "cloud")
        .setScale(c.s)
        .setAlpha(0.95)
        .setData("speed", c.v);
      return img;
    });
  }

  /* ------------------------------- scenes ------------------------------ */

  private trailStones(g: Phaser.GameObjects.Graphics, colour: number): void {
    g.fillStyle(colour, 0.55);
    for (let i = 0; i < 7; i++) {
      const x = START_X + ((END_X - START_X) / 6) * i;
      g.fillEllipse(x, GROUND_Y + 34, 44, 12);
    }
  }

  private buildBeach(): Phaser.GameObjects.Container {
    const c = this.add.container(0, 0);
    const g = this.add.graphics();
    // Sea
    g.fillStyle(0x35a7d9, 1);
    g.fillRect(0, 268, WORLD_W, 172);
    g.fillStyle(0x53bcec, 1);
    g.fillRect(0, 268, WORLD_W, 26);
    // Sand
    g.fillStyle(0xf6dfa0, 1);
    g.fillRect(0, 430, WORLD_W, WORLD_H - 430);
    g.fillStyle(0xefc978, 1);
    g.fillEllipse(200, 500, 300, 26);
    g.fillEllipse(760, 516, 340, 22);
    // Beach ball
    g.fillStyle(0xe63946, 1);
    g.fillCircle(872, 408, 17);
    g.fillStyle(0xffffff, 1);
    g.fillTriangle(872, 391, 860, 416, 884, 416);
    g.fillStyle(0xffd93b, 1);
    g.fillCircle(872, 408, 5);
    // Shells
    g.fillStyle(0xffb3c9, 1);
    g.fillCircle(90, 452, 6);
    g.fillCircle(700, 500, 5);
    g.fillStyle(0xff8fab, 1);
    g.fillCircle(300, 522, 5);
    c.add(g);

    // Animated wave foam (separate graphics so they can bob).
    for (let row = 0; row < 3; row++) {
      const wg = this.add.graphics();
      const baseY = 306 + row * 44;
      wg.lineStyle(4, 0xffffff, 0.75);
      for (let x = 20; x < WORLD_W; x += 92) {
        wg.beginPath();
        wg.arc(x, baseY, 20, Math.PI * 1.12, Math.PI * 1.88, false);
        wg.strokePath();
      }
      this.waves.push({ g: wg, baseY, phase: row * 1.7 });
      c.add(wg);
    }

    // Palm trees
    for (const px of [64, 906]) {
      const palm = this.add.graphics();
      palm.lineStyle(11, 0x9c6644, 1);
      palm.lineBetween(px, 436, px + (px < 480 ? 16 : -16), 330);
      palm.lineStyle(7, 0x43a047, 1);
      const topX = px + (px < 480 ? 16 : -16);
      for (const [dx, dy] of [
        [-44, -16],
        [-24, -30],
        [0, -36],
        [26, -28],
        [44, -12],
      ]) {
        palm.lineBetween(topX, 330, topX + dx, 330 + dy);
      }
      palm.fillStyle(0x795548, 1);
      palm.fillCircle(topX - 6, 336, 6);
      palm.fillCircle(topX + 7, 338, 5);
      c.add(palm);
    }

    const stones = this.add.graphics();
    this.trailStones(stones, 0xd9b96a);
    c.add(stones);
    return c;
  }

  private buildBush(): Phaser.GameObjects.Container {
    const c = this.add.container(0, 0);
    const g = this.add.graphics();
    // Far tree line
    g.fillStyle(0x2f6b2f, 0.5);
    for (let x = 30; x < WORLD_W; x += 110) {
      g.fillCircle(x, 300, 58);
      g.fillCircle(x + 40, 316, 44);
    }
    // Ground
    g.fillStyle(0x77b255, 1);
    g.fillRect(0, 430, WORLD_W, WORLD_H - 430);
    g.fillStyle(0x5da244, 1);
    g.fillEllipse(260, 506, 340, 26);
    g.fillEllipse(720, 492, 300, 22);
    // Grass tufts + ferns
    g.lineStyle(3, 0x3e7d32, 1);
    for (let x = 26; x < WORLD_W; x += 58) {
      g.lineBetween(x, 452, x - 5, 436);
      g.lineBetween(x + 6, 452, x + 6, 434);
      g.lineBetween(x + 12, 452, x + 17, 437);
    }
    c.add(g);

    // Mid trees with swaying canopies.
    for (const tx of [120, 470, 838]) {
      const trunk = this.add.graphics();
      trunk.fillStyle(0x795548, 1);
      trunk.fillRect(tx - 8, 330, 16, 106);
      c.add(trunk);
      const canopy = this.add.graphics({ x: tx, y: 300 });
      canopy.fillStyle(0x2e7d32, 1);
      canopy.fillCircle(0, 0, 52);
      canopy.fillCircle(-38, 18, 38);
      canopy.fillCircle(38, 18, 38);
      canopy.fillStyle(0x43a047, 1);
      canopy.fillCircle(-14, -16, 34);
      canopy.fillCircle(20, 4, 28);
      canopy.fillStyle(0xe63946, 1); // berries/apples
      canopy.fillCircle(-20, 8, 4);
      canopy.fillCircle(16, -12, 4);
      canopy.fillCircle(30, 22, 4);
      this.canopies.push(canopy);
      c.add(canopy);
    }

    const stones = this.add.graphics();
    this.trailStones(stones, 0x5da244);
    c.add(stones);
    return c;
  }

  private buildMountains(): Phaser.GameObjects.Container {
    const c = this.add.container(0, 0);
    const g = this.add.graphics();
    // Peaks
    const peaks: [number, number, number][] = [
      [60, 430, 300],
      [330, 430, 380],
      [640, 430, 320],
    ];
    for (const [x, base, w] of peaks) {
      const h = w * 0.86;
      g.fillStyle(0x8d99ae, 1);
      g.fillTriangle(x, base, x + w, base, x + w / 2, base - h);
      g.fillStyle(0xffffff, 1);
      g.fillTriangle(
        x + w / 2 - w * 0.13,
        base - h + h * 0.26,
        x + w / 2 + w * 0.13,
        base - h + h * 0.26,
        x + w / 2,
        base - h,
      );
    }
    // Snowy ground
    g.fillStyle(0xeef4f8, 1);
    g.fillRect(0, 430, WORLD_W, WORLD_H - 430);
    g.fillStyle(0xdde9f2, 1);
    g.fillEllipse(240, 502, 320, 24);
    g.fillEllipse(730, 516, 300, 20);
    // Pine trees
    for (const tx of [70, 890]) {
      g.fillStyle(0x5d4037, 1);
      g.fillRect(tx - 4, 408, 8, 26);
      g.fillStyle(0x2e7d32, 1);
      g.fillTriangle(tx - 24, 412, tx + 24, 412, tx, 372);
      g.fillTriangle(tx - 19, 388, tx + 19, 388, tx, 352);
      g.fillStyle(0xffffff, 0.85);
      g.fillTriangle(tx - 10, 366, tx + 10, 366, tx, 352);
    }
    // Snow dots
    g.fillStyle(0xffffff, 0.9);
    for (const [x, y] of [
      [180, 452],
      [420, 486],
      [560, 452],
      [800, 470],
      [330, 520],
      [660, 522],
    ]) {
      g.fillCircle(x, y, 4);
    }
    c.add(g);

    const stones = this.add.graphics();
    this.trailStones(stones, 0xb9c9d6);
    c.add(stones);
    return c;
  }

  private buildScenes(): void {
    this.sceneGroups.set("beach", this.buildBeach());
    this.sceneGroups.set("bush", this.buildBush());
    this.sceneGroups.set("mountains", this.buildMountains());
    for (const [id, group] of this.sceneGroups) {
      group.setVisible(id === this.currentScene);
    }
  }

  private buildConfetti(): void {
    this.confetti = this.add.particles(0, 0, "p-star", {
      speed: { min: 140, max: 320 },
      angle: { min: 0, max: 360 },
      gravityY: 420,
      lifespan: { min: 500, max: 1000 },
      scale: { start: 1, end: 0.2 },
      rotate: { min: 0, max: 360 },
      tint: [0xff5d8f, 0xffd93b, 0x4fc3f7, 0x7bd88f, 0xb388ff, 0xff8c42],
      emitting: false,
    });
    this.confetti.setDepth(50);
  }

  /* ------------------------------ animation ---------------------------- */

  private startIdle(): void {
    const { bodyAll, headG, wing } = this.kiki;
    // Breathing / bounce
    this.tweens.add({
      targets: bodyAll,
      y: -4,
      duration: 1300,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    // Gentle head tilt
    this.tweens.add({
      targets: headG,
      rotation: 0.045,
      duration: 1900,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    wing.setRotation(0.12);
    // Occasional happy wing flutter
    this.time.addEvent({
      delay: 3600,
      loop: true,
      callback: () => this.flap(2),
    });
  }

  private flap(times: number): void {
    const { wing } = this.kiki;
    this.tweens.add({
      targets: wing,
      rotation: -0.95,
      duration: 130,
      yoyo: true,
      repeat: times * 2 - 1,
      ease: "Sine.easeInOut",
      onComplete: () => wing.setRotation(0.12),
    });
  }

  private squash(scaleY: number, duration: number): void {
    this.tweens.add({
      targets: this.kiki.bodyAll,
      scaleY,
      scaleX: 2 - scaleY > 1.15 ? 1.15 : 2 - scaleY,
      duration,
      yoyo: true,
      ease: "Quad.easeOut",
      onComplete: () => this.kiki.bodyAll.setScale(1, 1),
    });
  }

  private hopTo(targetX: number, big = false): void {
    const c = this.kiki.container;
    if (this.hopping) {
      c.setPosition(targetX, GROUND_Y);
      return;
    }
    this.hopping = true;
    this.squash(0.84, 90);
    const startX = c.x;
    const lift = big ? 92 : 58;
    const proxy = { t: 0 };
    this.flap(3);
    this.tweens.add({
      targets: proxy,
      t: 1,
      duration: big ? 640 : 480,
      delay: 70,
      ease: "Linear",
      onUpdate: () => {
        c.x = Phaser.Math.Linear(startX, targetX, proxy.t);
        c.y = GROUND_Y - Math.sin(proxy.t * Math.PI) * lift;
      },
      onComplete: () => {
        c.y = GROUND_Y;
        this.squash(0.86, 110);
        this.hopping = false;
      },
    });
  }

  private burstConfetti(big = false): void {
    const { x, y } = this.kiki.container;
    this.confetti.explode(big ? 46 : 26, x, y - 110);
  }

  private onCorrect(): void {
    this.flap(2);
    this.time.delayedCall(330, () => this.burstConfetti(false));
  }

  private onCelebrate(): void {
    const c = this.kiki.container;
    this.burstConfetti(true);
    this.flap(4);
    // A joyful backflip!
    this.tweens.add({
      targets: c,
      rotation: Math.PI * 2,
      duration: 620,
      ease: "Quad.easeOut",
      onComplete: () => c.setRotation(0),
    });
    this.hopTo(c.x, true);
    this.time.delayedCall(500, () => this.burstConfetti(true));
  }

  private onWrong(): void {
    // Kind head shake — never scary, just a gentle "have another go".
    const head = this.kiki.headGroup;
    this.tweens.killTweensOf(head);
    head.setRotation(0);
    this.tweens.chain({
      targets: head,
      tweens: [
        { rotation: 0.16, duration: 80 },
        { rotation: -0.13, duration: 110 },
        { rotation: 0.09, duration: 110 },
        { rotation: 0, duration: 90 },
      ],
    });
    this.tweens.add({
      targets: this.kiki.bodyAll,
      y: 3,
      duration: 140,
      yoyo: true,
      ease: "Sine.easeOut",
    });
  }

  /* ------------------------------- stepping ---------------------------- */

  private applyStep(step: number, animate: boolean): void {
    const scene = sceneForStep(step);
    const x = START_X + sceneProgress(step) * (END_X - START_X);
    this.currentStep = step;

    if (scene !== this.currentScene) {
      const oldGroup = this.sceneGroups.get(this.currentScene);
      const newGroup = this.sceneGroups.get(scene);
      this.currentScene = scene;
      if (newGroup) {
        newGroup.setVisible(true);
        if (animate) {
          newGroup.setAlpha(0);
          newGroup.setX(70);
          this.tweens.add({
            targets: newGroup,
            alpha: 1,
            x: 0,
            duration: 550,
            ease: "Sine.easeOut",
          });
        } else {
          newGroup.setAlpha(1);
          newGroup.setX(0);
        }
      }
      if (oldGroup) {
        if (animate) {
          this.tweens.add({
            targets: oldGroup,
            alpha: 0,
            x: -70,
            duration: 450,
            ease: "Sine.easeIn",
            onComplete: () => {
              oldGroup.setVisible(false);
              oldGroup.setX(0);
              oldGroup.setAlpha(1);
            },
          });
        } else {
          oldGroup.setVisible(false);
        }
      }
      // New scene: Kiki starts from the left edge again.
      if (animate) this.hopTo(START_X, false);
      else this.kiki.container.setPosition(START_X, GROUND_Y);
      return;
    }

    if (animate) this.hopTo(x, false);
    else this.kiki.container.setPosition(x, GROUND_Y);
  }

  /* -------------------------------- update ----------------------------- */

  update(_time: number, delta: number): void {
    const dt = delta / 1000;
    for (const cloud of this.clouds) {
      cloud.x += (cloud.getData("speed") as number) * dt;
      if (cloud.x > WORLD_W + 90) cloud.x = -90;
    }
    const t = this.time.now / 1000;
    for (const wave of this.waves) {
      wave.g.y = Math.sin(t * 1.6 + wave.phase) * 3;
    }
    for (let i = 0; i < this.canopies.length; i++) {
      this.canopies[i].setRotation(Math.sin(t * 0.9 + i * 1.3) * 0.02);
    }
  }
}
