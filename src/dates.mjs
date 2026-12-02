const zones = { EU: 'Europe/Brussels', ES: 'Europe/Madrid' };

export function isCivilDate(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function addCivilDate(value, unit, amount) {
  const date = new Date(value + 'T00:00:00Z');
  if (unit === 'days') {
    date.setUTCDate(date.getUTCDate() + amount);
  } else if (unit === 'months') {
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + amount);
    const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
    date.setUTCDate(Math.min(day, end.getUTCDate()));
  } else {
    throw new Error('Unsupported calendar unit: ' + unit);
  }
  return date.toISOString().slice(0, 10);
}

export function jurisdictionDate(jurisdiction, now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: zones[jurisdiction], year: 'numeric', month: '2-digit', day: '2-digit',
  });
  const parts = Object.fromEntries(formatter.formatToParts(now).map(({ type, value }) => [type, value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

export function formatDate(value, language, options = { dateStyle: 'long' }) {
  const locale = language === 'es' ? 'es-ES' : 'en-GB';
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'));
}
