const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { paper: v('paper'), raised: v('raised'), ink: v('ink'), muted: v('muted'), rule: v('rule'), accent: v('accent'), onaccent: v('on-accent'), mark: v('mark') },
      fontFamily: {
        sans: ["'Source Sans 3'", 'system-ui', 'sans-serif'],
        serif: ["'Source Serif 4'", 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
};
