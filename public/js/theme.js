// Apply the last known appearance before the first paint. IndexedDB takes precedence once opened.
try {
  const hints = { theme: ['light', 'dark', 'system'], size: ['standard', 'large', 'largest'], motion: ['system', 'reduced'] };
  for (const [key, allowed] of Object.entries(hints)) {
    const value = localStorage.getItem(`daymark.${key}`);
    if (allowed.includes(value)) document.documentElement.dataset[key] = value;
  }
} catch {
  // Browser storage can be blocked.
}
