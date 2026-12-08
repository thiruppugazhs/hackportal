const config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {primary: '#FFC107'},
      fontFamily: {
        sans: ['"Google Sans Flex"', '"Google Sans"', 'Inter', '"Segoe UI"', 'Arial', 'sans-serif'],
        mono: ['"Google Sans Code"', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
