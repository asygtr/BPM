const config = {
  plugins: {
    "@tailwindcss/postcss": {
      // Tailwind CSS 4 optimizations
      optimize: {
        // Enable CSS minification
        minify: true,
        // Preserve important comments
        keepImportant: false,
      },
    },
  },
};

export default config;
