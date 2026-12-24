/**
 * The site's colours: Catppuccin Mocha (https://catppuccin.com/palette) and the
 * category colour groups. Base.astro turns them into CSS custom properties
 * (--mauve, --c-editor); share images, which can't use CSS variables, read them
 * from here.
 */
import type { Group } from './categories.ts';

export const PALETTE = {
  crust: '#11111b',
  mantle: '#181825',
  base: '#1e1e2e',
  surface0: '#313244',
  surface1: '#45475a',
  surface2: '#585b70',
  overlay0: '#6c7086',
  overlay2: '#9399b2',
  subtext0: '#a6adc8',
  subtext1: '#bac2de',
  text: '#cdd6f4',
  mauve: '#cba6f7',
  green: '#a6e3a1',
  peach: '#fab387',
  blue: '#89b4fa',
  pink: '#f5c2e7',
  red: '#f38ba8',
  teal: '#94e2d5',
  yellow: '#f9e2af',
  lavender: '#b4befe',
} as const;

/** Each category group's colour (visual-design.md). */
export const GROUP_COLOURS: Record<Group, keyof typeof PALETTE> = {
  editor: 'green',
  shell: 'peach',
  terminal: 'blue',
  desktop: 'pink',
  git: 'red',
  cli: 'teal',
  ai: 'yellow',
  setup: 'lavender',
};
