// Common Room Games: theme 3a Storybook. Mirrors tokens.css.
export const fonts = {
  display: "'Grandstander', system-ui, sans-serif",
  body: "'Andika', system-ui, sans-serif",
} as const;

export const light = {
  bg: '#F1E8D8', card: '#FFFCF5', ink: '#2E2420', muted: '#6E5E52', faint: '#8E7D66',
  line: '#2E2420', dash: '#9C8B72', track: '#D9CCB5', chip: '#EFE6D6',
  inverse: '#2E2420', onInverse: '#FFFCF5', onAccent: '#FFFCF5',
} as const;

export const dark = {
  bg: '#15142E', card: '#25234A', ink: '#F5F3FF', muted: '#A9A4D3', faint: '#8A85B8',
  line: '#0B0A1A', dash: '#4E4A80', track: '#2E2B5A', chip: '#2F2D58',
  inverse: '#F5F3FF', onInverse: '#15142E', onAccent: '#15142E',
} as const;

// GameModule.accent refers to these keys.
export const accents = {
  wordshift: { light: '#C8472A', dark: '#F2805F', cssVar: '--a-ws' },
  'odd-one-out': { light: '#3E7A3A', dark: '#6CC062', cssVar: '--a-ooo' },
  'spot-the-missing': { light: '#E3A72F', dark: '#F5C04F', cssVar: '--a-spot', textAlwaysInk: true },
  'color-hunt': { light: '#2F6FAE', dark: '#6FA5E0', cssVar: '--a-hunt' },
  'finish-the-doodle': { light: '#9A3F86', dark: '#D27BC0', cssVar: '--a-doodle' },
} as const;

export const avatarPastels = ['#F2B9A5', '#B8D2A8', '#F3D48E', '#AFC8E2', '#DDB3D2'] as const; // text always #2E2420

export const sizes = {
  tapMin: 64, pictureMin: 120, primaryButton: 66, handoffButton: 80, phoneWidth: 375,
  tvPromptMin: 48, tvPictureMin: 200, tvSafeX: 112, tvSafeY: 72,
} as const;

export const radii = { card: '20px 26px 18px 24px', button: '22px 26px 22px 28px', pill: 999 } as const;
export const shadows = { block: '0 5px 0', button: '0 6px 0', pressed: '0 1px 0' } as const; // + line colour
export const motion = { press: '80ms ease-out', release: '120ms ease-out', pop: '300ms spring', pointsFloat: '900ms' } as const;

/**
 * Tailwind classes for a game's accent fill (see globals.css @theme).
 * Mustard always takes ink text; the others use --on-accent. Keep text on
 * tomato and leaf at 18px bold or larger (AA at large type only in Light mode).
 */
export const accentFill: Record<keyof typeof accents, string> = {
  wordshift: "bg-a-ws text-on-accent",
  "odd-one-out": "bg-a-ooo text-on-accent",
  "spot-the-missing": "bg-a-spot text-ink-fixed",
  "color-hunt": "bg-a-hunt text-on-accent",
  "finish-the-doodle": "bg-a-doodle text-on-accent",
};
