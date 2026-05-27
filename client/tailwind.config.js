/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        wood: "#1A120B",        // fondo madera oscura
        woodLight: "#3C2A21",
        gold: "#D4AF37",
        goldSoft: "#F1D78A",
        charcoal: "#121212",
      },
      fontFamily: {
        sans: ["system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
