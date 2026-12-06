export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function safeMediaUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const path = value.trim();
  if (/^\/images\/[A-Za-z0-9/_ .%-]+$/.test(path)) return path;
  try {
    const url = new URL(path);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}
