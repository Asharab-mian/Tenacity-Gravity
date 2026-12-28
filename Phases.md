# Phased Implementation Plan: Tenacity Gravity

Build the project strictly one phase at a time. Verify that each phase compiles and works cleanly before moving to the next.

---

### Phase 1: Project Setup, Design Tokens & Zero-Scroll Landing Page
- **Goal:** Establish the visual foundation ("Sunlit Horizon" theme) and interactive check-in screen.
- **Tasks:**
  1. Configure Tailwind CSS with custom colors (`#4F46E5` Electric Indigo, `#F59E0B` Warm Amber-Gold, `#F8FAFC` Cloud Sky-White, `#0F172A` Deep Slate) and typography.
  2. Build `LandingPage.tsx` with a `100dvh` zero-scroll layout, header bar (logo, mute toggle, "How It Works" modal trigger), and hero headline (*"Defy the Drop. Rise Through Effort."*).
  3. Build `StruggleSelector.tsx` allowing users to pick a preset struggle chip (*Tough Exam*, *Hard Topic*, *Feeling Stuck*, *Self-Doubt*, *Just Exploring*) or type a custom struggle, unlocking the **"Take the Leap →"** button.
- **Verification:** Landing page fits on one screen without scrolling, highlights selected struggles in Amber-Gold, and transitions smoothly to a placeholder game view.

---

### Phase 2: Core 2D Canvas Engine, Player Movement & Jump Charging
- **Goal:** Create a responsive, 60fps side-scrolling platformer foundation with variable jump effort.
- **Tasks:**
  1. Create `GameEngine.ts`, `Physics.ts`, `Renderer.ts`, and `GameCanvas.tsx` with DPR scaling and smooth horizontal camera follow.
  2. Implement player run physics (`Left`/`Right` acceleration and friction) and **Charge-Jump Effort Mechanics** (holding Jump fills an arc/bar around the player from `0%` to `100%`, determining jump height and forward boost).
  3. Build Stage 1 basic floating platforms and safe ground checkpoints in `LevelData.ts`.
- **Verification:** Player runs smoothly, charges jumps visibly, lands reliably on platforms, and respawns cleanly if falling into a standard pit.

---

### Phase 3: Signature Mechanic A — Impossible Gaps & Rising Pillar Rescue
- **Goal:** Implement the signature motivational rescue mechanic.
- **Tasks:**
  1. Add `impossible` gap zones in `LevelData.ts` (gaps physically wider than the maximum possible jump distance).
  2. Implement effort evaluation on takeoff: record `lastJumpEffort` when leaving a ledge before an impossible gap.
  3. When the player falls into an impossible gap zone with `lastJumpEffort >= 0.85`:
     - Freeze horizontal fall, spawn golden upward particles, and animate a **Warm Amber-Gold Rising Pillar** beneath the player that lifts them smoothly to the far platform's top surface.
     - Trigger the `onPillarTriggered` event and increment the HUD pillar counter.
- **Verification:** Jumping across an impossible gap with full effort reliably summons the rising pillar and places the player safely on the next ledge.

---

### Phase 4: Signature Mechanic B — Flying Bird Hazards & Under-Effort Detection
- **Goal:** Add moving obstacles and contrasting feedback when holding back.
- **Tasks:**
  1. Create the `Bird` enemy entity in `Entities.ts` with wing-flap animation and horizontal/wave patrol patterns.
  2. Implement collision detection between the player and birds, as well as low-effort falls (`lastJumpEffort < 0.85`) into gaps.
  3. On bird collision or under-effort fall: trigger a brief camera shake, reset the player to the most recent checkpoint, and fire the `onReflectionTriggered` event.
- **Verification:** Touching a bird or jumping half-heartedly resets the player cleanly to the checkpoint without breaking camera tracking.

---

### Phase 5: Non-Repeating Motivational Quote Engine & HUD Overlays
- **Goal:** Bring the emotional and motivational feedback loop to life.
- **Tasks:**
  1. Populate `src/data/quotes.ts` with 20 distinct *Rising Pillar (Full Effort)* quotes and 20 distinct *Bird/Under-Effort Reflection* quotes using a non-repeating shuffle-bag algorithm.
  2. Build `QuoteBanner.tsx` to display floating, color-coded motivational cards (Amber-Gold border for Pillar rescues; Indigo/Slate border for Bird/Under-Effort reflections) during gameplay without blocking player controls.
  3. Build `GameHUD.tsx` (stage progress bar, pillars summoned counter, streak counter) and `QuotesVaultDrawer.tsx` so players can review unlocked quotes on pause.
- **Verification:** Every pillar rise and bird hit displays a fresh, relevant motivational message that never repeats back-to-back.

---

### Phase 6: Synthesized Web Audio, Touch Controls & Victory Screen
- **Goal:** Complete cross-device accessibility, sound design, and the end-of-game payoff.
- **Tasks:**
  1. Build `audioEngine.ts` using Web Audio API for jump charge hum, jump release whoosh, shimmering rising-pillar chord, soft bird bump, and victory fanfare, wired to the global mute button.
  2. Build `TouchControls.tsx` (auto-displayed on touch/mobile viewports) with responsive Left, Right, and Hold-to-Jump buttons.
  3. Build `VictoryScreen.tsx` displaying the user's initial check-in struggle alongside completion stats (*Pillars Risen*, *Impossible Gaps Conquered*) and a **"Play Again"** reset flow.
- **Verification:** Full playthrough works seamlessly on both desktop keyboard and mobile touch viewports with synchronized audio and a working victory screen.