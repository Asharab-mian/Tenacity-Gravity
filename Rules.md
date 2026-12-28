caution.

---

### 3. `Rules.md` (AI Development Boundaries & Coding Standards)

```markdown
# AI Development Rules & Boundaries: Tenacity Gravity

## 1. Library & Dependency Boundaries
- **DO USE:** React, TypeScript, Tailwind CSS, Framer Motion (for UI modals/banners only), and native HTML5 Canvas + Web Audio API.
- **DO NOT USE:** Heavy external 3D/2D game engines (no Unity WebGL, Three.js, Matter.js, or Box2D) that bloat bundle size or obscure custom effort-detection physics.
- **DO NOT USE:** External audio file URLs or third-party sound CDNs that may break or fail CORS checks. Generate all sounds procedurally via Web Audio API.
- **DO NOT USE:** Backend authentication, databases, or external API calls for core gameplay—the entire game must run 100% client-side with zero latency.

## 2. Game Loop & Performance Rules
- **Decouple Physics from React State:** Never store player `x`, `y`, `vx`, or `vy` inside React `useState`. Run the physics loop inside `GameEngine.ts` using `requestAnimationFrame` and emit lightweight callbacks to React *only* when discrete events occur (e.g., `onPillarTriggered`, `onBirdHit`, `onCheckpointReached`, `onLevelComplete`).
- **Fixed Timestep:** Clamp frame delta time (`Math.min(dt, 0.05)`) so switching browser tabs never causes the player to tunnel through platforms.
- **Zero-Scroll Constraint:** On desktop (`>= 768px`), the Login, Welcome and Game Canvas screens must fit cleanly within `100dvh` (`overflow-hidden`) with no vertical scrollbars.

## 3. Core Mechanic Integrity Rules
- **Never Soft-Lock the Player:** Every `impossible` gap must have a wide, forgiving trigger bounding box below the gap so a full-effort jump (`effort >= 0.85`) is *guaranteed* to summon the Rising Pillar.
- **No Repeated Quotes:** Always use a Fisher-Yates shuffle queue for both quote arrays. Never pick quotes with raw `Math.random()` alone, which can repeat back-to-back.
- **Responsive Canvas Scaling:** Handle `window.devicePixelRatio` cleanly so vector shapes and text on the canvas remain razor-sharp on Retina/high-DPI screens.

## 4. Error Handling & Edge Cases
- **AudioContext Autoplay Policy:** Initialize or resume `AudioContext` only after the first user click/keypress (e.g., clicking *"Take the Leap →"*) and wrap audio calls in safe `try/catch` blocks.
- **Input Stickiness Prevention:** Clear all active movement keys on `window.blur` so the character never keeps running endlessly if the user switches tabs.