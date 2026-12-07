// The site keeps a few conveniences in localStorage: which sidebar sections are open, a
// draft of the submission form, table settings. Reading `window.localStorage` throws a
// SecurityError when the visitor blocks site data, and a write can run out of room, so
// every access goes through these helpers and falls back to not remembering. Unguarded,
// the sidebar's read blanked every page for those visitors. SEE: Sentry AIID-3R

export const readStoredJSON = (key, fallback = null) => {
  if (typeof window === 'undefined') return fallback;

  try {
    const stored = window.localStorage.getItem(key);

    return stored === null ? fallback : JSON.parse(stored);
  } catch (e) {
    return fallback;
  }
};

export const writeStoredJSON = (key, value) => {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    // Remembering it is a convenience; failing to is not an error.
  }
};
