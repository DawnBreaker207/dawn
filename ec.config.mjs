import { defineEcConfig } from 'astro-expressive-code';

export default defineEcConfig({
  themes: ['github-dark', 'github-light'],
  useDarkModeMediaQuery: false,
  defaultProps: {
    wrap: true,
  },
  themeCssSelector: (theme) =>
    theme.type === 'dark'
      ? ":root.dark, html[data-theme='dark'], html[data-theme='matrix']"
      : ":root:not(.dark):not([data-theme='matrix'])",
  styleOverrides: {
    borderRadius: '0.75rem',
    borderColor: 'var(--border)',
    codeBackground: 'var(--bg-alt)',
    codeFontSize: '0.84rem',
    codeLineHeight: '1.65',
    frames: {
      editorBackground: 'var(--bg-alt)',
      editorTabBarBackground: 'var(--bg)',
      editorTabBarBorderBottomColor: 'var(--border)',
      editorActiveTabBackground: 'var(--bg-alt)',
      editorActiveTabForeground: 'var(--fg)',
      editorActiveTabIndicatorTopColor: 'var(--accent)',
      editorActiveTabIndicatorBottomColor: 'transparent',
      terminalBackground: 'var(--bg-alt)',
      terminalTitlebarBackground: 'var(--bg)',
      terminalTitlebarBorderBottomColor: 'var(--border)',
      terminalTitlebarForeground: 'var(--fg-dim)',
      shadowColor: 'transparent',
      frameBoxShadowCssValue: 'none',
      tooltipSuccessBackground: 'var(--pal-success)',
      tooltipSuccessForeground: 'var(--fg-inverted)',
    },
  },
});
