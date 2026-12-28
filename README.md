# Tenacity Gravity

> **"Defy the Drop. Rise Through Effort."**  
> An interactive 2D motivational platformer and student cheer-up web application where every setback teaches resilience—and taking a leap across impossible odds summons new ground to lift you forward.

---

## What It Does

**Tenacity Gravity** turns gameplay physics into an uplifting metaphor for students dealing with tough exams, difficult topics, and self-doubt:

- **Zero-Scroll Student Check-In:** Opens with a calm, distraction-free welcome screen featuring an interactive particle-displacement cursor wake where students can check in with what feels "impossible" right now before starting their run.
- **Athletic 2D + 3D-Styled Simulation:** Guide a 3D-shaded **Markhor** hero across a layered 2D mountain landscape—jumping over paced cactus waves and executing fluid aerodynamic power-leans to dodge low-swooping eagles.
- **The "Impossible Gap" & Rising Block Rescue:** Encounter wide canyon gaps that cannot be cleared by a normal jump. When you take the leap with full effort anyway, a glowing **Warm Amber-Gold** ground block rises from the abyss beneath you, joining flush with the terrain so you keep moving forward.
- **Smoke-Gathering Sky Cloud Quotes:** Every leap rescue and obstacle reset gathers swirling mist high in the sky into a volumetric cumulus cloud displaying a non-repeating motivational message—keeping the ground and gameplay completely unobstructed.
- **1000m Four-Season Journey:** Progress through four distinct `250m` seasonal stages (**Spring Ridge**, **Golden Summer**, **Amber Autumn**, and **Winter Summit**) with smooth atmospheric color and particle transitions.
- **Cinematic Spectator Finale (`1000m`):** Crossing `1000m` transitions into an autopilot spectator camera where the Markhor sprints across the summit, leaps one final victory cactus, and gazes up into radiant golden sunbeams while editorial student-motivation captions scroll from top to bottom and dissolve like blowing sand.

---

## Tech Stack, APIs & Development Tools

Tenacity Gravity is engineered to run **100% client-side in the browser with zero external paid API keys required**.

### Core Application Stack
- **Frontend Framework:** React 18+ & TypeScript
- **Styling & UI:** Tailwind CSS (*Sunlit Horizon* design tokens) & Framer Motion
- **Game Engine:** Custom fixed-timestep (`60fps`) HTML5 `<canvas>` physics and rendering engine
- **Typography:** Google Fonts (`Plus Jakarta Sans`, `Inter`, and `Cormorant Garamond`)

### Built-In Browser Web APIs (Zero API Keys Required)
- **HTML5 Canvas 2D Context API (`CanvasRenderingContext2D`):** Renders parallax mountains, 3D-shaded foreground sprites, dynamic shadows, and weather/sand particle systems.
- **`requestAnimationFrame` & Performance Timing API:** Drives deterministic delta-time physics across varying display refresh rates.
- **Web Audio API (`AudioContext`):** Synthesizes procedural sound effects (jump whooshes, rising pillar chords, wind gusts, and victory harmonies) directly in code without external audio files.
- **Keyboard & Pointer/Touch Events API:** Supports both desktop controls (`Space`/`W`/`Up` to Jump, `S`/`Down` to Lean) and responsive mobile/tablet touch buttons.
- **ResizeObserver & `devicePixelRatio` API:** Ensures sharp rendering across standard and Retina/high-DPI screens.
- **Web Storage API (`localStorage`):** Persists audio mute settings and unlocked quote progress locally.

### Agentic Build Workflow & MCP Connectors
- **IDEs & AI Agents:** Built phase-by-phase using **Google Antigravity** and **OpenCode** guided by modular project skills (`sunlit-horizon-ui`, `animation-director`, `canvas-game-physics`, `non-repeating-quotes`, `phase-gate-verifier`).
- **MCP Connectors Used During Development:**
  - **Filesystem MCP:** Spec-driven code generation (`PRD.md`, `Architecture.md`, `Design.md`, `Rules.md`, `Phases.md`).
  - **Playwright MCP:** Automated headless browser testing and visual verification.
  - **Sequential Thinking MCP:** Step-by-step physics and collision edge-case reasoning.
  - **GitHub MCP:** Repository management and version control.

---

## Engineering Challenges & How They Were Solved

| Challenge Faced | Root Cause | Solution Implemented |
| :--- | :--- | :--- |
| **Stiff Jump & Unfair Cactus Collisions** | Uncalibrated gravity and oversized cactus sprites made consecutive jumps feel sluggish or unfair. | Locked in exact physics constants (`GRAVITY = 1950`, `JUMP_VELOCITY = -720`, `120ms` jump buffering) paired with forgiving centered hitboxes and Hard -> Relax -> Hard wave pacing. |
| **Tilted Eagle Sprite Flight Angle** | The raw eagle artwork was oriented diagonally, making horizontal flight look unnatural. | Applied a centered canvas rotation transform (`ctx.rotate`) combined with sinusoidal soaring motion, wing-beat flex, and shedding feather particles. |
| **Hard Circular Cursor Border on Landing** | Using a CSS `backdrop-filter` circle created a harsh magnifying-glass edge over the hero artwork. | Replaced the bordered div with a `pointer-events: none` spring-damped particle wake and soft radial feathering that elastically recovers as the cursor moves away. |
| **Bottom Elimination Boxes Blocking Terrain** | Standard bottom toast alerts overlapped the grass strip and on-screen touch controls during resets. | Moved all motivational and reset messages into an upper-sky smoke-gathering cumulus cloud formation safely above the Markhor's jump apex. |
| **Reversed Multi-Line Finale Captions on Canvas** | Manual `y`-offset calculations inside the HTML5 canvas text loop stacked wrapped lines in reverse order. | Offloaded finale typography from `<canvas>` to a clean HTML/CSS `Cormorant Garamond` overlay with smooth top-to-bottom animation while keeping sand-dissolve particles on the canvas. |

---

## Step-by-Step Installation


### Prerequisites

• Node.js (v18.0.0 or higher)
• npm (bundled with Node.js) or npx

### Step 1: Clone the Repository
git clone https://github.com
cd Tenacity-Gravity

### Step 2: Install Dependencies
npm install

### Step 3: Run the Development Server
npm run devOpen http://localhost:5173 in your browser to launch the application.

### Step 4: Build & Preview for Production
npm run build
npx vite preview
Controls & Testing Shortcuts


## Action	Desktop Keyboard	Mobile / Touch
### Jump / Leap
	Space, W, or Up Arrow	Tap / Hold Jump button (bottom right)
### Lean / Duck (Dodge Eagles)
	S or Down Arrow	Hold Lean button (bottom left)
### Preview 1000m Finale
	9 (Developer shortcut)	Tap Preview 1000m in top HUD


## License
This project is open source and available for educational and motivational use.
