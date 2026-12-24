export type Theme = 'system' | 'light' | 'dark';

export function getTheme(): Theme {
  const theme = localStorage.getItem('theme');
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

/** The script in `index.html` listens to `storage` and sets the class. The browser sends that event to the other tabs only, so this tab sends its own. */
export function setTheme(theme: Theme) {
  if (theme === 'system') localStorage.removeItem('theme');
  else localStorage.setItem('theme', theme);
  dispatchEvent(new Event('storage'));
}
