// The month grid, the agenda beside it, the table of years and the next date. Everything is read from the rows of
// the list, so the page works without this script and holds each text only once.
import { distance } from './filters.mjs';
import { countByMonth, monthWeeks, nearestMonth, nextDate, shiftMonth } from './month.mjs';

const lang = document.documentElement.lang;
const locale = lang === 'es' ? 'es-ES' : 'en-GB';
const acts = ['publication', 'entry-into-force'];
const maxChips = 2;

const say = (value, options) => {
  const text = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'));
  return text[0].toUpperCase() + text.slice(1);
};
const monthName = (month) => say(month + '-01', { month: 'long', year: 'numeric' });

function node(tag, properties = {}, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

export function startExplorer(rows, today) {
  const events = rows.map((row) => {
    const anchor = row.querySelector('h3 a');
    return { ...row.dataset, highlight: 'highlight' in row.dataset, name: anchor.textContent, href: anchor.href,
      what: row.querySelector('.plain').textContent, label: row.querySelector('.tag').textContent };
  });
  const root = document.querySelector('[data-explorer]');
  const find = (selector) => root.querySelector(selector);
  const showActs = find('[data-acts]');
  const now = () => today().EU;
  const asked = new URLSearchParams(location.search).get('month');
  let month = /^\d{4}-(?:0[1-9]|1[0-2])$/.test(asked) ? asked : now().slice(0, 7);
  let day;

  const visible = () => {
    const topic = find('[name="explorer-topic"]:checked').value;
    return events.filter((event) => (showActs.checked || !acts.includes(event.kind)) && (!topic || event.topics.split(' ').includes(topic)));
  };

  function dayCell(date, list) {
    if (!date) return node('td', { className: 'outside' });
    const number = node('span', { className: 'day-number', textContent: Number(date.slice(-2)) });
    const cell = node('td');
    if (date === now()) cell.classList.add('today');
    if (!list.length) {
      cell.append(number);
      return cell;
    }
    const button = node('button', { type: 'button', className: 'day' }, number);
    button.dataset.date = date;
    button.setAttribute('aria-pressed', String(date === day));
    button.setAttribute('aria-label', say(date, { dateStyle: 'full' }) + ': ' + list.map((event) => event.name).join('; '));
    for (const event of list.slice(0, maxChips)) {
      const chip = node('span', { className: 'chip', textContent: event.name });
      chip.dataset.kind = event.kind;
      button.append(chip);
    }
    if (list.length > maxChips) button.append(node('span', { className: 'chip-more', textContent: '+' + (list.length - maxChips) + ' ' + root.dataset.more }));
    const dots = node('span', { className: 'dots' });
    for (const event of list.slice(0, 4)) {
      const dot = node('i');
      dot.dataset.kind = event.kind;
      dots.append(dot);
    }
    button.append(dots);
    cell.append(button);
    return cell;
  }

  function drawAgenda(list) {
    find('[data-agenda-title]').textContent = day ? say(day, { weekday: 'long', day: 'numeric', month: 'long' }) : monthName(month);
    find('[data-whole-month]').hidden = !day;
    const shown = list.filter((event) => (day ? event.date === day : event.date.startsWith(month)));
    find('[data-agenda]').replaceChildren(...shown.map((event) => {
      const tag = node('span', { className: 'tag', textContent: event.label });
      tag.dataset.kind = event.kind;
      const when = node('p', { className: 'agenda-when' }, node('strong', { textContent: say(event.date, { day: 'numeric', month: 'short' }) }), ' ', tag);
      const current = today()[event.jurisdiction];
      if (event.status !== 'cancelled' && event.date >= current) when.append(' ', node('span', { className: 'agenda-distance', textContent: distance(event.date, current, lang) }));
      return node('li', {}, when, node('h4', {}, node('a', { href: event.href, textContent: event.name })), node('p', { textContent: event.what }));
    }));
    if (!shown.length) find('[data-agenda]').append(node('li', { className: 'agenda-empty', textContent: root.dataset.empty }));
  }

  function drawYears(counts) {
    const known = [...counts.keys(), month].map((key) => Number(key.slice(0, 4)));
    const first = Math.min(...known);
    find('[data-years]').replaceChildren(...Array.from({ length: Math.max(...known) - first + 1 }, (_, index) => {
      const year = first + index;
      const cells = Array.from({ length: 12 }, (_, index) => {
        const key = year + '-' + String(index + 1).padStart(2, '0');
        const count = counts.get(key) ?? 0;
        const cell = node('td');
        if (key === now().slice(0, 7)) cell.classList.add('today');
        if (count || key === month) {
          const button = node('button', { type: 'button', textContent: count || '·' });
          button.dataset.month = key;
          button.dataset.level = Math.min(count, 4);
          button.setAttribute('aria-label', monthName(key) + ': ' + count + ' ' + (count === 1 ? root.dataset.one : root.dataset.many));
          if (key === month) button.setAttribute('aria-current', 'true');
          cell.append(button);
        }
        return cell;
      });
      return node('tr', {}, node('th', { scope: 'row', textContent: year }), ...cells);
    }));
  }

  function draw() {
    const list = visible();
    const counts = countByMonth(list);
    find('[data-month-title]').textContent = monthName(month);
    find('[data-month-body]').replaceChildren(...monthWeeks(month).map((week) =>
      node('tr', {}, ...week.map((date) => dayCell(date, list.filter((event) => event.date === date))))));
    for (const button of root.querySelectorAll('[data-jump]')) button.disabled = !nearestMonth(counts, month, Number(button.dataset.jump));
    for (const item of root.querySelectorAll('.legend li')) item.hidden = !showActs.checked && acts.includes(item.dataset.kind);
    drawAgenda(list);
    drawYears(counts);
  }

  function go(target, { selected, focus } = {}) {
    month = target;
    day = selected;
    draw();
    const url = new URL(location.href);
    url.searchParams.set('month', month);
    history.replaceState(history.state, '', url);
    if (focus) root.querySelector(focus)?.focus();
  }

  root.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const { date, jump, month: target } = button.dataset;
    if (date) {
      go(month, { selected: date === day ? undefined : date, focus: `[data-date="${date}"]` });
      // On a phone the agenda is below the grid: bring its heading into view.
      const heading = find('[data-agenda-title]');
      if (heading.getBoundingClientRect().bottom > innerHeight - 120) heading.scrollIntoView({ block: 'center' });
    } else if (target) go(target, { focus: `[data-month="${target}"]` });
    else if (jump) go(nearestMonth(countByMonth(visible()), month, Number(jump)));
    else if ('previous' in button.dataset) go(shiftMonth(month, -1));
    else if ('following' in button.dataset) go(shiftMonth(month, 1));
    else if ('today' in button.dataset) go(now().slice(0, 7));
    else if ('wholeMonth' in button.dataset) go(month, { focus: '[data-agenda] a' });
  });
  root.addEventListener('change', () => {
    day = undefined;
    draw();
  });

  function drawNext() {
    const card = document.querySelector('[data-next]');
    const next = nextDate(events.filter((event) => !acts.includes(event.kind)), today());
    card.hidden = !next;
    if (!next) return;
    const { event, others } = next;
    const days = Math.round((Date.parse(event.date) - Date.parse(today()[event.jurisdiction])) / 86_400_000);
    const pick = (values, one) => values.split('|')[one ? 0 : 1];
    const set = (name, text) => { card.querySelector(`[data-next-${name}]`).textContent = text; };
    set('before', days ? pick(card.dataset.remaining, days === 1) : '');
    set('days', days || card.dataset.today);
    set('unit', days ? pick(card.dataset.day, days === 1) : '');
    set('date', say(event.date, { dateStyle: 'full' }));
    set('what', event.what);
    set('others', others ? pick(card.dataset.sameDay, others === 1).replace('{n}', others) : '');
    Object.assign(card.querySelector('[data-next-link]'), { textContent: event.name, href: event.href });
  }

  root.hidden = false;
  draw();
  drawNext();
  return () => {
    draw();
    drawNext();
  };
}
