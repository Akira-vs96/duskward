import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        dusk: {
          950: '#0b0c10',
          900: '#12151c',
          800: '#1b202b',
          700: '#272e3d',
          600: '#394358',
          amber: '#d9913b',
          blood: '#b83232',
          moss: '#486b4a',
          fog: '#8fa3b8',
          parchment: '#e7dec8',
        },
      },
      fontFamily: {
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
};

export default config;
