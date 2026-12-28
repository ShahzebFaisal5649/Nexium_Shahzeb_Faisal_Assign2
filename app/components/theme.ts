'use client';
import { useEffect, useState } from 'react';

export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'blog-summarizer:theme';

/** Runs before first paint so a dark reader never sees a white flash. */
export const THEME_SCRIPT = `(function(){var c=null;try{c=localStorage.getItem('${KEY}')}catch(e){}var m=matchMedia('(prefers-color-scheme: dark)');function a(){var v=null;try{v=localStorage.getItem('${KEY}')}catch(e){v=c}document.documentElement.dataset.theme=v==='light'||v==='dark'?v:(m.matches?'dark':'light')}a();m.addEventListener('change',a);window.addEventListener('themechange',a)})()`;

export function readChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

export function chooseTheme(choice: ThemeChoice) {
  try {
    if (choice === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {}
  window.dispatchEvent(new Event('themechange'));
}

/** The theme in effect; 3D scenes rebuild their colours when it changes. */
export function useTheme() {
  const [theme, setTheme] = useState('light');
  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme ?? 'light');
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return theme;
}
