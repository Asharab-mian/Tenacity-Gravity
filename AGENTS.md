### Available Project & Workflow Skills — Routing & Reporting Protocol

You have access to the following installed skills in this workspace. To keep token usage minimal, **only read the full `SKILL.md` for the skill(s) directly required by my current request**—do not open unrelated `SKILL.md` files.

#### 1. Core TenacityGravity Project Skills (`.agent/skills/`)
* **`sunlit-horizon-ui`**: Controls the Sunlit Horizon visual design system (Electric Indigo `#4F46E5`, Warm Amber-Gold `#F59E0B`, Cloud Sky-White `#F8FAFC`), zero-scroll landing layout, frustration check-in UI, and Tailwind/Framer Motion styling. *Load whenever editing UI, layout, colors, or components.*
* **`animation-director`**: Directs character motion, sprite animations, squash-and-stretch physics feel, particle bursts, camera shake, and smooth UI/canvas transitions. *Load whenever creating or polishing animations, Markhor/eagle motion, or visual feedback.*
* **`canvas-game-physics`**: Governs the 2D HTML5 Canvas game loop, delta-time movement, Markhor jump/lean/duck physics, rising pillar mechanics, paced cactus waves, and hitbox collision math. *Load whenever writing or debugging gameplay logic, physics constants, or collision detection.*
* **`non-repeating-quotes`**: Manages the dynamic motivational and reflection message pool so players never see repeated quotes consecutively when making full-effort leaps or bumping into obstacles. *Load whenever touching quote selection, pillar messages, or failure reflection prompts.*
* **`phase-gate-verifier`**: Audits completed features against `PRD.md`, `Architecture.md`, `Rules.md`, `Phases.md`, and `Design.md` before closing a task or moving to the next build phase. *Load at the end of every implementation task or phase check.*

#### 2. Superpowers & Workflow Skills (Global / `.opencode/skills/`)
* **`brainstorming`**: Explores requirements, edge cases, and design options before writing code for a new feature.
* **`writing-plans` / `executing-plans`**: Breaks complex features into step-by-step tasks and executes them sequentially with checkpoints.
* **`dispatching-parallel-agents` / `subagent-driven-development`**: Splits independent tasks across parallel subagents for faster execution.
* **`test-driven-development` / `systematic-debugging` / `verification-before-completion`**: Enforces writing tests first, isolating root causes before patching bugs, and proving fixes work before finishing.
* **`requesting-code-review` / `receiving-code-review` / `using-git-worktrees` / `finishing-a-development-branch`**: Handles clean git branch isolation, structured code reviews, and safe merges.

---

### Mandatory Response Rules for Every Turn
1. **Always Declare Active Skills First:** At the very top of every response (and inside any prompt you suggest to me), include a one-line header listing the exact skill(s) you loaded for that task (or `None` if purely conversational), formatted like:
   `**Active Skills:** \`animation-director\`, \`canvas-game-physics\``
2. **Token Discipline:** Never read all `SKILL.md` files at once. Match my request against the descriptions above and open only the 1–3 relevant skills.
3. **Suggest Next-Step Prompts with Skill Tags:** Whenever you recommend a next prompt for me to run, explicitly include the target skill name(s) in that prompt so it triggers cleanly on the next turn.