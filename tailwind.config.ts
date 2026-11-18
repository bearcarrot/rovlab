export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: {
          DEFAULT: "#0A0B0E",
          surface: "#14161B",
          raised: "#1C1F26",
        },
        border: {
          DEFAULT: "#262A33",
        },
        text: {
          DEFAULT: "#F2F3F5",
          muted: "#8B909B",
          faint: "#7D838F",
        },
        accent: {
          DEFAULT: "#E8A33D",
          fg: "#0A0B0E",
        },
        rift: {
          DEFAULT: "#4C8DFF",
        },
        win: "#3DD68C",
        loss: { DEFAULT: "#E5484D", fg: "#FF8589" },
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
