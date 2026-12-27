# 🦜 Kiki's Ako Adventure

A goofy, friendly 2D learning game for kids aged **3–10**, starring **Kiki the Kea** — a cheeky kea parrot who hops along an adventure trail through the beach, the bush and the mountains of Aotearoa New Zealand. Every correct answer earns **star points**, and stars buy gloriously silly dress-up gear for Kiki in the **Goofy Shop**.

Built with **Next.js + React + TypeScript**, an animated game world powered by **Phaser 3**, optional **Firebase** cloud saving, and **Capacitor** packaging so the same codebase runs on the web, Android and iOS.

---

## 🎮 How it plays

Kiki stands on a trail across three scenes — 🏖️ beach → 🌳 bush → ⛰️ mountains. Answer questions to make Kiki hop forward (with a proper squash-and-stretch hop, a wing flap and a burst of confetti). Wrong answers get a kind head-shake and encouragement — **never any punishment, and points never go down**.

### Age bands (picked on the home screen)

| Band | Ages | What's inside |
| --- | --- | --- |
| 🐣 **Little** | 3–5 | Letters, colours, counting to 10 |
| 🐥 **Growing** | 6–7 | Spelling, counting to 20, picture addition |
| 🦅 **Big Kids** | 8–10 | Harder spelling, addition & subtraction, picture multiplication |

Points and the shop are shared across all bands, and every mode also has a gentle 3-level ramp inside its band (5 correct answers = level up, with a backflip celebration).

### The four games

1. **🔤 Letters** — "A is for Apple", matching big/small letters, end letters, alphabet order, and a vowel hunt for Big Kids.
2. **✏️ Spelling** — a picture, a clue, and a word with one missing letter (D \_ G → DOG), from 3-letter words up to BANANA, CASTLE and ROCKET.
3. **🔢 Counting & Maths** — count the fish/stars/apples, then picture addition, subtraction with objects that swim away, and multiplication as groups of objects.
4. **🌈 Words & Colours** — match English words to animal pictures and colour swatches, plus "which animal says moo?" comprehension questions for Big Kids.

All teaching content is **English** in this version, and it all lives in data files under `src/lib/content/` — see "Coming next" below.

### ⭐ The Goofy Shop

Stars buy dress-up items that Kiki actually wears in the game world (with a pop-in animation): Traffic Cone Hat (⭐40), Curly Moustache (⭐30), Party Hat (⭐35), Red Gumboots (⭐50), Pineapple Sunglasses (⭐60), Pink Tutu (⭐70), Flower Crown (⭐80), Superhero Cape (⭐90), Banana Hat (⭐100) and a Rocket Backpack (⭐120). You can't buy what you can't afford, can't buy the same thing twice, and can wear/unwrap items any time.

### 🔊 Sound

Cheerful WebAudio chimes (correct-answer arpeggio, gentle try-again boop, hop boing, shop cha-ching, level-up fanfare) — generated in code, no audio files. Sound only starts after the first tap, and there's a mute button in the top bar.

---

## 🛠️ Running it locally

```bash
npm install
npm run dev        # http://localhost:3000
```

Other scripts:

```bash
npm test           # Vitest suite for the game logic (83 tests)
npm run build      # production build → static export in out/
npm run cap:sync   # build + sync the web app into the native projects
```

The production build is a **fully static export** (`output: "export"` in `next.config.mjs`). The game is client-side only, so `out/` can be hosted anywhere — Vercel, or inside the Capacitor native apps.

---

## 💾 Saving progress: demo mode vs Firebase mode

Progress (stars, owned/worn items, levels, age band, name, mute) is saved in **two layers**:

- **Demo mode (default):** progress is kept in the browser's `localStorage`. Zero setup — this is what you get with no configuration.
- **Firebase mode:** if the `NEXT_PUBLIC_FIREBASE_*` environment variables are set (copy `.env.example` to `.env.local` and fill in your Firebase web app config), the game signs the player in with **anonymous Firebase Auth** and mirrors progress to a per-user Firestore document (`users/{uid}`), so progress follows the player across devices. If the cloud is unreachable, the game quietly keeps using local saving.

The home screen shows which mode is active (💾 device saving / ☁️ cloud saving).

### Security model

- **Auth:** Firebase Anonymous Authentication — no passwords, no personal data; the parent can type a display name that's stored with the progress.
- **Firestore rules** (`firestore.rules`, deploy with `firebase deploy --only firestore:rules` or via `firebase.json`): a player can only read/write **their own** `users/{uid}` document — never anyone else's, and listing is denied. Every write is shape-validated: points and counters must be non-negative integers, item lists may only contain real shop catalogue ids, equipped items must be a subset of owned items, the age band must be one of the three real bands, mode stats must be consistent (`answered >= correct`), and no extra fields are allowed. Everything outside `users/{uid}` is fully locked down.
- The client also sanitises any loaded progress through the same rules (`sanitizeProgress` in `src/lib/progress.ts`), so corrupt or tampered local data can never produce negative points or phantom items.

---

## 📱 Testing on your own phone

### Android — install the APK

1. Build the debug APK (needs a JDK 17 and the Android SDK — see "Native builds" below):
   ```bash
   npm run build && npx cap sync android
   cd android && ./gradlew assembleDebug
   # → android/app/build/outputs/apk/debug/app-debug.apk
   ```
2. Copy `app-debug.apk` to the phone (USB, email it to yourself, cloud drive…).
3. Open the file on the phone and allow "install unknown apps" for the app you opened it from (Files/Chrome/Gmail) when Android asks.
4. Tap **Install**. The game runs fully offline-capable from the bundled web build.

### iPhone — use the web version (for now)

1. Open the game's Vercel link in **Safari**.
2. Tap **Share → Add to Home Screen**. It installs like an app, full-screen, with the Kiki icon.

