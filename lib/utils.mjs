/** Shared host-side numeric and text helpers used by migrated OpenClaw modules. */
export function clamp(value, lo, hi) {
  const n = Number(value);
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

export function num(value, fallback, lo, hi) {
  return clamp(Number.isFinite(Number(value)) ? Number(value) : fallback, lo, hi);
}

export function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

const CONTROL_CHARS_RE = /\p{Cc}|\p{Cf}/gu;
export function sanitizeInlineText(input, maxChars) {
  let text = typeof input === 'string' ? input.replace(CONTROL_CHARS_RE, '').trim() : '';
  if (maxChars !== undefined && maxChars > 0) text = [...text].slice(0, maxChars).join('');
  return text;
}
