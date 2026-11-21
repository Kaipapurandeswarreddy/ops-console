import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

const FONT = `-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI", Inter, Roboto, "Helvetica Neue", Arial, sans-serif`;
const MONO = `"SF Mono", ui-monospace, "Cascadia Code", "JetBrains Mono", Menlo, Consolas, monospace`;

export const ambigoTheme = defineTheme({
  name: 'ambigo',
  extends: neutralTheme,
  typography: {
    body: { family: FONT, fallbacks: 'sans-serif' },
    heading: { family: FONT, fallbacks: 'sans-serif' },
    code: { family: MONO, fallbacks: 'monospace' },
  },
  radius: { base: 6, multiplier: 1.6 },
  motion: { fast: 160, medium: 320, slow: 560, ratio: 0.7, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
  tokens: {
    '--font-family-body': FONT,
    '--font-family-heading': FONT,
    '--font-family-code': MONO,

    '--color-background-body': ['#e9edf4', '#060912'],
    '--color-background-surface': ['rgba(255,255,255,0.55)', 'rgba(255,255,255,0.045)'],
    '--color-background-card': ['rgba(255,255,255,0.66)', 'rgba(255,255,255,0.055)'],
    '--color-background-popover': ['rgba(255,255,255,0.86)', 'rgba(17,23,38,0.78)'],
    '--color-background-muted': ['rgba(12,18,32,0.045)', 'rgba(255,255,255,0.035)'],

    '--color-text-primary': ['rgba(9,13,24,0.92)', 'rgba(255,255,255,0.93)'],
    '--color-text-secondary': ['rgba(9,13,24,0.60)', 'rgba(255,255,255,0.62)'],
    '--color-text-disabled': ['rgba(9,13,24,0.34)', 'rgba(255,255,255,0.34)'],
    '--color-text-placeholder': ['rgba(9,13,24,0.40)', 'rgba(255,255,255,0.40)'],
    '--color-text-accent': ['#c2410c', '#fdba74'],

    '--color-border': ['rgba(9,13,24,0.12)', 'rgba(255,255,255,0.11)'],
    '--color-border-emphasized': ['rgba(9,13,24,0.24)', 'rgba(255,255,255,0.24)'],

    '--color-accent': ['#ea580c', '#fb923c'],
    '--color-accent-muted': ['rgba(234,88,12,0.12)', 'rgba(251,146,60,0.16)'],
    '--color-on-accent': ['#ffffff', '#1c0d02'],
    '--color-icon-accent': ['#ea580c', '#fb923c'],

    '--color-success': ['#059669', '#34d399'],
    '--color-success-muted': ['rgba(5,150,105,0.12)', 'rgba(52,211,153,0.15)'],
    '--color-on-success': ['#ffffff', '#04150e'],
    '--color-warning': ['#d97706', '#fbbf24'],
    '--color-warning-muted': ['rgba(217,119,6,0.13)', 'rgba(251,191,36,0.15)'],
    '--color-on-warning': ['#ffffff', '#1a1204'],
    '--color-error': ['#dc2626', '#fb4d5c'],
    '--color-error-muted': ['rgba(220,38,38,0.11)', 'rgba(251,77,92,0.15)'],
    '--color-on-error': ['#ffffff', '#1a0508'],
    '--color-info': ['#0284c7', '#38bdf8'],
    '--color-info-muted': ['rgba(2,132,199,0.11)', 'rgba(56,189,248,0.15)'],
    '--color-on-info': ['#ffffff', '#04121c'],

    '--color-background-blue': ['rgba(2,132,199,0.10)', 'rgba(56,189,248,0.13)'],
    '--color-background-cyan': ['rgba(8,145,178,0.10)', 'rgba(34,211,238,0.13)'],
    '--color-background-green': ['rgba(5,150,105,0.10)', 'rgba(52,211,153,0.13)'],
    '--color-background-orange': ['rgba(234,88,12,0.10)', 'rgba(251,146,60,0.14)'],
    '--color-background-pink': ['rgba(219,39,119,0.10)', 'rgba(244,114,182,0.13)'],
    '--color-background-purple': ['rgba(124,58,237,0.10)', 'rgba(167,139,250,0.14)'],
    '--color-background-red': ['rgba(220,38,38,0.10)', 'rgba(251,77,92,0.13)'],
    '--color-background-teal': ['rgba(13,148,136,0.10)', 'rgba(45,212,191,0.13)'],
    '--color-background-yellow': ['rgba(202,138,4,0.12)', 'rgba(250,204,21,0.13)'],
    '--color-background-gray': ['rgba(9,13,24,0.06)', 'rgba(255,255,255,0.07)'],

    '--color-text-blue': ['#0369a1', '#7dd3fc'],
    '--color-text-cyan': ['#0e7490', '#67e8f9'],
    '--color-text-green': ['#047857', '#6ee7b7'],
    '--color-text-orange': ['#c2410c', '#fdba74'],
    '--color-text-pink': ['#be185d', '#f9a8d4'],
    '--color-text-purple': ['#6d28d9', '#c4b5fd'],
    '--color-text-red': ['#b91c1c', '#fca5a5'],
    '--color-text-teal': ['#0f766e', '#5eead4'],
    '--color-text-yellow': ['#a16207', '#fde047'],
    '--color-text-gray': ['rgba(9,13,24,0.62)', 'rgba(255,255,255,0.66)'],

    '--color-border-blue': ['rgba(2,132,199,0.30)', 'rgba(56,189,248,0.32)'],
    '--color-border-cyan': ['rgba(8,145,178,0.30)', 'rgba(34,211,238,0.32)'],
    '--color-border-green': ['rgba(5,150,105,0.30)', 'rgba(52,211,153,0.32)'],
    '--color-border-orange': ['rgba(234,88,12,0.32)', 'rgba(251,146,60,0.34)'],
    '--color-border-pink': ['rgba(219,39,119,0.30)', 'rgba(244,114,182,0.32)'],
    '--color-border-purple': ['rgba(124,58,237,0.30)', 'rgba(167,139,250,0.34)'],
    '--color-border-red': ['rgba(220,38,38,0.30)', 'rgba(251,77,92,0.32)'],
    '--color-border-teal': ['rgba(13,148,136,0.30)', 'rgba(45,212,191,0.32)'],
    '--color-border-yellow': ['rgba(202,138,4,0.32)', 'rgba(250,204,21,0.32)'],
    '--color-border-gray': ['rgba(9,13,24,0.16)', 'rgba(255,255,255,0.16)'],
    '--color-border-success': ['rgba(5,150,105,0.32)', 'rgba(52,211,153,0.34)'],
    '--color-border-warning': ['rgba(217,119,6,0.34)', 'rgba(251,191,36,0.34)'],
    '--color-border-error': ['rgba(220,38,38,0.32)', 'rgba(251,77,92,0.34)'],
    '--color-border-info': ['rgba(2,132,199,0.32)', 'rgba(56,189,248,0.34)'],

    '--color-icon-primary': ['rgba(9,13,24,0.82)', 'rgba(255,255,255,0.86)'],
    '--color-icon-secondary': ['rgba(9,13,24,0.52)', 'rgba(255,255,255,0.56)'],
    '--color-icon-disabled': ['rgba(9,13,24,0.30)', 'rgba(255,255,255,0.30)'],

    '--color-overlay': ['rgba(9,13,24,0.40)', 'rgba(2,5,12,0.62)'],
    '--color-overlay-hover': ['rgba(9,13,24,0.08)', 'rgba(255,255,255,0.09)'],
    '--color-overlay-pressed': ['rgba(9,13,24,0.12)', 'rgba(255,255,255,0.13)'],
    '--color-neutral': ['rgba(9,13,24,0.06)', 'rgba(255,255,255,0.08)'],
    '--color-skeleton': ['rgba(9,13,24,0.08)', 'rgba(255,255,255,0.08)'],
    '--color-shadow': ['rgba(20,28,48,0.18)', 'rgba(0,0,0,0.55)'],

    '--shadow-low': ['0 1px 2px rgba(20,28,48,0.10)', '0 1px 2px rgba(0,0,0,0.40)'],
    '--shadow-med': ['0 6px 20px -6px rgba(20,28,48,0.18)', '0 8px 28px -8px rgba(0,0,0,0.55)'],
    '--shadow-high': ['0 18px 48px -12px rgba(20,28,48,0.28)', '0 24px 64px -16px rgba(0,0,0,0.70)'],
  },
  components: {
    card: {
      base: {
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'var(--color-border)',
      },
    },
    button: {
      base: { fontWeight: '600', letterSpacing: '-0.01em' },
    },
    badge: {
      base: { fontWeight: '600', letterSpacing: '0.01em' },
    },
  },
});