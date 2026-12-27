"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { activePack } from "@/lib/content";
import {
  AGE_BANDS,
  AGE_BAND_INFO,
  MODES,
  generateQuestion,
  type AgeBand,
  type Choice,
  type Mode,
  type Question,
} from "@/lib/questions";
import {
  applyAnswer,
  applyStars,
  levelForMode,
  runProfileForBand,
  sceneForStep,
  MAX_LEVEL,
  type SceneId,
} from "@/lib/game";
import { buyItem, getItem, SHOP_ITEMS, toggleEquip } from "@/lib/shop";
import {
  createDefaultProgress,
  loadLocalProgress,
  saveLocalProgress,
  type Progress,
} from "@/lib/progress";
import {
  initCloudSession,
  isFirebaseConfigured,
  saveCloudProgress,
} from "@/lib/firebase";
import {
  gameBridge,
  type RunFinishedPayload,
  type RunStartPayload,
} from "@/lib/bridge";
import {
  playBuy,
  playClick,
  playCorrect,
  playLevelUp,
  playWrong,
  setMuted,
} from "@/lib/sound";

const PhaserWorld = dynamic(() => import("./PhaserWorld"), {
  ssr: false,
  loading: () => (
    <div className="world-stage world-loading">Loading Kiki&apos;s world…</div>
  ),
});

const MODE_INFO: Record<Mode, { title: string; emoji: string; blurb: string }> = {
  letters: { title: "Letters", emoji: "🔤", blurb: "ABC adventures" },
  spelling: { title: "Spelling", emoji: "✏️", blurb: "Finish the word" },
  counting: { title: "Counting & Maths", emoji: "🔢", blurb: "Count, add, take away" },
  words: { title: "Words & Colours", emoji: "🌈", blurb: "Words, colours and animals" },
};

const ZONE_INFO: Record<SceneId, { title: string; emoji: string }> = {
  beach: { title: "Sunny Beach", emoji: "🏖️" },
  bush: { title: "Green Bush", emoji: "🌿" },
  mountains: { title: "High Mountains", emoji: "🏔️" },
};

const CHEERS = [
  "Great job!",
  "You did it!",
  "Superstar!",
  "Woohoo!",
  "Brilliant!",
  "High five!",
  "Kiki is so proud of you!",
];

const TRY_AGAIN = [
  "Good try!",
  "Nearly! Have another go",
  "You can do it!",
  "Look closely and try again",
  "So close — one more try!",
];

type Screen = "home" | "play" | "shop";
type RunPhase = "idle" | "running" | "gate" | "finished";

interface Feedback {
  kind: "correct" | "wrong";
  text: string;
  earned?: number;
  levelledUp?: boolean;
}

interface RunResults {
  stars: number;
  gates: number;
  answerPoints: number;
  correct: number;
  levelledUp: boolean;
}

