export const SITE_MOTION_CSS = `
[data-atrium-site="true"] {
  --atr-ease: cubic-bezier(.22, 1, .36, 1);
  --atr-t-fast: 150ms;
  --atr-t-mid: 240ms;
  --atr-t-slow: 480ms;
}
[data-atrium-site="true"] .rv {
  opacity: 1;
  transform: none;
  transition: opacity var(--atr-t-slow) var(--atr-ease), transform var(--atr-t-slow) var(--atr-ease);
}
@media (prefers-reduced-motion: reduce) {
  [data-atrium-site="true"] * {
    transition-duration: 0ms !important;
    animation-duration: 0ms !important;
  }
}
`;
