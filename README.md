# Tenacity Gravity

A motivational web app paired with a 2D obstacle-course ("obby") platformer. It turns gameplay
physics into a real-time metaphor for effort: an all-in jump into an "impossible" gap summons a
rising **Amber-Gold pillar** that lifts you to safety, while hitting a cactus or eagle (or holding
back) gives honest, encouraging feedback.

The product brief, rules, design system and architecture live in the project root:

- [`PRD.md`](./PRD.md) — product overview, audience, user journey, functional requirements
- [`Rules.md`](./Rules.md) — dependency boundaries and engineering rules
- [`Design.md`](./Design.md) — "Sunlit Horizon" visual design system
- [`Architecture.md`](./Architecture.md) — technical stack and application flow
- [`Phases.md`](./Phases.md) — phased implementation plan

## Status

**Phase 2 complete — Onboarding flow + live 60 fps gameplay on Sunrise Ridge**

- **Opening login / check-in:** a sunlit split layout asks only for the player's name, plus up to two optional triggers behind “what is causing you to get angry and lose confidence” — 12 presets (the original five struggles plus new ones) and a custom “Something else” option (60-character max). The original “How It Works” guide remains in the header
- **Gentle zero-gravity welcome:** after check-in, Markhor floats weightlessly over a hand-built highland valley — sun, drifting clouds, snow-capped mountain layers, saguaro cacti, swaying grass and wildflowers, soaring birds, floating leaves and pollen. Sweeping the pointer across the scene leaves a seamless cursor wake — a feathered 140px turbulent blur with spring-damped trailing coords, plus scene-sampled and golden-amber dust particles that scatter along the pointer velocity and settle smoothly back into sharp focus (touch: drag over Markhor); subtle parallax follows the pointer, and reduced-motion users get a still scene with the wake switched off. A frosted welcome card greets the player by name and weaves their triggers into the message
- **Saved profile, no password:** name and triggers are stored client-side (`tenacity-gravity:profile`), so returning visitors open straight onto the welcome stage; the top-right name chip on both welcome and game screens edits the check-in
- **Zero-scroll desktop onboarding:** login and welcome views fit within `100dvh` at tablet/desktop widths, while phones scroll the login form and pin the welcome card below the hero
- Fixed-timestep 60 Hz simulation (`dt = 1/60`, accumulator + step cap) with interpolated rendering and DPR-aware canvas sizing (capped at 3×)
- Markhor hero (the supplied `character.png`) with a variable-height jump (Space / W / ↑ / tap-and-hold the course / Jump button) and a low duck-slide (↓ / S / Lean button) that halves the top hitbox
- Special motion & running effects: Markhor is cut at load time into a five-layer rig — torso, two thighs and two shins/boots — driven by an analytic two-bone knee IK solver on a human-style run cycle. Each boot plants for a short stance, tracks the scrolling grass without skating, then folds into a knee-bent swing (heel kick), with a twice-per-stride body bob, forward torso lean, alternating-foot contact dust, toe-off puffs and grass flecks. Jumps flow out of the stride into a knee-drive rise, tucked apex and reaching fall, then absorb on touchdown with squash, a dust puff and shock ring; wind/speed streaks and a pulsing chest-emblem glow add atmosphere. Sliding adds low dust, amber sparks and trailing speed echoes. Decorative extras switch off under `prefers-reduced-motion`
- Hard → Relax → Hard cactus waves: clusters of 2–3 cacti (≈137 px tall / ≈104 px short on desktop) spaced 420–560 px apart, separated by 1000–1340 px of clear grass
- Incoming eagles with a 0.6 s right-edge warning pill, flying ~55–75 px above the grass with the supplied `Obstacle.png` (copied to `public/assets/obstacle.png`) trimmed of its transparent padding and drawn exactly as supplied (unrotated, unmirrored); encounters only start when a full plain-grass pass plus landing room fits between cactus clusters
- The eagle is a lethal hazard for any Markhor whose body box overlaps the eagle sprite box: running into it or landing on its back hits, a grounded lean ducks the 52 px hitbox under its belly for a clean **DODGED!**, and a well-timed jump clears its ~135–150 px upper edge at the cost of precise timing
- Touching a cactus or an eagle triggers an impact shake, particle burst, a non-repeating reflection quote and a smooth reset for an immediate retry
- Frosted HUD with live ridge progress (250 m stretch, ARIA progressbar), the player's name in the top-right corner, Back to welcome, Mute, and persistent mute preference
- Reduced-motion support (ambient drift off, softer shake) and clean input hygiene (deduplicated sources, released on blur / tab hide)
- Sprites (`public/assets/character.png`, `public/assets/obstacle.png`) with procedural vector fallbacks if assets fail to load
- Phase 1 landing experience retained: `100dvh` zero-scroll landing, struggle check-in, accessible "How It Works" modal, persistent mute preference

Next up: Phase 3 — Impossible Gaps & Rising Pillar Rescue.

## Tech stack

- React 18 + TypeScript (strict)
- Vite 7
- Tailwind CSS 3 (design tokens in `tailwind.config.ts`)
- Framer Motion (screen transitions, modals, micro-interactions)
- No backend, no external audio assets, no game engines — everything runs client-side

## Getting started

Requires Node.js `>= 20.19`.

```bash
npm install
npm run dev        # start dev server at http://localhost:5173
npm run build      # type-check (tsc -b) and build production bundle to dist/
npm run preview    # preview the production build at http://localhost:4173
npm run typecheck  # type-check only
```

## How to play

### First run

