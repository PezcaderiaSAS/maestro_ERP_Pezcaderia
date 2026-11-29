/** @type {import('tailwindcss').Config} */
export default {
  darkMode: [
    'variant',
    [
      '&:where(.dark, .dark *)',
      '&:where([data-theme="pezcaderia-glass"], [data-theme="pezcaderia-glass"] *)',
      '&:where([data-theme="hyper-cobalt"], [data-theme="hyper-cobalt"] *)',
      '&:where([data-theme="carbon-teal"], [data-theme="carbon-teal"] *)',
      '&:where([data-theme="chrome-violet"], [data-theme="chrome-violet"] *)',
      '&:where([data-theme="obsidian"], [data-theme="obsidian"] *)',
    ],
  ],
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Tokens canónicos 60-30-10 (TASK-066-17 / ERP-UX-017)
        canvas: 'var(--color-canvas)',
        surface: 'var(--color-surface)',
        'surface-elevated': 'var(--color-surface-elevated)',
        'surface-border': 'var(--color-surface-border)',
        'accent-primary': 'var(--color-accent)',
        'accent-primary-hover': 'var(--color-accent-hover)',
        'input-bg': 'var(--input-bg)',
        'input-border': 'var(--input-border)',
        // Tokens existentes
        primary: 'var(--primary-color)',
        'primary-hover': 'var(--primary-hover)',
        'primary-light': 'var(--primary-light)',
        accent: 'var(--accent-color)',
        'accent-hover': 'var(--accent-hover)',
        dark: 'var(--dark-color)',
        border: 'var(--border-color)',
        background: 'var(--bg-color)',
        card: 'var(--card-bg)',
        // Tokens de Google Stitch (Protegidos)
        'marine-indigo': 'var(--color-marine-indigo)',
        'cyan-wave': 'var(--color-cyan-wave)',
        'emerald-a': 'var(--color-emerald-a)',
        'slate-b': 'var(--color-slate-b)',
      },
      textColor: {
        primary: 'var(--text-primary)',
        secondary: 'var(--text-secondary)',
        muted: 'var(--text-muted)',
      },
      boxShadow: {
        sm: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        glow: 'var(--shadow-glow)',
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Outfit', 'Inter', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'float': 'float 3s ease-in-out infinite',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-5px)' },
        }
      }
    },
  },
  plugins: [],
}
