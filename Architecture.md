# System Architecture: Tenacity Gravity

## 1. Technical Stack
- **Frontend Framework:** React 18+ with TypeScript (`.tsx`) for strict state and physics typing.
- **Styling & Layout:** Tailwind CSS for responsive zero-scroll UI, glassmorphism HUD overlays, and design tokens.
- **UI Transitions:** Framer Motion for smooth screen transitions, check-in card selection states, and floating motivational toast banners.
- **Game Engine & Rendering:** HTML5 `<canvas>` running a custom fixed-timestep (`dt = 1/60s`) 2D physics loop managed inside a dedicated TypeScript engine module (decoupled from React re-renders for locked 60fps performance).
- **Audio Engine:** Native browser Web Audio API synthesizer (`audioEngine.ts`)—zero external `.mp3`/`.wav` file dependencies.
- **State Persistence:** `localStorage` for the onboarding profile (`tenacity-gravity:profile`), mute preferences, personal best runs, and unlocked motivational quotes.

## 2. Application Flow
```text
[Login / Check-In (name required, up to 2 optional triggers)]
       │  (Name + preset or custom triggers; clicks "Take the Leap →")
       ▼
[Zero-Gravity Welcome Stage]  ◄───►  [Edit check-in via name chip / Change check-in]
       │  (Markhor floats above a highland valley; hover/drag to blur locally)
       │  (Clicks "Let’s rise" — or opens directly here when a saved profile exists)
       ▼
[Game Container & HUD] ◄───► [Pause / Quotes Vault Drawer]
       │
       ├──► [60fps Canvas Engine]
       │       ├── Standard Jump / Platform Landing ──► Continue Run
       │       ├── Full-Effort Jump into Impossible Gap ──► [Trigger Rising Pillar] + [Show Effort Quote]
       │       └── Eagle / Cactus Collision or Low-Effort Fall ──► [Checkpoint Reset] + [Show Reflection Quote]
       │
       ▼  (Reaches Final Flag/Portal)
[Victory & Reflection Screen] ──► (Play Again / New Check-In)