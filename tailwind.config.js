/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        surface: {
          DEFAULT: "#0f1419",
          raised: "#161b22",
          overlay: "#1c2330",
          border: "#2a3341",
          muted: "#3d4a5c",
        },
        ink: {
          DEFAULT: "#e8edf4",
          muted: "#9aa8bc",
          faint: "#6b7a90",
        },
        accent: {
          DEFAULT: "#3d8bfd",
          soft: "#1a3a5c",
          strong: "#2563eb",
        },
        success: {
          DEFAULT: "#2dd4a8",
          soft: "#0f3d32",
        },
        warning: {
          DEFAULT: "#f0b429",
          soft: "#3d3010",
        },
        danger: {
          DEFAULT: "#f07178",
          soft: "#3d1a1e",
        },
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "Segoe UI", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        panel: "0 1px 0 rgba(255,255,255,0.04), 0 8px 24px rgba(0,0,0,0.35)",
      },
    },
  },
  plugins: [],
};
