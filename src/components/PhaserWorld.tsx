"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Mounts the Phaser runner world (Kiki + painted scenery) into a stage
 * div. Phaser is loaded lazily and only on the client. If Phaser fails
 * to load for any reason, a friendly static fallback is shown instead —
 * the game itself (questions, points, shop) keeps working without it.
 *
 * The game runs in Phaser Scale RESIZE mode: the canvas always matches
 * the stage div exactly. On the home/shop screens the stage is a framed
 * 16:9 box; during a run (`fill`) the stage becomes a fixed full-screen
 * layer (100vw x 100dvh) and the world re-lays itself out edge-to-edge.
 */
export default function PhaserWorld({ fill = false }: { fill?: boolean }) {
  const parentRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<{
    destroy: (removeCanvas: boolean) => void;
    scale: { refresh: () => void };
  } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const Phaser = (await import("phaser")).default;
        const { RunScene, WORLD_W, WORLD_H } = await import(
          "@/game/RunScene"
        );
        if (cancelled || !parentRef.current) return;
        const game = new Phaser.Game({
          type: Phaser.AUTO,
          parent: parentRef.current,
          scene: [RunScene],
          scale: {
            mode: Phaser.Scale.RESIZE,
            width: WORLD_W,
            height: WORLD_H,
          },
          banner: false,
          render: { antialias: true },
        });
        gameRef.current = game;
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      gameRef.current?.destroy(true);
      gameRef.current = null;
    };
  }, []);

  // When the stage flips between the framed box and the full-screen run
  // layer, its size changes without a window resize — nudge Phaser's
  // Scale Manager once the new layout has settled so the canvas and the
  // scene geometry catch up immediately.
  useEffect(() => {
    if (!gameRef.current) return;
    const raf = requestAnimationFrame(() => gameRef.current?.scale.refresh());
    const t = setTimeout(() => gameRef.current?.scale.refresh(), 160);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [fill]);

  if (failed) {
    return (
      <div
        className={`world-stage world-fallback${fill ? " world-stage--run" : ""}`}
        aria-hidden="true"
      >
        <span className="fallback-scene">🏖️ 🦜 🌳 ⛰️</span>
        <span className="fallback-text">Kiki is having a little rest</span>
      </div>
    );
  }

  return (
    <div
      ref={parentRef}
      className={`world-stage${fill ? " world-stage--run" : ""}`}
      role="img"
      aria-label="Kiki the Kea running through the beach, the bush and the mountains, jumping for stars and bursting through question gates"
    />
  );
}
