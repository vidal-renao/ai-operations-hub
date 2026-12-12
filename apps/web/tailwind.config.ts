import type { Config } from 'tailwindcss';
import tokens from '../../design/tokens.json';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink:           tokens.color.ink,
        surface:       tokens.color.surface,
        primary:       tokens.color.primary,
        'primary-bg':  tokens.color['primary-bg'],
        ai:            tokens.color.ai,
        'ai-bg':       tokens.color['ai-bg'],
        'ai-strong':   tokens.color['ai-strong'],
        warning:       tokens.color.warning,
        'warning-bg':  tokens.color['warning-bg'],
        success:       tokens.color.success,
        'accent-teal': tokens.color['accent-teal'],
        'hub-slate': {
          900: tokens.color['slate-900'],
          600: tokens.color['slate-600'],
          400: tokens.color['slate-400'],
          300: tokens.color['slate-300'],
          200: tokens.color['slate-200'],
          100: tokens.color['slate-100'],
        },
        'sidebar-active': tokens.components.sidebar.itemActiveBg,
      },
      fontFamily: {
        // next/font exposes the real families via CSS variables; the token
        // strings are the fallback stack. Without var(--font-*) the app silently
        // renders in system-ui (see ADR-003).
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        display: [`${String(tokens.typeScale.display.size)}px`, { fontWeight: String(tokens.typeScale.display.weight), letterSpacing: tokens.typeScale.display.tracking }],
        h2:      [`${String(tokens.typeScale.h2.size)}px`,      { fontWeight: String(tokens.typeScale.h2.weight) }],
        subhead: [`${String(tokens.typeScale.subhead.size)}px`, { fontWeight: String(tokens.typeScale.subhead.weight) }],
        body:    [`${String(tokens.typeScale.body.size)}px`,    { fontWeight: String(tokens.typeScale.body.weight) }],
        small:   [`${String(tokens.typeScale.small.size)}px`,   { fontWeight: String(tokens.typeScale.small.weight) }],
      },
      borderRadius: {
        sm:   `${String(tokens.radius.sm)}px`,
        md:   `${String(tokens.radius.md)}px`,
        lg:   `${String(tokens.radius.lg)}px`,
        xl:   `${String(tokens.radius.xl)}px`,
        pill: `${String(tokens.radius.pill)}px`,
      },
      boxShadow: {
        card:  tokens.shadow.card,
        float: tokens.shadow.float,
      },
    },
  },
  plugins: [],
};

export default config;