1. Enter your name, then optionally pick up to two things making you angry or shaking your confidence — 12 preset triggers or your own via **Something else**.
2. Press **Take the Leap** to float into the zero-gravity welcome stage. Move across the scene to stir a soft particle wake under your pointer (on touch, press and drag over Markhor).
3. Press **Let’s rise** to start the run on Sunrise Ridge. Your name stays in the top-right corner; use the name chip or Back to return to the welcome stage and edit your check-in.

### Controls

| Action | Keyboard | Touch / mouse |
| :--- | :--- | :--- |
| Jump (hold longer = higher) | `Space`, `W`, `↑` | Hold the **Jump** button, or tap-and-hold anywhere on the course |
| Lean low under an eagle | `↓`, `S` | Hold the **Lean** button |

- Leap over each cactus cluster; the clear grass between clusters is the moment to breathe and line up the next jump.
- Eagles only appear over the clear grass between clusters. When the amber **EAGLE** warning appears at the right edge, either hold **Lean** before it reaches you (it passes overhead for a **DODGED!**) or jump so you are above its back when you cross. Touching it on the ground or in the air ends the run.
- Any hit freezes the run briefly with an impact shake and shows a reflection quote for ~4.6 s while the ridge resets for an immediate retry. Quotes come from a shuffle bag, so none repeats back-to-back and the bag is not reset by checkpoints.
- All tuning lives in `src/game/LevelData.ts` (`WORLD`, `HERO`, `HERO_HITBOX`, `CACTUS_PACING`, `EAGLE_HAZARD`, `computeMetrics`). A full held jump crests high enough to clear the highest eagle with a ~0.25 s window, while leaning always ducks under its belly; the eagle encounter planner keeps 320 px of plain grass ahead for the pass.

## Project structure

```text
├── public/
│   ├── assets/
│   │   ├── obstacle.png          # Supplied Obstacle.png eagle; transparent padding trimmed at draw time
│   │   └── character.png         # Hero sprite (the supplied character.png; 5 rig layers are cut at load time)
│   ├── apple-touch-icon.png
│   ├── favicon.png
│   └── logo.png
├── src/
│   ├── components/
│   │   ├── CheckInForm.tsx        # Name + up to 2 trigger chips (12 presets or custom) with validation
│   │   ├── Header.tsx             # Brand, name chip, How It Works trigger, mute toggle
│   │   ├── HowItWorksModal.tsx    # Accessible "How It Works" dialog
│   │   ├── LoginPage.tsx          # Sunlit split-screen login / check-in view
│   │   ├── LogoMark.tsx           # Goat mascot brand mark
│   │   ├── ProfileChip.tsx        # Top-right player name + avatar chip
│   │   ├── QuoteBanner.tsx        # Auto-hiding reflection quote card shown after a hit
│   │   ├── WelcomePage.tsx        # Post-login welcome card over the zero-gravity stage
│   │   ├── ZeroGravityScene.tsx   # Hand-built highland scene, Markhor float + feathered particle wake
│   │   ├── ZeroGravityScene.css   # Scene animations, responsive layout and reduced-motion rules
│   │   └── icons.tsx              # Shared inline SVG icon set
│   ├── data/
│   │   ├── quotes.ts              # 22 pillar + 24 reflection quotes with module-level shuffle bags
│   │   └── triggers.ts            # Trigger presets, "Something else" id, limits and copy helpers
│   ├── game/
│   │   ├── Entities.ts           # Player, cactus, eagle, particle, HUD and render-state contracts
│   │   ├── GameCanvas.tsx        # 100dvh stage, fixed-step loop, input handling, frosted HUD, hold controls
│   │   ├── GameEngine.ts         # Simulation: run, jump/lean, cactus waves, eagles, hits, resets, HUD callbacks
│   │   ├── LevelData.ts          # Tuning constants, responsive scene metrics, cactus wave planner
│   │   ├── Physics.ts            # Fixed-step constants and motion / overlap / easing helpers
│   │   └── Renderer.ts           # Parallax Sunlit Horizon scene, hero leg rig + motion effects, sprites, vector fallbacks, particles, shake
│   ├── hooks/
│   │   └── useMutePreference.ts  # Persistent sound preference
│   ├── lib/
│   │   ├── profile.ts            # Sanitize and load/save the player's onboarding profile
│   │   ├── shuffleBag.ts         # Fisher-Yates shuffle bag with a no-repeat cycle boundary guard
│   │   └── storage.ts            # Guarded, namespaced localStorage helpers
│   ├── types/
│   │   └── index.ts              # Shared view, trigger and profile types
│   ├── App.tsx                   # Login → Welcome → Game flow with saved profile
│   ├── index.css                 # Tailwind layers + base styles
│   └── main.tsx                  # React entry point
├── index.html
├── tailwind.config.ts
├── postcss.config.js
├── vite.config.ts
├── tsconfig.json / tsconfig.app.json / tsconfig.node.json
├── .editorconfig
└── .gitignore
```

## Design tokens (quick reference)

| Token | Value | Usage |
| :--- | :--- | :--- |
| `cloud` | `#F8FAFC` | Primary background |
| `mist` | `#EEF2FF` | Secondary horizon surface |
| `brand` / `brand-hover` | `#4F46E5` / `#4338CA` | Primary CTA, player accent |
| `reward` / `reward-bright` / `reward-pale` | `#F59E0B` / `#FBBF24` / `#FDE68A` | Rising pillars, effort glow, active chips |
| `hazard` | `#F43F5E` | Birds and energetic warnings |
| `ink` / `ink-muted` | `#0F172A` / `#475569` | Primary / secondary text |
| `line` | `#E2E8F0` | Borders and dividers |
