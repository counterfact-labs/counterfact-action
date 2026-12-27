export function httpsUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' ? url.href : null; } catch { return null; } // eslint-disable-line no-restricted-syntax -- A value that is not a URL is not an https URL.
}
