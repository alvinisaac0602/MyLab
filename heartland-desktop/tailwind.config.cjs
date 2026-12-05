module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 900: '#0b1b33', 800: '#10264a', 700: '#173362', 600: '#1f4180' },
        brand: { 50: '#eff6ff', 100: '#dbeafe', 500: '#2f6fd6', 600: '#245cb8', 700: '#1c4a96' }
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgb(0 0 0 / 0.04)'
      },
      fontFamily: {
        sans: ['"Segoe UI Variable Text"', '"Segoe UI"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"Cascadia Mono"', 'Consolas', 'ui-monospace', 'SFMono-Regular', 'monospace']
      }
    }
  },
  plugins: []
}
