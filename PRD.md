# Project Requirements Document (PRD): Tenacity Gravity

## 1. Product Overview
**Tenacity Gravity** is a motivational web application paired with a 2D Mario/Roblox-style obstacle course ("obby") platformer. The app helps students and learners overcome frustration, self-doubt, and mental blocks by turning gameplay physics into a real-time metaphor for effort: giving your absolute best on an "impossible" gap summons a rising pillar that lifts you to safety, while holding back or carelessly hitting obstacles triggers honest, encouraging feedback.

## 2. Target Audience
- **Primary Users:** Students (middle school, high school, university) feeling overwhelmed by difficult subjects, exams, or steep learning curves.
- **Secondary Users:** Casual web gamers and self-learners looking for an encouraging, uplifting micro-game break.

## 3. Core User Journey
1. **Zero-Scroll Login / Check-In & Gentle Welcome:** The user lands on a single-screen login page, enters their name, and optionally picks up to two things currently making them angry or shaking their confidence (12 presets including *Tough Exams*, *Hard Topics*, *Self-Doubt*, *Just Exploring*, plus a custom “Something else” entry, max 60 characters). After clicking **"Take the Leap →"**, they are welcomed by name onto a zero-gravity highland stage where Markhor floats, and continue with **"Let’s rise"**. No password or account is required; the profile is saved locally so returning visitors land straight on the welcome stage.
2. **Interactive Obby Gameplay:** The user runs and jumps across floating platforms, dodges moving hazards (such as incoming eagles), and encounters specially designed **Impossible Gaps**.
3. **Effort-Based Outcomes:**
   - **Full-Effort Attempt on an Impossible Gap:** When the user charges/executes a full-power jump across an impossible gap and falls, a glowing **Rising Pillar** emerges beneath them, lifting them safely onto the next platform while displaying a non-repeating motivational message praising their full effort.
   - **Obstacle Collision or Half-Hearted Jump:** If the user touches a cactus or eagle, or falls due to a weak/hesitant jump, they reset to the last checkpoint with a reflective, non-repeating reminder that assuming failure before trying holds them back.
4. **Victory & Reflection:** Upon completing the course, the user sees a personalized victory summary referencing their initial check-in struggle, total pillars summoned, and unlocked quotes.

## 4. Functional Requirements
- **FR-01 Login & Trigger Check-In:** Name-only login (required, max 24 characters, no password) plus an optional trigger picker for “what is causing you to get angry and lose confidence”: 12 preset chips + 1 custom text input (max 60 characters). A custom trigger counts as one selection, and no more than 2 triggers can be selected at once. The chosen name and triggers persist locally and are shown top-right during the welcome stage and gameplay.
- **FR-02 Platformer Physics Engine:** Fixed-timestep 60fps 2D physics supporting horizontal movement, variable-height jump charging (effort meter), gravity, and solid platform collision.
- **FR-03 Impossible Gap & Effort Detection:** Specific wide gaps tagged as `impossible`. System evaluates jump charge (`>= 85%` effort) and forward velocity (`> 0`) at takeoff.
- **FR-04 Rising Pillar Rescue:** On qualifying full-effort falls inside an `impossible` gap zone, spawn an animated rising pillar beneath the player's X-coordinate that smoothly elevates the player to the target ledge height.
- **FR-05 Moving Hazards (Eagles):** The supplied `Obstacle.png` eagle sweeps in over clear grass (with a right-edge warning) at a low hovering clearance. Box contact with the Markhor is lethal; a grounded lean ducks under it for a dodge, and a well-timed jump can clear its back. Touching it triggers a soft reset.
- **FR-06 Non-Repeating Quote Engine:** Two separate shuffle-bag pools (20+ quotes each) for *Rising Pillar (Full Effort)* and *Collision / Under-Effort*. No quote repeats until the entire pool has been shown.
- **FR-07 Controls & Accessibility:** Full keyboard support (`WASD` / `Arrow Keys` + `Space`) and responsive on-screen touch controls (`Left`, `Right`, `Hold to Jump`) for mobile/tablet devices.
- **FR-08 Synthesized Audio:** Built-in Web Audio API sound effects (jump whoosh, charge hum, pillar rise chord, soft collision thud, victory chime) with a persistent header mute toggle.
- **FR-09 Progress HUD & Quotes Vault:** Top HUD showing stage progress %, pillars summoned, and current streak, plus a pause drawer listing all quotes unlocked during the session.