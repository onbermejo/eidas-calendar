// Month arithmetic on 'YYYY-MM' and 'YYYY-MM-DD' strings. No time zones are involved.
const pad = (value) => String(value).padStart(2, '0');

export function shiftMonth(month, amount) {
  const [year, number] = month.split('-').map(Number);
  const index = year * 12 + number - 1 + amount;
  return Math.floor(index / 12) + '-' + pad(index % 12 + 1);
}

// Weeks from Monday to Sunday. Days outside the month are null.
export function monthWeeks(month) {
  const [year, number] = month.split('-').map(Number);
  const first = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length }, (_, index) => month + '-' + pad(index + 1))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, index) => cells.slice(index * 7, index * 7 + 7));
}

export const clamp = (value, first, last) => (value < first ? first : value > last ? last : value);

function addDays(date, amount) {
  const moved = new Date(date + 'T00:00:00Z');
  moved.setUTCDate(moved.getUTCDate() + amount);
  return moved.toISOString().slice(0, 10);
}

// The day a key leads to in the grid, or undefined for any other key.
export function moveDate(date, key) {
  const weekday = (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday };
  if (key in steps) return addDays(date, steps[key]);
  if (key !== 'PageUp' && key !== 'PageDown') return undefined;
  const month = shiftMonth(date.slice(0, 7), key === 'PageUp' ? -1 : 1);
  const days = monthWeeks(month).flat().filter(Boolean);
  return days[Math.min(Number(date.slice(-2)), days.length) - 1];
}

export function countByMonth(events) {
  const counts = new Map();
  for (const { date } of events) counts.set(date.slice(0, 7), (counts.get(date.slice(0, 7)) ?? 0) + 1);
  return counts;
}

// The nearest month with dates in one direction, or undefined.
export function nearestMonth(counts, from, direction) {
  const months = [...counts.keys()].sort();
  return direction > 0 ? months.find((month) => month > from) : months.findLast((month) => month < from);
}

// The first date not yet past. On a day with several, the highlighted one goes first, then deadlines.
export function nextDate(events, today) {
  const rank = (event) => (event.highlight ? 0 : event.kind === 'deadline' ? 1 : 2);
  const upcoming = events.filter((event) => event.status === 'confirmed' && event.date >= today[event.jurisdiction]);
  const date = upcoming.map((event) => event.date).sort()[0];
  const sameDay = upcoming.filter((event) => event.date === date).sort((a, b) => rank(a) - rank(b));
  return sameDay.length ? { event: sameDay[0], others: sameDay.length - 1 } : undefined;
}
