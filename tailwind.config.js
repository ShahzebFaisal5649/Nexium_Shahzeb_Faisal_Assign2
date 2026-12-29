const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { paper: v('paper'), surface: v('surface'), ink: v('ink'), muted: v('muted'), line: v('line'), accent: v('accent'), onaccent: v('on-accent'), mark: v('mark'), danger: v('danger') },
      fontFamily: {
        sans: ["'Libre Franklin'", 'system-ui', 'sans-serif'],
        serif: ["'Source Serif 4'", 'Georgia', 'serif'],
        head: ["'Playfair Display'", 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
};
