import type { Config } from 'tailwindcss';

/**
 * Design tokens for the "Sunlit Horizon" visual system.
 * See Design.md for the source of truth behind every value below.
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        cloud: '#F8FAFC', // Background Primary
        mist: '#EEF2FF', // Background Secondary
        ink: {
          DEFAULT: '#0F172A', // Text Primary
          muted: '#475569', // Text Secondary
        },
        line: '#E2E8F0', // Border / Divider
        brand: {
          DEFAULT: '#4F46E5', // Electric Indigo — primary CTA, player accent
          hover: '#4338CA', // Deep Indigo — hover states
          soft: '#C7D2FE',
        },
        reward: {
          DEFAULT: '#F59E0B', // Warm Amber-Gold — pillars, effort glow, active chips
          bright: '#FBBF24', // Sunburst Yellow — pillar core, victory accents
          pale: '#FDE68A', // Light Gold — pillar gradient end
          wash: '#FEF3C7', // Soft amber surface
        },
        hazard: {
          DEFAULT: '#F43F5E', // Coral Crimson — birds and energetic warnings
          soft: '#FFE4E6',
        },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        card: '0 10px 25px -5px rgba(15, 23, 42, 0.06)',
        lift: '0 24px 50px -18px rgba(15, 23, 42, 0.22)',
        gold: '0 0 0 3px rgba(245, 158, 11, 0.16), 0 10px 20px -10px rgba(245, 158, 11, 0.55)',
      },
      screens: {
        // Short desktop viewports (e.g. 1366x650) — tightens spacing to keep 100dvh zero-scroll.
        compact: { raw: '(min-width: 768px) and (max-height: 750px)' },
        // Very short desktop viewports — drops optional hero eyebrow for extra headroom.
        tiny: { raw: '(min-width: 768px) and (max-height: 620px)' },
      },
      keyframes: {
        'float-y': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-8px)' },
        },
        'float-slow': {
          '0%, 100%': { transform: 'translateY(0) rotate(-8deg)' },
          '50%': { transform: 'translateY(-11px) rotate(-6deg)' },
        },
        'pillar-glow': {
          '0%, 100%': { opacity: '0.55' },
          '50%': { opacity: '1' },
        },
        'arc-glow': {
          '0%, 100%': { opacity: '0.82' },
          '50%': { opacity: '1' },
        },
        'player-bob': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-3px)' },
        },
        'rise-particle': {
          '0%': { transform: 'translateY(12px) scale(0.55)', opacity: '0' },
          '18%': { opacity: '0.95' },
          '100%': { transform: 'translateY(-92px) scale(1.05)', opacity: '0' },
        },
        'bird-bob': {
          '0%, 100%': { transform: 'translate(0, 0) rotate(-2deg)' },
          '50%': { transform: 'translate(-10px, -7px) rotate(2deg)' },
        },
        'wing-flap': {
          '0%, 100%': { transform: 'rotate(0deg)' },
          '50%': { transform: 'rotate(-20deg)' },
        },
      },
      animation: {
        'float-y': 'float-y 5s ease-in-out infinite',
        'float-slow': 'float-slow 8s ease-in-out infinite',
        'pillar-glow': 'pillar-glow 3.2s ease-in-out infinite',
        'arc-glow': 'arc-glow 2.4s ease-in-out infinite',
        'player-bob': 'player-bob 2.8s ease-in-out infinite',
        'rise-particle': 'rise-particle 3.4s ease-out infinite',
        'bird-bob': 'bird-bob 4.2s ease-in-out infinite',
        'wing-flap': 'wing-flap 0.7s ease-in-out infinite',
      },
    },
  },
  plugins: [],
} satisfies Config;
