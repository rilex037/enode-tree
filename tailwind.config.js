/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,ts}'],
  theme: {
    extend: {
      colors: {
        // palette carried over from the POC CSS variables
        etbg: '#18181b',
        etpanel: '#202024ee',
        etline: '#34343b',
        ettext: '#d4d4d8',
        etmuted: '#8b8b95',
        etaccent: '#5b9cf5',
        etgold: '#f0c060',
        etgreen: '#9fd06a',
      },
    },
  },
  plugins: [],
};
