/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        canvas: {
          chrome: 'var(--color-canvas-chrome)',
          sidebar: 'var(--color-canvas-sidebar)',
          subtle: 'var(--color-canvas-subtle)',
          default: 'var(--color-canvas-default)',
          elevated: 'var(--color-canvas-elevated)',
          card: 'var(--color-canvas-card)',
          active: 'var(--color-canvas-active)',
          inset: 'var(--color-canvas-inset)',
          popover: 'var(--color-canvas-popover)',
        },
        fg: {
          primary: 'var(--color-fg-primary)',
          secondary: 'var(--color-fg-secondary)',
          muted: 'var(--color-fg-muted)',
          subtle: 'var(--color-fg-subtle)',
        },
        brand: {
          primary: 'var(--color-brand-primary)',
          hover: 'var(--color-brand-hover)',
          subtle: 'var(--color-brand-subtle)',
          border: 'var(--color-brand-border)',
        },
        intent: {
          success: '#52aa6f',
          warning: '#f4913a',
          danger: '#e95454',
        },
        border: {
          subtle: 'var(--color-border-subtle)',
          default: 'var(--color-border-default)',
          emphasis: 'var(--color-border-emphasis)',
          strong: 'var(--color-border-strong)',
        },
        mist: {
          hover: 'var(--color-hover)',
          active: 'var(--color-active)',
          pressed: 'var(--color-pressed)',
        },
      },
      boxShadow: {
        'vk-1': 'var(--shadow-l1)',
        'vk-2': 'var(--shadow-l2)',
        'vk-3': 'var(--shadow-l3)',
        'vk-4': 'var(--shadow-l4)',
        'vk-inset': 'var(--shadow-inset)',
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI Variable Text"',
          '"Segoe UI"',
          '"PingFang SC"',
          '"Microsoft YaHei UI"',
          '"Microsoft YaHei"',
          'sans-serif'
        ],
        mono: [
          '"JetBrains Mono"',
          'Consolas',
          'ui-monospace',
          'SFMono-Regular',
          'monospace'
        ]
      }
    },
  },
  plugins: [],
}
