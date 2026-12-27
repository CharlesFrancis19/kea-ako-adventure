/**
 * Tiny event bridge between the React UI and the Phaser game world.
 *
 * React owns menus, questions, points and the shop. Phaser owns the
 * side-scrolling run and Kiki's animation. They talk through this
 * singleton:
 *
 *   React -> Phaser : "start-run" | "gate-open" | "wrong" | "equip"
 *                     | "set-zone" | "celebrate"
 *   Phaser -> React : "scene-ready" | "gate-reached" | "star"
 *                     | "run-finished"
 *
 * The bridge remembers the last zone, run config and equipped items so
 * a Phaser scene that (re)starts late can sync itself immediately.
 */

import type { SceneId } from "./game";
import type { AgeBand } from "./questions";

export interface RunStartPayload {
  zone: SceneId;
  band: AgeBand;
  gates: number;
  equipped: string[];
}

export interface RunFinishedPayload {
  /** Stars collected during the run (path stars + gate bonuses). */
  stars: number;
  /** Gates answered correctly during the run. */
  gates: number;
}

export type BridgeEvent =
  | "start-run"
  | "stop-run"
  | "gate-open"
  | "wrong"
  | "equip"
  | "set-zone"
  | "celebrate"
  | "scene-ready"
  | "gate-reached"
  | "star"
  | "run-finished";

type Handler = (payload?: unknown) => void;

class GameBridge {
  private handlers = new Map<BridgeEvent, Set<Handler>>();
  /** Zone the world should show (home/shop backdrop + next run). */
  lastZone: SceneId = "beach";
  /** Equipped shop items last reported by React. */
  lastEquipped: string[] = [];
  /** Run config if a run was requested before the scene was ready. */
  lastRun: RunStartPayload | null = null;

  on(event: BridgeEvent, handler: Handler): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler);
    return () => set.delete(handler);
  }

  emit(event: BridgeEvent, payload?: unknown): void {
    if (event === "equip" && Array.isArray(payload)) {
      this.lastEquipped = payload.filter(
        (p): p is string => typeof p === "string",
      );
    }
    if (event === "set-zone" && typeof payload === "string") {
      this.lastZone = payload as SceneId;
    }
    if (event === "start-run" && payload && typeof payload === "object") {
      this.lastRun = payload as RunStartPayload;
      this.lastZone = this.lastRun.zone;
      this.lastEquipped = [...this.lastRun.equipped];
    }
    this.handlers.get(event)?.forEach((h) => {
      try {
        h(payload);
      } catch {
        // A broken listener must never break the game.
      }
    });
  }
}

export const gameBridge = new GameBridge();
