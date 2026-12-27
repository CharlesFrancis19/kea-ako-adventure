/**
 * Tiny event bridge between the React UI and the Phaser game world.
 *
 * React owns menus, questions, points and the shop. Phaser owns the trail
 * world and Kiki's animation. They talk through this singleton:
 *
 *   React -> Phaser : "correct" | "wrong" | "celebrate" | "step" | "equip"
 *   Phaser -> React : "scene-ready"
 *
 * The bridge also remembers the last step + equipped items so a Phaser
 * scene that (re)starts late can sync itself immediately.
 */

export type BridgeEvent =
  | "correct"
  | "wrong"
  | "celebrate"
  | "step"
  | "equip"
  | "scene-ready";

type Handler = (payload?: unknown) => void;

class GameBridge {
  private handlers = new Map<BridgeEvent, Set<Handler>>();
  /** Session step (correct answers this visit) last reported by React. */
  lastStep = 0;
  /** Equipped shop items last reported by React. */
  lastEquipped: string[] = [];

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
    if (event === "step" && typeof payload === "number") this.lastStep = payload;
    if (event === "equip" && Array.isArray(payload)) {
      this.lastEquipped = payload.filter(
        (p): p is string => typeof p === "string",
      );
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
