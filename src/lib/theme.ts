export type Theme = 'light' | 'dark' | 'system';
export const THEME_KEY = 'cw:theme';

/** Runs before first paint to avoid a flash of the wrong theme. */
export const themeBootstrap = `(function(){try{var t=localStorage.getItem('${THEME_KEY}')||'system';var d=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}})()`;
