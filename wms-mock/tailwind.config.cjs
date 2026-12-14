/** @type {import('tailwindcss').Config} */
module.exports = {
  presets: [require('@medusajs/ui-preset')],
  content: ['./index.html', './src/**/*.{ts,tsx}', './node_modules/@medusajs/ui/dist/**/*.{js,jsx,ts,tsx}'],
  darkMode: 'class',
  theme: { extend: { fontFamily: { sans: ['"Plus Jakarta Sans"', '"Noto Sans Devanagari"', 'system-ui', 'sans-serif'] } } },
  plugins: [],
}
