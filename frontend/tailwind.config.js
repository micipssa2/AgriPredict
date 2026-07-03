/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // BLANC (cream = blanc selon Mici)
        white: '#ffffff',
        cream: {
          50: '#ffffff',
          100: '#fafafa',
          200: '#f4f4f0',
          300: '#e8e8e0',
          400: '#d4d4c8',
        },
        // OLIVE (vert agriculture)
        olive: {
          50: '#f5f7ec',
          100: '#e8edd1',
          200: '#d2dca7',
          300: '#b6c478',
          400: '#9ba954',
          500: '#7d8b3f',
          600: '#62712e',
          700: '#4a5524',
          800: '#36401b',
          900: '#262d12',
          950: '#161a0a',
        },
        // TERRA (terre cuite, accent chaleureux)
        terra: {
          50: '#fcf5f0',
          100: '#f7e6d8',
          200: '#eecaaf',
          300: '#e2a87f',
          400: '#d68455',
          500: '#cc6437',
          600: '#b54e2c',
          700: '#943c25',
          800: '#783124',
          900: '#612a21',
        },
        ink: {
          50: '#f5f5f3',
          100: '#e8e8e3',
          200: '#cdcdc4',
          300: '#a9a99c',
          400: '#888879',
          500: '#6f6f63',
          600: '#5a5a51',
          700: '#494941',
          800: '#3d3d36',
          900: '#2a2a25',
          950: '#161613',
        },
      },
      fontFamily: {
        display: ['"Fraunces"', 'serif'],
        sans: ['"Manrope"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        'soft': '0 2px 12px -2px rgba(20,30,10,0.08)',
        'card': '0 4px 24px -8px rgba(20,30,10,0.10)',
      },
    },
  },
  plugins: [],
}
