---
name: phase-gate-verifier
description: Build Tenacity Gravity strictly one phase at a time following the phased plan, run npm run build after each phase to verify zero errors, and wait for explicit user confirmation before starting the next phase.
---

# Phase Gate Verifier

Use this skill whenever you are asked to implement, continue, or check progress on Tenacity Gravity.
It controls **how work is sequenced**: one phase at a time, verified, then stopped at a gate.

Source of truth: the phased plan document in the repo root. In this project it is **`Phasis.md`**
(Phased Implementation Plan: Tenacity Gravity). If a `Phases.md` file exists in the workspace, prefer it;
otherwise read `Phasis.md`. Also cross-check `PRD.md` (requirements), `Rules.md` (boundaries),
`Design.md` (visual tokens) and `Architecture.md` (module map).

## Hard Rules

### 1. One phase at a time — never skip ahead
- Identify the current phase from the repo state + user request. Implement **only** the scope of the
  current phase.
- Do not write code, files, or scaffolding reserved for a later phase (e.g. do not build the quote engine
  while doing the canvas engine, do not wire Web Audio while doing the pillar mechanic) unless it already
  exists from an earlier phase.
- Small enablers explicitly called for by the current phase (e.g. a placeholder view in Phase 1, design
  tokens, shared types) are allowed.
- If the user asks for a later phase while an earlier phase is unverified, finish the gate for the
  current phase first (or state clearly that you are treating the earlier phase as in progress).

### 2. Phase map (from `Phasis.md`)

| Phase | Scope | Key deliverables | Verification focus |
| :--- | :--- | :--- | :--- |
| 1 | Project setup, design tokens, zero-scroll landing | Tailwind tokens, fonts, `LandingPage.tsx`, `StruggleSelector.tsx`, header (logo, mute, How It Works), placeholder game view | Landing fits one screen (desktop >= 768px), no scroll, Amber-Gold selected chip, CTA unlocks, smooth transition |
| 2 | Core 2D canvas engine, movement, jump charging | `GameEngine.ts`, `Physics.ts`, `Renderer.ts`, `GameCanvas.tsx`, DPR scaling, camera follow, charge-jump effort arc, Stage 1 platforms/checkpoints, `LevelData.ts` | Smooth 60fps run, visible charge, reliable landings, clean respawn on standard pits |
| 3 | Signature Mechanic A — impossible gaps + Rising Pillar | `impossible` gaps wider than max jump, `lastJumpEffort` at takeoff, rescue when `effort >= 0.85`, particles, Amber-Gold pillar lift, `onPillarTriggered`, HUD pillar counter | Full-effort fall on impossible gap reliably summons pillar to far ledge |
| 4 | Signature Mechanic B — birds + under-effort detection | `Bird` entity with patrol + wing flap, collision, low-effort fall detection, camera shake, checkpoint reset, `onReflectionTriggered` | Bird hit or half-hearted jump resets cleanly without breaking camera |
| 5 | Quote engine + HUD overlays | `quotes.ts` (20+ each pool), Fisher-Yates shuffle bags, `QuoteBanner.tsx`, `GameHUD.tsx`, `QuotesVaultDrawer.tsx` | Fresh relevant quote per event, never repeats back-to-back |
| 6 | Synthesized audio, touch controls, victory screen | `audioEngine.ts` (Web Audio only, mute wired), `TouchControls.tsx`, `VictoryScreen.tsx` (personalized with check-in struggle, stats, Play Again) | Full playthrough on desktop keyboard + mobile touch with synced audio and working victory reset |

### 3. Mandatory gate sequence (after every phase)
1. **Re-read the phase section** in the plan before starting and map each task to concrete files.
2. **Implement only that phase** following `Rules.md` dependency boundaries and the relevant skills
   (`canvas-game-physics`, `sunlit-horizon-ui`, `non-repeating-quotes`).
3. **Run the build gate:**
   ```bash
   npm run build
   ```
   (`tsc -b && vite build`). It must exit with **zero TypeScript errors and zero build errors**.
   Warnings introduced by new code should also be fixed. If it fails, fix and re-run — never hand off a
   failing build, never bypass with `--noEmit` skips, `ts-ignore`, or deleted checks.
4. **Run the phase's own Verification criteria** from `Phasis.md` (manual or automated browser checks).
   Confirm no console errors, no regressions to earlier phases, and no zero-scroll violations on desktop
   at `1366x650`, `1280x720`, `1024x768`.
5. **Check scope discipline:** confirm no future-phase features crept in and no hidden files swallowed
   config (keep dotfiles like `.gitignore`, `.editorconfig` hidden/dot-prefixed).
6. **Report and stop.** Present the gate report and explicitly ask for user confirmation. Do **not**
   start the next phase in the same turn.

### 4. Gate report format
```markdown
## Phase N gate — <Phase name>

**Completed**
- task -> files changed

**Build**
- `npm run build` -> PASS (tsc -b + vite build, 0 errors)

**Verification (from Phasis.md)**
- [x] criterion 1 — evidence
- [x] criterion 2 — evidence

**Notes / risks**
- anything deferred or worth watching

**Awaiting your confirmation to start Phase N+1: <name>.**
```

### 5. Waiting for confirmation
- After reporting, end the turn with a clear request for confirmation (e.g. "Confirm to proceed to Phase 3").
- Do not begin the next phase until the user explicitly confirms (e.g. "yes", "proceed", "go phase 3").
- If the user gives feedback on a completed phase, address it, re-run `npm run build` and the relevant
  verification, and report again at the same gate.
- If the user explicitly changes the plan (skips a phase, reorders work), follow the user's instruction
  but still run the build gate and verification before calling the work complete.

## Anti-Patterns (do not do)

- Building multiple phases in one pass.
- Starting Phase N+1 at the end of a reply without waiting for the user's confirmation.
- Reporting completion without actually running `npm run build` (or while errors remain).
- Leaving `TODO`, stubbed handlers, or disabled checks in a phase's own scope to "finish later".
- Weakening the phase's verification criteria to make the gate pass.
- Silently renaming or hiding project docs; follow the actual plan file present in the repo.

## Verification Checklist

- [ ] Only the current phase's scope was implemented.
- [ ] `npm run build` exits 0 with zero errors (output noted in the report).
- [ ] Every Verification bullet for the phase has been checked with evidence.
- [ ] Earlier phases still work (no regressions; desktop zero-scroll preserved).
- [ ] No forbidden dependencies (no game engines, external audio, backend/API calls).
- [ ] Gate report presented and the turn ended waiting for explicit user confirmation.
