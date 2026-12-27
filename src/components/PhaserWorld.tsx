"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Mounts the Phaser runner world (Kiki + painted scenery) into a stage
 * div. Phaser is loaded lazily and only on the client. If Phaser fails
 * to load for any reason, a friendly static fallback is shown instead —
 * the game itself (questions, points, shop) keeps working without it.
 */
export default function PhaserWorld() {
  const parentRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let game: { destroy: (removeCanvas: boolean) => void } | null = null;
    let cancelled = false;

    (async () => {
      try {
        const Phaser = (await import("phaser")).default;
        const { RunScene, WORLD_W, WORLD_H } = await import(
          "@/game/RunScene"
        );
        if (cancelled || !parentRef.current) return;
        game = new Phaser.Game({
          type: Phaser.AUTO,
          parent: parentRef.current,
          width: WORLD_W,
          height: WORLD_H,
          scene: [RunScene],
          scale: {
            mode: Phaser.Scale.FIT,
            autoCenter: Phaser.Scale.CENTER_BOTH,
          },
          banner: false,
          render: { antialias: true },
        });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      game?.destroy(true);
      game = null;
    };
  }, []);

  if (failed) {
    return (
      <div className="world-stage world-fallback" aria-hidden="true">
        <span className="fallback-scene">🏖️ 🦜 🌳 ⛰️</span>
        <span className="fallback-text">Kiki is having a little rest</span>
      </div>
    );
  }

  return (
    <div
      ref={parentRef}
      className="world-stage"
      role="img"
      aria-label="Kiki the Kea running through the beach, the bush and the mountains, jumping for stars and bursting through question gates"
    />
  );
}
