// The chart palette, validated with the dataviz skill's validate_palette.js against this app's
// card surfaces: light #ffffff and dark navy-800 #111c44 (categorical slots 1–3 pass every check
// in both modes; slots 2–3 are below 3:1 on light, so every chart also offers a data table).
// Colour follows the series, never its rank: slot 1 is always the first series.
export const SERIES = {
  light: ['#257de0', '#f47230', '#00b894'],
  dark: ['#338ced', '#e76624', '#00a888'],
} as const;

export const CHROME = {
  light: { surface: '#ffffff', text: '#1B2559', muted: '#4b5563', grid: '#e7e7e7', axis: '#c2c2c2' },
  dark: { surface: '#111c44', text: '#ffffff', muted: '#9ca3af', grid: '#24315f', axis: '#3b4a7a' },
} as const;
