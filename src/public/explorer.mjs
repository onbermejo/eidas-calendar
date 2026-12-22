// The calendar view: one month, its days, the agenda beside it and the table of years. Everything is read from the
// rows of the list, so the page works without this script and holds each text only once.
import { distance } from './filters.mjs';
import { clamp, countByMonth, monthWeeks, moveDate, nearestMonth, nextDate, shiftMonth } from './month.mjs';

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
  }).filter((event) => !acts.includes(event.kind));
  const root = document.querySelector('[data-explorer]');
  const find = (selector) => root.querySelector(selector);
  const words = root.dataset;
  const now = () => today().EU;

  // The calendar runs from the wallet deadline to the last date.
  const first = words.from;
  const dates = events.filter((event) => event.date >= first);
  const last = dates.map((event) => event.date).sort().at(-1);
  const months = { first: first.slice(0, 7), last: last.slice(0, 7) };
  const inRange = (date) => date >= first && date <= last;

  const monthField = find('[data-month-field]');
  const yearField = find('[data-year-field]');
  const asked = new URLSearchParams(location.search).get('date') ?? '';
  let month;
  let day;
  let focused;

  const visible = () => {
    const topic = find('[name="explorer-topic"]:checked').value;
    return dates.filter((event) => !topic || event.topics.split(' ').includes(topic));
  };

  function dayCell(date, list) {
    if (!date) return node('td', { className: 'outside' });
    const number = node('span', { className: 'day-number', textContent: Number(date.slice(-2)) });
    const cell = node('td');
    if (date === now()) cell.classList.add('today');
    if (!inRange(date)) {
      cell.classList.add('closed');
      cell.append(number);
      return cell;
    }
    const button = node('button', { type: 'button', className: list.length ? 'day busy' : 'day', tabIndex: date === focused ? 0 : -1 }, number);
    button.dataset.date = date;
    button.setAttribute('aria-pressed', String(date === day));
    button.setAttribute('aria-label', say(date, { dateStyle: 'full' }) + ': ' + (list.map((event) => event.name).join('; ') || words.free));
    for (const event of list.slice(0, maxChips)) {
      const chip = node('span', { className: 'chip', textContent: event.name });
      chip.dataset.kind = event.kind;
      button.append(chip);
    }
    if (list.length > maxChips) button.append(node('span', { className: 'chip-more', textContent: '+' + (list.length - maxChips) + ' ' + words.more }));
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

  function agendaItem(event) {
    const tag = node('span', { className: 'tag', textContent: event.label });
    tag.dataset.kind = event.kind;
    const when = node('p', { className: 'agenda-when' }, node('strong', { textContent: say(event.date, { day: 'numeric', month: 'short' }) }), ' ', tag);
    const current = today()[event.jurisdiction];
    if (event.status !== 'cancelled' && event.date >= current) when.append(' ', node('span', { className: 'agenda-distance', textContent: distance(event.date, current, lang) }));
    return node('li', {}, when, node('h4', {}, node('a', { href: event.href, textContent: event.name })), node('p', { textContent: event.what }));
  }

  function drawAgenda(list) {
    find('[data-agenda-title]').textContent = day ? say(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : monthName(month);
    find('[data-whole-month]').hidden = !day;
    const shown = list.filter((event) => (day ? event.date === day : event.date.startsWith(month)));
    find('[data-agenda]').replaceChildren(...shown.map(agendaItem));
    if (shown.length) return;
    const from = day ?? month;
    const near = list.find((event) => event.date > from) ?? list.findLast((event) => event.date < from);
    const empty = node('li', { className: 'agenda-empty' }, node('p', { textContent: day ? words.free : words.empty }));
    if (near) {
      const button = node('button', { type: 'button', className: 'button secondary', textContent: (near.date > from ? words.next : words.last) + ': ' + say(near.date, { dateStyle: 'long' }) });
      button.dataset.go = near.date;
      empty.append(button);
    }
    find('[data-agenda]').append(empty);
  }

  function drawYears(counts) {
    const start = Number(first.slice(0, 4));
    find('[data-years]').replaceChildren(...Array.from({ length: Number(last.slice(0, 4)) - start + 1 }, (_, offset) => {
      const cells = Array.from({ length: 12 }, (_, index) => {
        const key = start + offset + '-' + String(index + 1).padStart(2, '0');
        const count = counts.get(key) ?? 0;
        const cell = node('td');
        if (key < months.first || key > months.last) cell.classList.add('closed');
        if (key === now().slice(0, 7)) cell.classList.add('today');
        if (count || key === month) {
          const button = node('button', { type: 'button', textContent: count || '·' });
          button.dataset.month = key;
          button.dataset.level = Math.min(count, 4);
          button.setAttribute('aria-label', monthName(key) + ': ' + count + ' ' + (count === 1 ? words.one : words.many));
          if (key === month) button.setAttribute('aria-current', 'true');
          cell.append(button);
        }
        return cell;
      });
      return node('tr', {}, node('th', { scope: 'row', textContent: start + offset }), ...cells);
    }));
  }

  function draw() {
    const list = visible();
    const counts = countByMonth(list);
    const [year, number] = month.split('-');
    yearField.value = year;
    for (const option of monthField.options) option.disabled = year + '-' + option.value < months.first || year + '-' + option.value > months.last;
    monthField.value = number;
    find('[data-today]').hidden = !inRange(now());
    find('[data-previous]').disabled = month <= months.first;
    find('[data-following]').disabled = month >= months.last;
    for (const button of root.querySelectorAll('[data-jump]')) button.disabled = !nearestMonth(counts, month, Number(button.dataset.jump));
    if (!focused?.startsWith(month)) focused = day ?? clamp(list.find((event) => event.date.startsWith(month))?.date ?? month + '-01', first, last);
    find('[data-month-body]').replaceChildren(...monthWeeks(month).map((week) =>
      node('tr', {}, ...week.map((date) => dayCell(date, list.filter((event) => event.date === date))))));
    drawAgenda(list);
    drawYears(counts);
  }

  function show(target, { selected, focus } = {}) {
    month = clamp(target, months.first, months.last);
    day = selected;
    if (selected) focused = selected;
    draw();
    const url = new URL(location.href);
    url.searchParams.set('date', day ?? month);
    history.replaceState(history.state, '', url);
    if (focus) root.querySelector(focus)?.focus();
  }
  const showDay = (date) => show(date.slice(0, 7), { selected: date, focus: `[data-date="${date}"]` });

  root.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const { date, go, jump, month: target } = button.dataset;
    if (date) {
      showDay(date);
      // On a phone the agenda is below the grid: bring its heading into view.
      const heading = find('[data-agenda-title]');
      if (heading.getBoundingClientRect().bottom > innerHeight - 120) heading.scrollIntoView({ block: 'center' });
    } else if (go) showDay(go);
    else if (target) show(target, { focus: `[data-month="${target}"]` });
    else if (jump) show(nearestMonth(countByMonth(visible()), month, Number(jump)));
    else if ('previous' in button.dataset) show(shiftMonth(month, -1));
    else if ('following' in button.dataset) show(shiftMonth(month, 1));
    else if ('today' in button.dataset) showDay(now());
    else if ('wholeMonth' in button.dataset) show(month, { focus: '[data-agenda] a' });
  });
  root.addEventListener('change', (event) => {
    if (event.target === monthField || event.target === yearField) show(yearField.value + '-' + monthField.value);
    else draw();
  });
  find('[data-month-body]').addEventListener('keydown', (event) => {
    const { date } = event.target.dataset;
    const moved = date && !event.altKey && !event.ctrlKey && !event.metaKey && moveDate(date, event.key);
    if (!moved) return;
    event.preventDefault();
    focused = clamp(moved, first, last);
    if (!focused.startsWith(month)) show(focused.slice(0, 7), { focus: `[data-date="${focused}"]` });
    else {
      event.target.tabIndex = -1;
      const button = find(`[data-date="${focused}"]`);
      button.tabIndex = 0;
      button.focus();
    }
  });

  function drawNext() {
    const card = document.querySelector('[data-next]');
    const next = nextDate(events, today());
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

  // Open the day or the month in the address, or else the day of the next date.
  if (/^\d{4}-(?:0[1-9]|1[0-2])(?:-\d\d)?$/.test(asked)) {
    month = clamp(asked.slice(0, 7), months.first, months.last);
    if (inRange(asked) && monthWeeks(month).flat().includes(asked)) day = asked;
  } else {
    day = nextDate(dates, today())?.event.date ?? last;
    month = day.slice(0, 7);
  }
  draw();
  drawNext();
  return () => {
    draw();
    drawNext();
  };
}
