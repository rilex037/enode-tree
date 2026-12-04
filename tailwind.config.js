/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,ts}'],
  corePlugins: {
    // preflight resets would break the pixel-exact app chrome from the original HTML;
    // utilities are still available for new components
    preflight: false,
  },
  theme: {
    extend: {},
  },
  plugins: [],
};
