export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: {
          DEFAULT: "rgb(var(--bg) / <alpha-value>)",
          surface: "rgb(var(--bg-surface) / <alpha-value>)",
          raised: "rgb(var(--bg-raised) / <alpha-value>)",
        },
        border: {
          DEFAULT: "rgb(var(--border) / <alpha-value>)",
        },
        text: {
          DEFAULT: "rgb(var(--text) / <alpha-value>)",
          muted: "rgb(var(--text-muted) / <alpha-value>)",
          faint: "rgb(var(--text-faint) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "rgb(var(--accent) / <alpha-value>)",
          fg: "rgb(var(--accent-fg) / <alpha-value>)",
        },
        rift: {
          DEFAULT: "rgb(var(--rift) / <alpha-value>)",
        },
        win: "rgb(var(--win) / <alpha-value>)",
        warn: "rgb(var(--warn) / <alpha-value>)",
        loss: { DEFAULT: "rgb(var(--loss) / <alpha-value>)", fg: "rgb(var(--loss-fg) / <alpha-value>)" },
        tier: {
          sp: "#DC2626",
          s: "#F97316",
          a: "#EAB308",
          b: "#22C55E",
          c: "#3B82F6",
        },
      },
      fontFamily: {
        display: ["Kanit", "IBM Plex Sans Thai", "sans-serif"],
        body: ["IBM Plex Sans Thai", "Inter", "sans-serif"],
      },
      borderRadius: {
        card: "14px",
      },
      boxShadow: {
        card: "0 1px 0 0 rgba(255,255,255,0.03) inset, 0 8px 24px -12px rgba(0,0,0,0.6)",
      },
      keyframes: {
        "dot-jump": {
          "0%, 60%, 100%": { transform: "translateY(0)" },
          "30%": { transform: "translateY(-0.35em)" },
        },
      },
      animation: {
        "dot-jump": "dot-jump 1s ease-in-out infinite",
      },
    },
  },
};
