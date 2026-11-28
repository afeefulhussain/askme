import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        void: {
          DEFAULT: "var(--axon-bg)",
          50: "var(--axon-hover)",
          100: "var(--axon-subtle)",
          200: "var(--axon-card)",
          300: "var(--axon-card)",
          400: "var(--axon-input)",
          500: "var(--axon-bg-alt)",
          card: "var(--axon-card)",
          border: "var(--axon-border)",
          subtle: "var(--axon-subtle)",
        },
        cyan: {
          axon: "var(--axon-accent)",
          glow: "var(--axon-accent-glow)",
        },
        circuit: {
          green: "var(--axon-green)",
          glow: "var(--axon-green-glow)",
        },
        ink: {
          DEFAULT: "var(--axon-fg)",
          muted: "var(--axon-fg-muted)",
        },
      },
      fontFamily: {
        serif: [
          '"Times New Roman"',
          "var(--font-serif)",
          "Georgia",
          "serif",
        ],
        sans: [
          "var(--font-inter)",
          "-apple-system",
          "BlinkMacSystemFont",
          '"Segoe UI"',
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "var(--font-mono)",
          '"JetBrains Mono"',
          "Consolas",
          "monospace",
        ],
      },
      backgroundImage: {
        "grid-pattern":
          "linear-gradient(to right, var(--axon-grid-line) 1px, transparent 1px), linear-gradient(to bottom, var(--axon-grid-line) 1px, transparent 1px)",
      },
      backgroundSize: {
        "grid-pattern": "36px 36px",
      },
    },
  },
  plugins: [],
};
export default config;
