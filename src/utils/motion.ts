/** Smooth scrolling, unless the system or the app's own setting asks for less motion. */
export const scrollMotion = (): ScrollBehavior =>
  document.documentElement.dataset.motion === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'auto'
    : 'smooth';