A native iOS build / TestFlight needs an **Apple Developer account** (paid) and a Mac with Xcode — that's a decision for later. The iOS Capacitor project is already in the repo (`ios/`) and ready for it.

### Publishing to the stores (the short version)

- **Google Play:** open the `android/` project in Android Studio → Build → Generate Signed App Bundle → upload the `.aab` to Play Console.
- **Apple App Store:** on a Mac, open `ios/` in Xcode (or `npx cap open ios`), set your team/signing, archive and upload to App Store Connect / TestFlight.

---

## 🏗️ Native builds (Capacitor)

The same codebase ships three ways: web (static export), Android and iOS via [Capacitor](https://capacitorjs.com). Config is in `capacitor.config.ts`:

- **App name:** Kiki's Ako Adventure
- **App id:** `com.charlesfrancis.ako`
- **webDir:** `out/` (the Next.js static export)

```bash
npx cap add android   # already done — projects are committed
npx cap add ios       # already done
npm run cap:sync      # rebuild web + copy into both native projects
```

### App icon & splash

The icon is Kiki (with a party hat, naturally). Master artwork: `assets/icon.svg`, plus a generated `assets/icon-1024.png`. All platform icons were generated from it with `node scripts/generate-icons.mjs` (a tiny built-in rasteriser — no image tools needed) and are committed:

- Android: legacy + round mipmaps at all densities, and an adaptive icon (transparent Kiki foreground PNGs over a sky-gradient `ic_launcher_background.xml`).
- iOS: a full `AppIcon.appiconset` (all iPhone/iPad sizes + the 1024 marketing icon) with a matching `Contents.json`.

Re-run the script after editing the artwork in the script/SVG to regenerate everything. The splash screen still uses Capacitor's default — replacing it is a small TODO: export a 2732×2732 PNG centred on a `#6EC3F5` background and drop it into `ios/App/App/Assets.xcassets/Splash.imageset` and `android/app/src/main/res/drawable/splash.png` (or run `@capacitor/assets generate`).

---

## 🧪 Tests

```bash
npm test
```

83 Vitest tests cover the pure game logic in `src/lib/`:

- **Content integrity** — all 26 letters with matching words, spelling tiers match word lengths, number words one–twenty, the 9 colours / 8 animals, fact questions point at real entries.
- **Question generators** — for every mode × age band × level (150 seeded runs each): exactly 3 unique choices, the correct answer always present and verifiably right (spelling blanks reconstruct a real word, counting answers equal the objects shown, addition/subtraction/multiplication match the equation shown, fact answers match the content pack).
- **Scoring & levels** — points only ever increase and only on correct answers (600-answer random-game property test), level-ups every 5 correct answers, trail scene order beach → bush → mountains.
- **Shop rules** — affordability, no double-buying, no equipping unowned items.
- **Progress safety** — sanitising repairs corrupt/negative/tampered saves; storage round-trip.

---

## 📁 Project layout

```
src/
  app/            Next.js shell (layout, page, global CSS)
  components/     Game.tsx (home / play / shop screens), PhaserWorld.tsx
  game/           Phaser world: TrailScene.ts (scenery, animation),
                  kiki.ts (multi-part vector Kiki + dress-up layers)
  lib/
    content/      Teaching content packs (types + English pack)
    questions.ts  Question generators for all modes and age bands
    game.ts       Scoring, levels, trail scenes
    shop.ts       Goofy Shop catalogue and rules
    progress.ts   Progress model, sanitising, localStorage saving
    firebase.ts   Optional Firebase Auth + Firestore sync
    sound.ts      WebAudio sound effects
    bridge.ts     Tiny event bridge between React and Phaser
firestore.rules   Firestore security rules (see Security model)
android/ ios/     Capacitor native projects
scripts/          Icon generator
```

How React and Phaser split the work: **React** owns the menus, questions, points and shop (big, accessible tap targets); **Phaser** owns the animated world — Kiki is a multi-part vector character (separate wing, head, tail and body) with an idle breathing bounce, squash-and-stretch hops, a celebration backflip with confetti particles, a kind head-shake for wrong answers, parallax clouds, bobbing waves and swaying trees. They talk through the little event bridge in `src/lib/bridge.ts`.

---

## 🔮 Coming next: te reo Māori content pack

Teaching content is deliberately isolated in `src/lib/content/`: every generator and screen reads from a `ContentPack` (see `types.ts`). A te reo Māori pack is the planned next feature — it only needs a new file implementing the same interface (letters, spelling words, number words, colours, animals, facts) and a language switch where `activePack` is chosen in `src/lib/content/index.ts`. No game code changes required.

## 📝 Honest notes

- The game world, questions, shop, sounds and both saving modes are complete and tested. The production web build is a static export and was smoke-tested locally (HTTP 200).
- **Android APK:** the debug APK build (`./gradlew assembleDebug`) could not be completed inside the sandbox this project was built in — the sandbox environment terminates the Gradle daemon process seconds after it starts (plain JVMs run fine; every Gradle daemon, foreground or background, is killed before the build can proceed). Everything else is in place: JDK 17, the Android SDK (platform 35, build-tools 35.0.0, platform-tools), the Gradle 8.11.1 distribution, and the synced Android project. On a normal machine (or with the daemon restriction lifted) the two commands in "Testing on your own phone" are the only remaining steps.
- `android/gradle.properties` sets the Gradle JVM heap to 1024 MB — friendlier for smaller machines.
- Firebase project creation and the Vercel deployment are environment steps, intentionally not part of this codebase: create a Firebase project, enable Anonymous Auth + Firestore, deploy `firestore.rules`, and put the web config in `.env.local` (or in Vercel's env settings).
