const THEME_STORAGE_KEY = 'secplus_theme_v1';

const SUN_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4"></circle>
    <path d="M12 2v2"></path>
    <path d="M12 20v2"></path>
    <path d="m4.93 4.93 1.41 1.41"></path>
    <path d="m17.66 17.66 1.41 1.41"></path>
    <path d="M2 12h2"></path>
    <path d="M20 12h2"></path>
    <path d="m6.34 17.66-1.41 1.41"></path>
    <path d="m19.07 4.93-1.41 1.41"></path>
  </svg>
`;

const MOON_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path>
  </svg>
`;

/**
 * Retrieve the persisted or active theme ('dark' or 'light').
 * Defaults to 'dark'.
 */
export function getTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  const current = document.documentElement.dataset.theme;
  return current === 'light' ? 'light' : 'dark';
}

/**
 * Apply theme to document root and persist to localStorage.
 */
export function applyTheme(theme) {
  const normalized = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = normalized;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage access errors (private browsing / restricted storage)
  }
  return normalized;
}

function updateToggleButton(button, theme) {
  if (!button) return;
  const isLight = theme === 'light';
  // Display the destination theme option clearly with crisp icon + label
  button.setAttribute('aria-pressed', String(isLight));
  button.setAttribute(
    'aria-label',
    isLight ? 'Switch to dark theme' : 'Switch to light theme'
  );
  button.innerHTML = isLight
    ? `${MOON_SVG}<span>Dark</span>`
    : `${SUN_SVG}<span>Light</span>`;
}

/**
 * Initialize the theme toggle button and synchronize its visual state.
 */
export function initThemeToggle(buttonId = 'theme-toggle') {
  const button = document.getElementById(buttonId);
  const currentTheme = applyTheme(getTheme());
  updateToggleButton(button, currentTheme);

  if (!button) return;

  button.addEventListener('click', () => {
    const nextTheme = getTheme() === 'light' ? 'dark' : 'light';
    const applied = applyTheme(nextTheme);
    updateToggleButton(button, applied);
  });
}
