---
name: sunlit-horizon-ui
description: Enforce the Sunlit Horizon visual system (#4F46E5 Electric Indigo, #F59E0B Warm Amber-Gold, #F8FAFC Cloud Sky-White, #0F172A Deep Slate), Plus Jakarta Sans + Inter typography, and a zero-scroll 100dvh desktop layout for Tenacity Gravity.
---

# Sunlit Horizon UI

Use this skill for any UI, styling, layout or visual-asset work in Tenacity Gravity — landing screens,
HUD overlays, quote banners, modals, buttons, canvas art direction and responsive behavior.

Source of truth: `Design.md` (palette, typography, component styling) and `Rules.md` (zero-scroll
constraint). Tokens already exist in `tailwind.config.ts`; extend them there rather than hardcoding.

## Hard Rules

### 1. Palette — exact values only

| Role | Token | Hex |
| :--- | :--- | :--- |
| Background primary | `cloud` | `#F8FAFC` |
| Background secondary | `mist` | `#EEF2FF` |
| Primary brand / CTA | `brand` | `#4F46E5` Electric Indigo |
| Primary hover / active border | `brand-hover` | `#4338CA` Deep Indigo |
| Reward / effort accent (pillars, active chips, effort glow) | `reward` | `#F59E0B` Warm Amber-Gold |
| Reward highlight (pillar core, victory badge) | `reward-bright` | `#FBBF24` Sunburst Yellow |
| Pillar gradient light end | `reward-pale` | `#FDE68A` Light Gold |
| Hazard / bird accent | `hazard` | `#F43F5E` Coral Crimson |
| Text primary | `ink` | `#0F172A` Deep Slate |
| Text secondary | `ink-muted` | `#475569` Muted Slate |
| Borders / dividers | `line` | `#E2E8F0` Crisp Mist Border |

- Never introduce a dark "punishing game" theme, neon gradients, or off-brand colors.
- Use Tailwind semantic tokens (`bg-brand`, `text-reward`, `border-line`, `text-ink-muted`, etc.).
  If a translucent variant is required, derive it from the token (e.g. `bg-reward/15`).
- Coral Crimson is an energetic hazard indicator — never harsh, never used for punishment copy.

### 2. Typography — Plus Jakarta Sans + Inter only
- Headings & display: **Plus Jakarta Sans** (`font-display`), weights 700 / 800, tight tracking
  `-0.02em` on hero/section titles; quote text uses weight 600 SemiBold.
- Body & UI: **Inter** (`font-sans`), weights 400 / 500 / 600.
- HUD counters and progress percentages: `tabular-nums` (`font-variant-numeric: tabular-nums`) so
  numbers never jitter while counting up.
- Both fonts are loaded once in `index.html` via Google Fonts (`Plus Jakarta Sans 600;700;800` and
  `Inter 400;500;600;700`). Do not add a third typeface.

Type scale (from `Design.md`):
- Hero headline: `clamp(2.25rem, 4vw, 3.5rem)` / line-height `1.1` / ExtraBold (see `.landing-title` for the viewport-aware variant)
- Section & modal titles: `1.5rem` (24px) / `1.25` / Bold
- Floating motivational quote: `1.125rem` (18px) / `1.4` / SemiBold
- Body & check-in prompts: `1rem` (16px) / `1.5` / Regular
- HUD labels & badges: `0.8125rem` (13px) / UPPERCASE / letter-spacing `0.05em` / SemiBold

### 3. Zero-scroll `100dvh` layout (desktop `>= 768px`)
- The landing page and the game screen MUST fit in `100dvh` with no vertical scrollbar on desktop:
  root uses `min-h-dvh ... md:h-dvh md:overflow-hidden` (plus `overflow-x-clip` to contain decorations).
- Mobile (`< 768px`) may scroll naturally; never clip content on mobile.
- Prefer viewport-aware sizing over fixed pixel heights:
  - `clamp(min, min(4vw, 7.4vh), max)` for hero sizing (`.landing-title`)
  - `h-[clamp(340px,57vh,530px)]` for fixed-aspect art
  - `compact` screen (`(min-width:768px) and (max-height:750px)`) and `tiny` (`... max-height:620px`)
    variants for tighter spacing on short laptops.
- **Always re-verify** zero-scroll at `1366x650`, `1280x720`, `1024x768` and `1440x900` after layout changes.
  Measure real content bottom (ignore clipped decorative SVG overflow): header + main + visible CTA must fit.

### 4. Signature component styling
- Cards & modals: `rounded-2xl` (16px), `1px solid #E2E8F0` (`border-line`), soft shadow
  `shadow-card` = `0 10px 25px -5px rgba(15, 23, 42, 0.06)`; white / frosted surfaces
  (`bg-white/90 backdrop-blur-md`) over the sunlit backdrop.
- Primary CTA: `bg-brand` -> hover `bg-brand-hover`, white bold display text, rounded-xl, indigo glow shadow.
- Active check-in chips: Amber-Gold border + warm amber gradient surface + `shadow-gold` halo; inactive
  chips use `border-line` and `text-ink-muted`.
- **Rising Pillar:** sleek architectural column with vertical gradient `#F59E0B -> #FDE68A`
  (`reward` -> `reward-pale`), light gold cap, soft outer aura, upward-drifting glowing square/circle particles.
- **Effort charge arc:** curved progress arc hugging the player; Indigo `#4F46E5` at low charge,
  transitioning to glowing Warm Amber-Gold `#F59E0B` once `>= 85%` effort is reached.
- **Motivational quote toast:** fixed/absolute upper-center at `top: 76px`, frosted
  `backdrop-blur-md bg-white/95`, `4px` left accent bar (Amber-Gold for Pillar rescues; Coral/Indigo
  for reflections), slide-down/fade animation, ~`4.5s` display, and positioned so it never blocks controls.
- Focus states must be visible (`focus-visible:ring-2` in `brand`); hover/active transitions are subtle (150–250ms).

### 5. Motion & accessibility
- Framer Motion is for UI transitions, modals, chip/CTA states and quote banners **only** — never for
  per-frame physics (canvas handles gameplay animation).
- Respect reduced motion: keep `<MotionConfig reducedMotion="user">` in the app shell and never make
  essential info depend on animation.
- Text contrast: Deep Slate / Muted Slate on Cloud/Mist/white; amber text on light backgrounds uses darker
  shades (e.g. `text-amber-600` / `text-amber-700`), never `#F59E0B` for small body copy.
- Every interactive control needs an accessible name, keyboard operation, and `aria-pressed` / dialog semantics where relevant.

## Anti-Patterns (do not do)

- Raw hex colors scattered in components instead of tokens in `tailwind.config.ts`.
- `h-screen` with overflowing content on desktop, or `min-h-screen` replacing `100dvh`.
- Fixed pixel section heights that push the CTA below the fold on a 650px-tall laptop viewport.
- Dark-mode redesigns, heavy drop shadows, sharp `rounded-none` panels, or a second font family.
- Replacing the procedural rising-pillar/arc visuals with external images or icon packs.
- Using dark text on `brand`/`reward` mistakably: CTA text is white; amber chips use `text-ink`.

## Verification Checklist

- [ ] Only approved palette tokens and the two approved font families are used.
- [ ] HUD numbers use `tabular-nums`; headings use `font-display`.
- [ ] Landing and game views have **no vertical scrollbar** at `1440x900`, `1366x650`, `1280x720`, `1024x768`.
- [ ] Mobile (`360px+`) has no horizontal overflow and scrolls naturally where needed.
- [ ] Selected chips are Amber-Gold; primary CTA is Electric Indigo with `#4338CA` hover.
- [ ] Pillar gradient is `#F59E0B -> #FDE68A`; effort arc shifts Indigo -> Amber at 85%+.
- [ ] Quote toast sits at `top: 76px` with frosted backdrop, 4px accent bar and non-blocking placement.
- [ ] Focus rings, `aria-*` state, and reduced-motion support are present.
- [ ] `npm run build` passes with zero errors.
