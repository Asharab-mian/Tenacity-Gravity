---
name: canvas-game-physics
description: Enforce the fixed-timestep (dt = 1/60s) HTML5 Canvas game loop decoupled from React state, devicePixelRatio retina scaling, >= 85% jump-effort detection for Rising Pillars, and window.blur input clearing for Tenacity Gravity.
---

# Canvas Game Physics

Use this skill whenever you touch the playable game: `GameEngine.ts`, `Physics.ts`, `Renderer.ts`,
`GameCanvas.tsx`, `Entities.ts`, `LevelData.ts`, or any input / camera / collision code.

This encodes the non-negotiable rules from `Rules.md`, `PRD.md` (FR-02, FR-03, FR-04, FR-05) and
`Phasis.md` Phases 2–4.

## Hard Rules

### 1. Fixed timestep — `dt = 1/60s`
- Run the simulation in a `requestAnimationFrame` loop with an accumulator.
- Clamp frame delta: `Math.min(rawDeltaSeconds, 0.05)` so switching tabs never tunnels the player.
- Step physics in fixed `1/60` increments; cap steps per frame (e.g. max 5) to avoid a spiral of death.
- Stop the rAF loop on pause / unmount / `document.hidden`.

```ts
const FIXED_DT = 1 / 60;
const MAX_FRAME_DELTA = 0.05; // seconds
const MAX_STEPS_PER_FRAME = 5;

let accumulator = 0;
let lastTime = performance.now();

function frame(now: number) {
  const rawDelta = (now - lastTime) / 1000;
  lastTime = now;
  accumulator += Math.min(rawDelta, MAX_FRAME_DELTA);

  let steps = 0;
  while (accumulator >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
    engine.step(FIXED_DT);
    accumulator -= FIXED_DT;
    steps += 1;
  }
  if (steps === MAX_STEPS_PER_FRAME) accumulator = 0; // drop backlog

  renderer.render(engine.state, accumulator / FIXED_DT);
  rafId = requestAnimationFrame(frame);
}
```

### 2. Decouple physics from React state
- **Never** store `x`, `y`, `vx`, `vy`, `effort`, camera, particles or pillars in React `useState` / `useReducer`.
- All mutable simulation state lives in the engine (class field or mutable object owned by `GameEngine.ts`).
- React talks to the engine only through:
  - **Commands in:** `start()`, `stop()`, `setInput(key, pressed)`, `reset()`, `pause()`, `resume()`.
  - **Discrete events out:** `onPillarTriggered`, `onBirdHit`, `onCheckpointReached`, `onReflectionTriggered`, `onLevelComplete` (plus optional throttled HUD snapshots only if needed — never per-frame `setState`).
- Keep the canvas React component a thin host: mount/unmount, resize observation, and event wiring.

### 3. devicePixelRatio retina scaling
- Size the bitmap by `devicePixelRatio`; keep CSS size from layout.
- Re-run on resize (`ResizeObserver`) and when DPR changes (moving between monitors / zooming).

```ts
const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
const rect = canvas.getBoundingClientRect();
canvas.width = Math.round(rect.width * dpr);
canvas.height = Math.round(rect.height * dpr);
canvas.style.width = `${rect.width}px`;
canvas.style.height = `${rect.height}px`;
ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
ctx.imageSmoothingEnabled = true;
```

- All render math uses CSS pixels after `setTransform`; never multiply draw coordinates by DPR by hand.

### 4. Charge-jump effort + `>= 85%` Rising Pillar detection
- Holding Jump charges effort `0 -> 1` over a fixed charge duration; releasing launches the jump
  (height + forward boost scale with effort).
- At takeoff, record `lastJumpEffort` and takeoff `vx`.
- **Effort threshold:** `EFFORT_THRESHOLD = 0.85`. A rescue qualifies when **all** hold:
  1. The fall happens inside an `impossible` gap trigger zone, and
  2. `lastJumpEffort >= 0.85`, and
  3. Forward velocity at takeoff `vx > 0`.
- Impossible gaps must be physically wider than the maximum possible jump at 100% effort.
- **Never soft-lock:** every impossible gap has a wide, forgiving trigger bounding box below it, so a
  full-effort fall is *guaranteed* to summon the pillar.
- Rescue sequence: freeze horizontal fall -> spawn golden upward particles -> animate an
  Amber-Gold pillar beneath the player's X up to the far ledge top -> place the player safely on the
  ledge -> fire `onPillarTriggered` (HUD counter +1, request a Full-Effort quote).
- **Under-effort fall** (`lastJumpEffort < 0.85`) in a gap behaves like a hazard: camera shake,
  reset to last checkpoint, fire `onReflectionTriggered`.
- Bird collision: soft reset to active checkpoint, camera shake, fire `onReflectionTriggered`.
- There is no "half rescue" — never nudge or auto-save a low-effort jump.

### 5. Input hygiene
- Clear **all** active keys on `window.blur` (and `visibilitychange` when hidden) so the character never
  runs or charges forever after a tab switch.
- Support keyboard `WASD` / Arrow Keys + `Space` and pointer/touch `Left`, `Right`, `Hold to Jump`.
- `preventDefault()` on game keys (especially Space) to stop page scrolling; ignore key repeat for edge-triggered actions.
- Remove every listener, observer and rAF handle on unmount (`useEffect` cleanup).
- Use `pointerdown/pointerup/pointercancel/pointerleave` for touch buttons, and `touch-action: none` on the canvas / controls.

```ts
function clearInputs() {
  input.left = false;
  input.right = false;
  input.jumpHeld = false;
  if (input.jumpCharging) input.cancelCharge();
}

window.addEventListener('blur', clearInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    engine.pause();
    clearInputs();
  }
});
// cleanup removes both listeners and cancels rAF
```

### 6. Pause / reset / checkpoints
- Reset clears velocities, particles, transient input, pillar animation, and respawns at the active checkpoint without recreating listeners.
- Falling below the world kill-plane triggers the same evaluation as gap logic (rescue vs. reset).
- On reset to checkpoint, if a pillar was mid-rise, finish or cancel it deterministically — never leave a dangling animation or double-trigger an event.

## Anti-Patterns (do not do)

- `useState` for player position, velocity, camera or frame counters.
- Variable `dt` directly from rAF for collisions, or unclamped `dt`.
- Physics libraries / game engines (Matter.js, Box2D, Three.js, Unity WebGL) — custom physics only.
- Drawing in logical pixels without DPR scaling, or blurry stretched canvas via CSS only.
- Triggering the pillar on `effort > 0.8` or without the impossible-gap zone / forward-velocity check.
- Losing keyup events on tab switch and leaving a key stuck.
- Calling `setState` from inside the step loop or between frames.

## Verification Checklist

- [ ] `GameEngine` owns all physics state; React re-renders only on discrete callbacks.
- [ ] Loop uses accumulator with `FIXED_DT = 1/60` and `Math.min(delta, 0.05)` clamp.
- [ ] Canvas stays razor-sharp at DPR 1, 2 and 3 and after window resize.
- [ ] Full-effort (`>= 0.85`) forward fall into an impossible gap ALWAYS summons the pillar and lands on the far ledge.
- [ ] Half-hearted (`< 0.85`) fall resets to checkpoint with reflection feedback; no pillar.
- [ ] Bird hit resets to checkpoint without breaking camera tracking.
- [ ] Tab switch (`blur`) clears held input and pauses cleanly; returning does not tunnel through platforms.
- [ ] Unmount cleans up rAF, listeners and ResizeObserver with zero console errors.
- [ ] `npm run build` passes with zero errors.
