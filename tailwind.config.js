const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { paper: v('paper'), surface: v('surface'), ink: v('ink'), muted: v('muted'), line: v('line'), accent: v('accent'), onaccent: v('on-accent'), mark: v('mark'), danger: v('danger') },
      fontFamily: {
        sans: ["'Instrument Sans'", 'system-ui', 'sans-serif'],
        serif: ["'Newsreader'", 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
};