export default function Game() {
  const [progress, setProgress] = useState<Progress>(createDefaultProgress);
  const [loaded, setLoaded] = useState(false);
  const [cloudUid, setCloudUid] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>("home");
  const [mode, setMode] = useState<Mode>("letters");
  const [question, setQuestion] = useState<Question | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [wrongPicks, setWrongPicks] = useState<ReadonlySet<string>>(new Set());
  const [nameDraft, setNameDraft] = useState("");

  // --- run state (v2) ---
  const [runPhase, setRunPhase] = useState<RunPhase>("idle");
  const [runZone, setRunZone] = useState<SceneId>("beach");
  const [gateIndex, setGateIndex] = useState(0);
  const [gatesDone, setGatesDone] = useState(0);
  const [totalGates, setTotalGates] = useState(0);
  const [runStars, setRunStars] = useState(0);
  const [results, setResults] = useState<RunResults | null>(null);

  const progressRef = useRef(progress);
  progressRef.current = progress;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const runRef = useRef({ answerPoints: 0, correct: 0, levelledUp: false });
  const pendingRunRef = useRef<RunStartPayload | null>(null);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* --------------------------- initial loading -------------------------- */
  useEffect(() => {
    const local = loadLocalProgress(
      typeof window !== "undefined" ? window.localStorage : null,
    );
    setProgress(local);
    setNameDraft(local.displayName);
    setMuted(local.muted);
    gameBridge.emit("equip", local.equippedItems);
    gameBridge.emit("set-zone", sceneForStep(local.totalCorrect));
    setLoaded(true);

    // Firebase mode: sign in anonymously and adopt cloud progress if the
    // cloud copy is at least as far along as the local one.
    void initCloudSession().then((session) => {
      if (!session) return;
      setCloudUid(session.uid);
      if (session.saved) {
        setProgress((current) =>
          session.saved!.totalCorrect >= current.totalCorrect
            ? session.saved!
            : current,
        );
      }
    });
  }, []);

  /* ------------------------------ persistence --------------------------- */
  useEffect(() => {
    if (!loaded) return;
    saveLocalProgress(
      typeof window !== "undefined" ? window.localStorage : null,
      progress,
    );
    setMuted(progress.muted);
    if (cloudUid) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        void saveCloudProgress(cloudUid, progress);
      }, 700);
    }
  }, [progress, loaded, cloudUid]);

  /* --------------------------- run event wiring -------------------------- */
  useEffect(() => {
    const offGate = gameBridge.on("gate-reached", (payload) => {
      const idx = typeof payload === "number" ? payload : 1;
      setGateIndex(idx);
      setRunPhase("gate");
      const from = progressRef.current;
      const m = modeRef.current;
      setQuestion(
        generateQuestion(activePack, m, from.ageBand, levelForMode(from, m)),
      );
      setFeedback(null);
      setWrongPicks(new Set());
    });
    const offStar = gameBridge.on("star", (payload) => {
      if (typeof payload === "number") setRunStars(payload);
    });
    const offDone = gameBridge.on("run-finished", (payload) => {
      const done = payload as RunFinishedPayload;
      setProgress((current) => applyStars(current, done.stars));
      setResults({
        stars: done.stars,
        gates: done.gates,
        answerPoints: runRef.current.answerPoints,
        correct: runRef.current.correct,
        levelledUp: runRef.current.levelledUp,
      });
      setRunPhase("finished");
      pendingRunRef.current = null;
      playLevelUp();
    });
    const offReady = gameBridge.on("scene-ready", () => {
      // If a run was requested before Phaser finished loading, start now.
      if (pendingRunRef.current) {
        gameBridge.emit("start-run", pendingRunRef.current);
      }
    });
    return () => {
      offGate();
      offStar();
      offDone();
      offReady();
    };
  }, []);

  /* --------------------- fullscreen run presentation -------------------- */
  // While a run is on screen the game owns the whole display: lock page
  // scrolling, and leave browser fullscreen when the run screen goes away.
  useEffect(() => {
    if (screen === "play") {
      document.body.classList.add("run-lock");
      return () => document.body.classList.remove("run-lock");
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  }, [screen]);

  /* ------------------------------- run flow ------------------------------ */
  const startMode = useCallback((m: Mode) => {
    playClick();
    // Best-effort browser fullscreen for the run. Where the Fullscreen
    // API is unavailable (e.g. iPhone Safari) the run layer is still a
    // fixed 100dvh sheet, so the game fills the screen either way.
    try {
      const req = document.documentElement.requestFullscreen?.();
      if (req) void req.catch(() => {});
    } catch {
      // Fullscreen is a bonus, never a blocker.
    }
    const from = progressRef.current;
    const profile = runProfileForBand(from.ageBand);
    const zone = sceneForStep(from.totalCorrect);
    setMode(m);
    modeRef.current = m;
    setScreen("play");
    setQuestion(null);
    setFeedback(null);
    setWrongPicks(new Set());
    setResults(null);
    setRunStars(0);
    setGateIndex(0);
    setGatesDone(0);
    setTotalGates(profile.gates);
    setRunZone(zone);
    runRef.current = { answerPoints: 0, correct: 0, levelledUp: false };
    const payload: RunStartPayload = {
      zone,
      band: from.ageBand,
      gates: profile.gates,
      equipped: from.equippedItems,
    };
    pendingRunRef.current = payload;
    setRunPhase("running");
    gameBridge.emit("start-run", payload);
  }, []);

  const goHome = useCallback(() => {
    playClick();
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    pendingRunRef.current = null;
    gameBridge.emit("stop-run");
    gameBridge.emit("set-zone", sceneForStep(progressRef.current.totalCorrect));
    setRunPhase("idle");
    setScreen("home");
  }, []);

  const handleChoice = useCallback(
    (choice: Choice) => {
      if (!question || runPhase !== "gate" || feedback?.kind === "correct") {
        return;
      }
      const isCorrect = choice.id === question.correctChoiceId;

      if (!isCorrect) {
        const outcome = applyAnswer(progressRef.current, question.mode, false);
        setProgress(outcome.progress);
        playWrong();
        gameBridge.emit("wrong");
        setWrongPicks((prev) => new Set(prev).add(choice.id));
        setFeedback({
          kind: "wrong",
          text: TRY_AGAIN[Math.floor(Math.random() * TRY_AGAIN.length)],
        });
        return;
      }

      const outcome = applyAnswer(progressRef.current, question.mode, true);
      setProgress(outcome.progress);
      runRef.current.answerPoints += outcome.earned;
      runRef.current.correct += 1;
      setGatesDone((n) => n + 1);
      if (outcome.levelledUp) {
        runRef.current.levelledUp = true;
        playLevelUp();
      } else {
        playCorrect();
      }
      setFeedback({
        kind: "correct",
        text: outcome.levelledUp
          ? `LEVEL UP! ${CHEERS[Math.floor(Math.random() * CHEERS.length)]}`
          : CHEERS[Math.floor(Math.random() * CHEERS.length)],
        earned: outcome.earned,
        levelledUp: outcome.levelledUp,
      });
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
      advanceTimer.current = setTimeout(() => {
        setQuestion(null);
        setFeedback(null);
        setWrongPicks(new Set());
        setRunPhase("running");
        gameBridge.emit("gate-open");
      }, 1200);
    },
    [question, feedback, runPhase],
  );

  /* -------------------------------- shop -------------------------------- */
  const handleBuy = useCallback((itemId: string) => {
    const p = progressRef.current;
    const result = buyItem(p.points, p.ownedItems, itemId);
    if (!result.ok) return;
    const equipped = [...p.equippedItems, itemId];
    setProgress({
      ...p,
      points: result.points,
      ownedItems: result.ownedItems,
      equippedItems: equipped,
    });
    playBuy();
    gameBridge.emit("equip", equipped);
    gameBridge.emit("celebrate"); // Kiki shows off the new gear up top
  }, []);

  const handleToggleEquip = useCallback((itemId: string) => {
    const p = progressRef.current;
    const next = toggleEquip(p.ownedItems, p.equippedItems, itemId);
    if (!next) return;
    setProgress({ ...p, equippedItems: next });
    playClick();
    gameBridge.emit("equip", next);
  }, []);

  const selectBand = useCallback((band: AgeBand) => {
    playClick();
    setProgress((p) => ({ ...p, ageBand: band }));
  }, []);

  const toggleMute = useCallback(() => {
    setProgress((p) => ({ ...p, muted: !p.muted }));
  }, []);

  const bandInfo = AGE_BAND_INFO[progress.ageBand];
  const firebaseOn = useMemo(() => isFirebaseConfigured(), []);

  if (!loaded) {
    return (
      <main className="app">
        <div className="loading-card">Waking Kiki up… 🦜</div>
      </main>
    );
  }

  return (
    <main className="app">
      {screen !== "play" && (
        <header className="topbar">
          <div className="brand">
            <span className="brand-emoji">🦜</span> Kiki&apos;s Ako Adventure
          </div>
          <div className="hud">
            <span className="stars" aria-label={`${progress.points} star points`}>
              ⭐ {progress.points}
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={toggleMute}
              aria-label={progress.muted ? "Turn sound on" : "Turn sound off"}
            >
              {progress.muted ? "🔇" : "🔊"}
            </button>
          </div>
        </header>
      )}

      <PhaserWorld fill={screen === "play"} />

      {screen === "home" && (
        <section className="panel pop-in">
          <div className="hero">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="hero-kiki"
              src="sprites/kiki-idle.png"
              alt="Kiki the Kea"
            />
            <div className="hero-text">
              <h1 className="game-title">Kiki&apos;s Ako Adventure</h1>
              <p className="greeting">
                {progress.displayName
                  ? `Hello, ${progress.displayName}!`
                  : "Hello, explorer!"}{" "}
                Run with Kiki, grab the stars, and burst through the question
                gates!
              </p>
            </div>
          </div>

          <div className="name-row">
            <label htmlFor="player-name">Your name:</label>
            <input
              id="player-name"
              value={nameDraft}
              maxLength={24}
              placeholder="Type your name"
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={() =>
                setProgress((p) => ({ ...p, displayName: nameDraft.trim() }))
              }
            />
          </div>

          <h2 className="section-title">Who is playing today?</h2>
          <div className="band-row">
            {AGE_BANDS.map((band) => {
              const info = AGE_BAND_INFO[band];
              const selected = progress.ageBand === band;
              return (
                <button
                  key={band}
                  type="button"
                  className={`band-card${selected ? " selected" : ""}`}
                  onClick={() => selectBand(band)}
                  aria-pressed={selected}
                >
                  <span className="band-emoji">{info.emoji}</span>
                  <span className="band-label">{info.label}</span>
                  <span className="band-ages">{info.ages}</span>
                  <span className="band-blurb">{info.blurb}</span>
                </button>
              );
            })}
          </div>

          <h2 className="section-title">Pick a game — then RUN!</h2>
          <div className="mode-grid">
            {MODES.map((m) => {
              const info = MODE_INFO[m];
              const level = levelForMode(progress, m);
              return (
                <button
                  key={m}
                  type="button"
                  className="mode-card"
                  onClick={() => startMode(m)}
                >
                  <span className="mode-emoji">{info.emoji}</span>
                  <span className="mode-title">{info.title}</span>
                  <span className="mode-blurb">{info.blurb}</span>
                  <span className="level-dots" aria-label={`Level ${level} of ${MAX_LEVEL}`}>
                    {Array.from({ length: MAX_LEVEL }, (_, i) => (
                      <span key={i} className={i < level ? "dot on" : "dot"} />
                    ))}
                    <span className="level-text">Level {level}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="shop-cta"
            onClick={() => {
              playClick();
              setScreen("shop");
            }}
          >
            🛍️ The Goofy Shop — dress up Kiki!
          </button>

          <p className="stats-line">
            ⭐ {progress.points} stars · 🏆 {progress.totalCorrect} correct
            answers · {bandInfo.label} ({bandInfo.ages})
          </p>
          <p className="mode-note">
            {firebaseOn
              ? "☁️ Cloud saving is ON — progress follows you."
              : "💾 Demo mode — progress is saved on this device."}
          </p>
        </section>
      )}

      {screen === "play" && (
        <div className="run-overlay">
          <div className="run-topbar">
            <div className="run-top-side">
              <button
                type="button"
                className="overlay-btn"
                onClick={goHome}
                aria-label="Exit the run"
              >
                ✕
              </button>
              <span className="overlay-chip">
                {ZONE_INFO[runZone].emoji} {MODE_INFO[mode].title}
              </span>
            </div>
            <div className="run-top-center" aria-live="polite">
              <span className="gate-pips" aria-label={`Gate ${gateIndex} of ${totalGates}`}>
                {Array.from({ length: totalGates }, (_, i) => (
                  <span
                    key={i}
                    className={
                      i < gatesDone
                        ? "pip done"
                        : runPhase === "gate" && i === gateIndex - 1
                          ? "pip now"
                          : "pip"
                    }
                  />
                ))}
              </span>
              <span className="run-gate-label">
                {runPhase === "finished"
                  ? "Finished! 🏁"
                  : `Gate ${Math.min(gatesDone + 1, totalGates)} of ${totalGates}`}
              </span>
            </div>
            <div className="run-top-side end">
              <span className="overlay-chip stars-chip">⭐ {runStars}</span>
              <button
                type="button"
                className="overlay-btn"
                onClick={toggleMute}
                aria-label={progress.muted ? "Turn sound on" : "Turn sound off"}
              >
                {progress.muted ? "🔇" : "🔊"}
              </button>
            </div>
          </div>

          {runPhase === "running" && (
            <div className="run-hint-chip">
              Tap to make Kiki JUMP! 🦜💨
            </div>
          )}

          {runPhase === "gate" && question && (
            <div className="question-sheet">
              <h2 className="prompt">{question.prompt}</h2>
              {question.promptSub && (
                <p className="prompt-sub">{question.promptSub}</p>
              )}

              {question.bigEmoji && (
                <div className="big-emoji wiggle">{question.bigEmoji}</div>
              )}
              {question.swatchHex && (
                <div
                  className="big-swatch"
                  style={{ backgroundColor: question.swatchHex }}
                />
              )}
              {question.tiles && (
                <div className="tiles" aria-label="Word with a missing letter">
                  {question.tiles.map((t, i) => (
                    <span key={i} className={t === "_" ? "tile blank" : "tile"}>
                      {t === "_" ? "?" : t}
                    </span>
                  ))}
                </div>
              )}
              {question.countGroups && (
                <div className="count-area">
                  {question.countGroups.map((group, gi) => (
                    <div key={gi} className="count-group">
                      {Array.from({ length: group.count }, (_, i) => (
                        <span
                          key={i}
                          className={
                            group.fadedFrom !== undefined &&
                            i >= group.fadedFrom
                              ? "count-obj faded"
                              : "count-obj"
                          }
                        >
                          {group.emoji}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              )}

              <div className="choices" role="group" aria-label="Answer choices">
                {question.choices.map((choice) => {
                  const isWrong = wrongPicks.has(choice.id);
                  const isCorrectPick =
                    feedback?.kind === "correct" &&
                    choice.id === question.correctChoiceId;
                  return (
                    <button
                      key={choice.id}
                      type="button"
                      disabled={isWrong || feedback?.kind === "correct"}
                      className={`choice${isWrong ? " wrong" : ""}${isCorrectPick ? " correct" : ""}`}
                      onClick={() => handleChoice(choice)}
                    >
                      {choice.colourHex && (
                        <span
                          className="choice-swatch"
                          style={{ backgroundColor: choice.colourHex }}
                        />
                      )}
                      {choice.emoji && (
                        <span className="choice-emoji">{choice.emoji}</span>
                      )}
                      <span className="choice-label">{choice.label}</span>
                      {choice.subLabel && (
                        <span className="choice-sub">{choice.subLabel}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {feedback && (
                <div
                  className={`feedback ${feedback.kind}`}
                  role="status"
                  aria-live="polite"
                >
                  {feedback.kind === "correct" ? "🎉" : "💪"} {feedback.text}
                  {feedback.kind === "correct" && feedback.earned ? (
                    <span className="earned"> +{feedback.earned} ⭐</span>
                  ) : null}
                </div>
              )}
            </div>
          )}

          {runPhase === "finished" && results && (
            <div className="results-wrap">
            <div className="results results-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="results-kiki"
                src="sprites/kiki-celebrate.png"
                alt="Kiki celebrating"
              />
              <h2 className="results-title">
                🏁 You finished the {ZONE_INFO[runZone].title} run!
              </h2>
              {results.levelledUp && (
                <p className="levelup-banner">
                  ⭐ LEVEL UP! {MODE_INFO[mode].title} is now Level{" "}
                  {levelForMode(progress, mode)}! ⭐
                </p>
              )}
              <div className="results-grid">
                <div className="result-stat">
                  <span className="result-num">⭐ {results.stars}</span>
                  <span className="result-label">stars collected</span>
                </div>
                <div className="result-stat">
                  <span className="result-num">
                    ✅ {results.correct} / {results.gates}
                  </span>
                  <span className="result-label">gates burst open</span>
                </div>
                <div className="result-stat">
                  <span className="result-num">🎯 +{results.answerPoints}</span>
                  <span className="result-label">answer points</span>
                </div>
              </div>
              <div className="results-actions">
                <button
                  type="button"
                  className="big-btn primary"
                  onClick={() => startMode(mode)}
                >
                  🏃 Run again!
                </button>
                <button
                  type="button"
                  className="big-btn"
                  onClick={() => {
                    playClick();
                    pendingRunRef.current = null;
                    gameBridge.emit("stop-run");
                    gameBridge.emit(
                      "set-zone",
                      sceneForStep(progressRef.current.totalCorrect),
                    );
                    setRunPhase("idle");
                    setScreen("shop");
                  }}
                >
                  🛍️ Goofy Shop
                </button>
                <button type="button" className="big-btn" onClick={goHome}>
                  🏠 Home
                </button>
              </div>
            </div>
            </div>
          )}
        </div>
      )}

      {screen === "shop" && (
        <section className="panel pop-in shop-panel">
          <div className="play-head">
            <button
              type="button"
              className="back-btn"
              onClick={() => {
                playClick();
                setScreen("home");
              }}
            >
              🏠 Home
            </button>
            <span className="play-title">🛍️ The Goofy Shop</span>
            <span className="stars">⭐ {progress.points}</span>
          </div>
          <p className="prompt-sub">
            Earn stars by running and answering, then dress Kiki up in the
            silliest gear in Aotearoa! Look — Kiki is right up there, trying
            things on. 👀
          </p>
          <div className="shop-grid">
            {SHOP_ITEMS.map((item) => {
              const owned = progress.ownedItems.includes(item.id);
              const equipped = progress.equippedItems.includes(item.id);
              const afford = progress.points >= item.price;
              return (
                <div key={item.id} className={`shop-card${equipped ? " wearing" : ""}`}>
                  <span className="shop-emoji">{item.emoji}</span>
                  <span className="shop-name">{item.name}</span>
                  <span className="shop-blurb">{item.blurb}</span>
                  {owned ? (
                    <button
                      type="button"
                      className={equipped ? "equip-btn on" : "equip-btn"}
                      onClick={() => handleToggleEquip(item.id)}
                    >
                      {equipped ? "✅ Wearing it!" : "Wear it"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="buy-btn"
                      disabled={!afford}
                      onClick={() => handleBuy(item.id)}
                    >
                      {afford ? `Buy · ⭐ ${item.price}` : `⭐ ${item.price} — keep playing!`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {progress.ownedItems.length > 0 && (
            <p className="stats-line">
              Kiki owns:{" "}
              {progress.ownedItems
                .map((id) => getItem(id)?.name ?? id)
                .join(", ")}
            </p>
          )}
        </section>
      )}
    </main>
  );
}
