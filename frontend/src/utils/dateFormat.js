/**
 * UI-only date formatting. DB / API stay YYYY-MM-DD.
 * Displays as DD-MM-YYYY.
 */

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Format a date-like value to DD-MM-YYYY for display.
 * Accepts: "YYYY-MM-DD", "YYYY-MM-DD, HH:MM:SS", ISO datetime, Date.
 * Returns original string if it can't be parsed.
 */
export function formatDateDisplay(value) {
  if (value == null || value === '') return '';
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${pad2(value.getDate())}-${pad2(value.getMonth() + 1)}-${value.getFullYear()}`;
  }

  const s = String(value).trim();
  // YYYY-MM-DD at start (with optional time / comma)
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;

  // Already DD-MM-YYYY
  if (/^\d{2}-\d{2}-\d{4}/.test(s)) return s.slice(0, 10);

  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`;
  }
  return s;
}

/**
 * Format "YYYY-MM-DD, HH:MM:SS" (or similar) → "DD-MM-YYYY, HH:MM:SS"
 * Leaves time portion unchanged when present.
 */
export function formatDateTimeDisplay(value) {
  if (value == null || value === '') return '';
  const s = String(value).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/);
  if (m) {
    const datePart = `${m[3]}-${m[2]}-${m[1]}`;
    const rest = (m[4] || '').trim();
    // rest may start with "," or space + time
    if (!rest) return datePart;
    if (rest.startsWith(',')) return `${datePart}${rest}`;
    return `${datePart} ${rest}`;
  }
  return formatDateDisplay(s) || s;
}
