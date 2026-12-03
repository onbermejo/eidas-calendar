import { jurisdictionDate } from './dates.mjs';
import { selectDates } from './filters.mjs';

const form = document.querySelector('.filters');
const list = document.querySelector('[data-timeline]');
const rows = [...list.children];
const count = document.querySelector('.result-count');
const empty = document.querySelector('.empty');
let showingPast = false;
let displayedDay;

function localToday() {
  const now = new Date();
  return { EU: jurisdictionDate('EU', now), ES: jurisdictionDate('ES', now) };
}

function refresh() {
  const filters = Object.fromEntries(new FormData(form));
  displayedDay = localToday();
  const matches = new Set(selectDates(rows.map((row) => row.dataset), filters, displayedDay));
  const past = filters.period === 'past';
  if (showingPast !== past) {
    for (const row of past ? [...rows].reverse() : rows) list.append(row);
    showingPast = past;
  }
  for (const row of rows) row.hidden = !matches.has(row.dataset);
  const label = matches.size === 1 ? count.dataset.one : count.dataset.many;
  count.textContent = matches.size + ' ' + label;
  empty.hidden = matches.size > 0;
}

form.addEventListener('submit', (event) => event.preventDefault());
form.addEventListener('input', refresh);
form.addEventListener('reset', () => setTimeout(refresh, 0));
window.addEventListener('pageshow', refresh);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh();
});
refresh();
form.hidden = false;
setInterval(() => {
  const today = localToday();
  if (today.EU !== displayedDay.EU || today.ES !== displayedDay.ES) refresh();
}, 60_000);

const subscription = document.querySelector('[data-subscription]');
const feed = document.querySelector('link[type="text/calendar"]');
if (new URL(feed.href).protocol === 'https:') {
  subscription.querySelector('[data-subscription-note]').hidden = true;
  subscription.querySelector('.subscription-tools').hidden = false;
  const address = subscription.querySelector('input');
  const copy = subscription.querySelector('[data-copy]');
  const status = subscription.querySelector('[role="status"]');
  address.value = feed.href;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(address.value);
      status.textContent = copy.dataset.copied;
    } catch {
      address.focus();
      address.select();
      status.textContent = copy.dataset.copyFailed;
    }
  });
}
