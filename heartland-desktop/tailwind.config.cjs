module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 900: '#0b1b33', 800: '#10264a', 700: '#173362', 600: '#1f4180' },
        brand: { 50: '#eff6ff', 100: '#dbeafe', 500: '#2f6fd6', 600: '#245cb8', 700: '#1c4a96' }
      },
      fontFamily: { sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif'] }
    }
  },
  plugins: []
}
