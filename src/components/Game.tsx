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
  levelForMode,
  MAX_LEVEL,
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
import { gameBridge } from "@/lib/bridge";
import {
  playBuy,
  playClick,
  playCorrect,
  playHop,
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

interface Feedback {
  kind: "correct" | "wrong";
  text: string;
  earned?: number;
  levelledUp?: boolean;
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
  const [sessionStep, setSessionStep] = useState(0);
  const [nameDraft, setNameDraft] = useState("");

  const progressRef = useRef(progress);
  progressRef.current = progress;
  const stepRef = useRef(sessionStep);
  stepRef.current = sessionStep;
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

  /* ------------------------------ questions ----------------------------- */
  const nextQuestion = useCallback((forMode: Mode, from: Progress) => {
    const level = levelForMode(from, forMode);
    setQuestion(generateQuestion(activePack, forMode, from.ageBand, level));
    setFeedback(null);
    setWrongPicks(new Set());
  }, []);

  const startMode = useCallback(
    (m: Mode) => {
      playClick();
      setMode(m);
      setScreen("play");
      nextQuestion(m, progressRef.current);
    },
    [nextQuestion],
  );

  const handleChoice = useCallback(
    (choice: Choice) => {
      if (!question || feedback?.kind === "correct") return;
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
      const nextStep = stepRef.current + 1;
      setSessionStep(nextStep);
      gameBridge.emit("step", nextStep);
      if (outcome.levelledUp) {
        playLevelUp();
        gameBridge.emit("celebrate");
      } else {
        playCorrect();
        playHop();
        gameBridge.emit("correct");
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
        nextQuestion(question.mode, outcome.progress);
      }, 1500);
    },
    [question, feedback, nextQuestion],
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
    gameBridge.emit("correct"); // confetti burst in the world
  }, []);

  const handleToggleEquip = useCallback((itemId: string) => {
    const p = progressRef.current;
    const next = toggleEquip(p.ownedItems, p.equippedItems, itemId);
    if (!next) return;
    setProgress({ ...p, equippedItems: next });
    playClick();
    gameBridge.emit("equip", next);
  }, []);

  const selectBand = useCallback(
    (band: AgeBand) => {
      playClick();
      const next = { ...progressRef.current, ageBand: band };
      setProgress(next);
      if (screen === "play") nextQuestion(mode, next);
    },
    [screen, mode, nextQuestion],
  );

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

      <PhaserWorld />

      {screen === "home" && (
        <section className="panel pop-in">
          <h1 className="greeting">
            {progress.displayName
              ? `Hello, ${progress.displayName}!`
              : "Hello, explorer!"}{" "}
            Ready to play?
          </h1>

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

          <h2 className="section-title">Pick a game!</h2>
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

      {screen === "play" && question && (
        <section className="panel pop-in">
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
            <span className="play-title">
              {MODE_INFO[question.mode].emoji} {MODE_INFO[question.mode].title}
            </span>
            <span className="level-badge">
              {bandInfo.label} · Level {question.level}
            </span>
          </div>

          <h2 className="prompt">{question.prompt}</h2>
          {question.promptSub && <p className="prompt-sub">{question.promptSub}</p>}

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
                        group.fadedFrom !== undefined && i >= group.fadedFrom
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

          <div
            className="choices"
            role="group"
            aria-label="Answer choices"
          >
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
        </section>
      )}

      {screen === "shop" && (
        <section className="panel pop-in">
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
            Earn stars by playing, then dress Kiki up in the silliest gear in
            Aotearoa! Look — Kiki is right up there, trying things on. 👀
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
