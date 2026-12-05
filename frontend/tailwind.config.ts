import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        chakra: {
          forest: '#103D2B',
          primary: '#176B40',
          secondary: '#258A4B',
          soft: '#DDF2DF',
          bg: '#F5F7F4',
          card: '#FFFFFF',
          text: '#26332D',
          muted: '#647067',
          border: '#E2E8E2',
          warning: '#E9A23B',
          error: '#DC5555',
          returnRoute: '#86B027',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Manrope', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(16, 61, 43, 0.04)',
      },
    },
  },
  plugins: [],
} satisfies Config;
