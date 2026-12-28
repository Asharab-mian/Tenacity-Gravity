# Visual Design System: Tenacity Gravity

## 1. Visual Concept: "Sunlit Horizon"
The visual aesthetic balances calm, focused clarity with bursts of warm energy. Instead of dark, stressful "punishing game" tropes, **Tenacity Gravity** uses bright daylight skies, crisp geometric architecture, and radiant gold highlights to evoke optimism, clarity, and upward momentum.

## 2. Color Palette

| Role | Color Name | Hex Code | Usage |
| :--- | :--- | :--- | :--- |
| **Background Primary** | Cloud Sky-White | `#F8FAFC` | Main landing page background, modal cards, clean canvas upper sky |
| **Background Secondary** | Soft Horizon Mist | `#EEF2FF` | Subtle sky gradient lower horizon, secondary card surfaces |
| **Primary Brand / CTA** | Electric Indigo | `#4F46E5` | Primary buttons (*"Take the Leap →"*), player character accent, progress bar fill |
| **Primary Hover** | Deep Indigo | `#4338CA` | Button hover states, active navigation borders |
| **Reward / Effort Accent** | Warm Amber-Gold | `#F59E0B` | **Rising Pillars**, full-effort charge glow, particle bursts, active check-in chips |
| **Reward Highlight** | Sunburst Yellow | `#FBBF24` | Pillar inner core glow, victory badge accents |
| **Hazard / Bird Accent** | Coral Crimson | `#F43F5E` | Flying bird wing accents, subtle warning indicators (energetic, never harsh) |
| **Text Primary** | Deep Slate | `#0F172A` | Headlines, quote text, high-contrast HUD numbers |
| **Text Secondary** | Muted Slate | `#475569` | Subheadlines, helper instructions, secondary labels |
| **Border / Divider** | Crisp Mist Border | `#E2E8F0` | Card outlines, inactive mood chips, HUD container borders |

## 3. Typography
- **Display & Headings Font:** `Plus Jakarta Sans` (Weights: `700 Bold`, `800 ExtraBold`) — Geometric, friendly, and modern with tight tracking (`-0.02em`) for impactful headlines and motivational banners.
- **Body & UI Font:** `Inter` (Weights: `400 Regular`, `500 Medium`, `600 SemiBold`) — High legibility for check-in prompts, modal instructions, and HUD counters.
- **Numeric / HUD Counters:** Enable `font-variant-numeric: tabular-nums` so progress percentages and pillar counters never jitter while counting up.

### Type Scale
- **Hero Headline:** `clamp(2.25rem, 4vw, 3.5rem)` / Line-height `1.1` / `Plus Jakarta Sans ExtraBold`
- **Section & Modal Titles:** `1.5rem` (`24px`) / Line-height `1.25` / `Plus Jakarta Sans Bold`
- **Floating Motivational Quote:** `1.125rem` (`18px`) / Line-height `1.4` / `Plus Jakarta Sans SemiBold`
- **Body & Check-In Prompts:** `1rem` (`16px`) / Line-height `1.5` / `Inter Regular`
- **HUD Labels & Badges:** `0.8125rem` (`13px`) / Uppercase / Letter-spacing `0.05em` / `Inter SemiBold`

## 4. Component & Canvas Styling Details
- **Cards & Modals:** Rounded corners (`rounded-2xl` / `16px`), `1px` solid `#E2E8F0` border, and soft elevation shadow (`0 10px 25px -5px rgba(15, 23, 42, 0.06)`).
- **The Rising Pillar Visuals:** Rendered on canvas as a sleek architectural column with a vertical gradient from `#F59E0B` (Amber-Gold) to `#FDE68A` (Light Gold), framed by upward-drifting glowing square/circle particles and a soft outer aura.
- **Effort Charge Indicator:** A clean, curved progress arc hugging the player character that shifts smoothly from `#4F46E5` (Indigo) during low charge to glowing `#F59E0B` (Amber-Gold) once the `85%+` full-effort threshold is reached.
- **Motivational Quote Toast:** Positioned in the upper-center viewport (`top: 76px`) with a frosted backdrop (`backdrop-blur-md bg-white/95`), left accent bar (`4px` Amber-Gold for Pillar rescues, `4px` Coral/Indigo for Reflections), and smooth slide-down/fade-out animation (`4.5s` display duration).