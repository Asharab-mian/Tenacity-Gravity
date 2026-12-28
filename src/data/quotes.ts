import { createShuffleBag } from '../lib/shuffleBag';

/**
 * Shared sky-cloud presentation metadata for both quote pools.
 *
 * Timeline (seconds): smoke gathers 0–0.65, the cumulus cloud forms 0.65–5.8,
 * quote text fully reveals by 0.8 (legible for a full 5.0s), then both disperse
 * into drifting wisps until 6.5.
 */
export const QUOTE_CLOUD_TIMING = {
  gatherSeconds: 0.65,
  textRevealStartSeconds: 0.6,
  textRevealEndSeconds: 0.8,
  holdUntilSeconds: 5.8,
  totalSeconds: 6.5,
  smokePuffCount: 32,
} as const;

/** Small uppercase tag above the quote inside the cloud. */
export const QUOTE_CLOUD_TAGS = {
  pillar: '✨ FULL-EFFORT LEAP',
  reflection: '🌤️ KEEP TRYING',
} as const;

/**
 * Six-paragraph message for the 1000 m Spectator Finale. Rendered as a normal
 * top-to-bottom HTML/CSS caption overlay (see VictoryScreen.tsx) styled in
 * Cormorant Garamond, while the canvas supplies only the Markhor, sunbeams
 * and wind-blown golden-white sand. Timing lives in `src/game/finale.ts`.
 */
export const FINALE_CAPTIONS: readonly string[] = [
  'You reached the 1000m summit—not because it was easy, but because you refused to quit.',
  'Study hard, stay curious, and give your honest effort every single day.',
  'One mistake, one bad grade, or one failed test can never change who you are.',
  'Even if you have failed many times before, you still have the power to get back up.',
  'You will fall, and you will rise again—just aim to get 1% better every single time.',
  'Keep trying. Keep learning. Your brightest horizon is still ahead.',
];

/**
 * Two independent, non-repeating quote pools (see `.agent/skills/non-repeating-quotes`).
 *
 * - PILLAR_QUOTES: earned when a full-effort fall is rescued by a Rising Pillar.
 * - REFLECTION_QUOTES: shown after a bird / eagle collision or an under-effort fall.
 *
 * The pools never mix and each owns exactly one app-session bag. Bags are never
 * reset on checkpoint/reset — only a deliberate "Play Again / New Run" should.
 */

/**
 * Rising Ground celebration pool (impossible-gap leaps that summon the block).
 * Theme: leaping even when you know you cannot make it, because trying is how
 * new ground rises to meet you.
 */
export const PILLAR_QUOTES: readonly string[] = [
  "Even though you knew you couldn't make it, you still leaped—just like in life, try even when failure seems certain, because trying is how new ground rises to meet you.",
  'You saw an impossible distance and jumped anyway. Never let the fear of falling stop you from trying—you might just succeed.',
  "Knowing the odds were against you didn't hold you back. Keep taking that leap in life, even when you think you'll fail.",
  "You didn't stand frozen at the edge—you gave your leap anyway, and a path rose up to carry you forward.",
  'The gap looked endless, but your courage reached further. Every brave try builds the ground beneath your feet.',
  'You jumped before you had proof you could make it, and that is exactly why the ground rose to meet you.',
  'Some leaps only work because you take them first. Trust the try, then watch the path appear.',
  "You didn't wait to feel certain. You moved with hope, and hope turned into solid ground.",
  'The canyon measured your doubt and found your leap was bigger. Keep leaping.',
  'Trying when success is uncertain is not foolish—it is how impossible things become ordinary.',
  "You could have stopped at the edge. Instead you chose the jump, and the jump chose you back.",
  'New ground does not appear for those who only stare at the gap. It rises for those who dare to move.',
  'Your leap was an act of faith, and the golden path answered it.',
  "Even if the landing looks unsure, the attempt itself is already a victory. Keep going.",
  'The distance was impossible; your willingness was not. That is what carried you across.',
  'Fear said stay put. You said watch me. Now look at the bridge beneath your feet.',
  "You didn't need a guarantee to give your best. You only needed the courage to start.",
  'Every "I can\'t" gets quieter the moment you leap. Let your effort do the talking.',
  'You met the impossible with motion, and motion made a way.',
  'The ground rose because you dared to believe the attempt was worth it. It always is.',
  'A leap of faith does not ignore the fall—it chooses to try anyway, and grows wings on the way.',
  'Your courage was wider than the canyon. Let that be your proof for the next challenge.',
  "Nobody crosses an impossible gap by standing still. You jumped, and the world made room.",
  'The path was not there a second ago. Your willingness to try is what called it into being.',
];

/** Honest, encouraging reset pool (eagle/cactus collision or under-effort fall). */
export const REFLECTION_QUOTES: readonly string[] = [
  'A stumble is just the ridge asking you to try again with steadier feet.',
  'You do not have to feel ready — you only have to take the next leap.',
  'One fall is a moment. Giving up on yourself is the only thing that would make it permanent.',
  'Doubt is a heavy backpack, not a verdict. Set it down and run.',
  'You tripped on the path, not on your worth. Dust off and go again.',
  'The fear of falling is louder than the fall itself. Listen past it.',
  'Every runner who ever crossed a finish line had a version of this exact moment.',
  'Trying and stumbling teaches more than standing still ever could.',
  'The eagle you feared looks smaller once you have ducked under it.',
  'Mistakes are proof you moved. Now move again.',
  'Do not hand tomorrow’s victory to today’s bruise.',
  'Courage is not the absence of a wobble — it is the decision to keep your pace.',
  'You are allowed to start over without being behind.',
  'That setback was a comma, not a period.',
  'Breathe. The grass is still under your feet, and the path is still yours.',
  'The voice that says “I can’t” is not the one steering. You are.',
  'A rough lap still counts as a lap. Line up for the next one.',
  'You did not fail to fly. You met gravity a little early — and markhors climb anyway.',
  'Nothing about one miss changes what you are capable of on the next try.',
  'Ducking under a challenge is not quitting; knowing when to crouch is a skill.',
  'Expecting the worst steals the chance to be pleasantly surprised.',
  'The fall is loud, but it is short. Your comeback gets to be louder.',
  'Progress keeps a messy ledger — scrapes and steps belong on the same page.',
  'Your next jump only needs your attention, not your worry.',
];

/** One reflection bag for the whole app session. */
export const reflectionBag = createShuffleBag(REFLECTION_QUOTES);

/** One pillar bag for the whole app session. */
export const pillarBag = createShuffleBag(PILLAR_QUOTES);
