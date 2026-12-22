// Compares the calendar with what the official services list. Everything here is pure: the downloads are in
// scripts/check-sources.mjs. The rule is that no date goes unexplained: each date that an act sets is either an
// event that cites the act, or has a written reason in data/source-watch.json.
import { isCivilDate } from './dates.mjs';

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October',
  'November', 'December'];
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const topic = /identidad digital|cartera europea|servicios? electr[oó]nicos? de confianza|servicios de confianza|identificaci[oó]n electr[oó]nica|firma electr[oó]nica|910\/2014|2024\/1183/i;

export function celexOf(source) {
  return decodeURIComponent(source.url.en).match(/CELEX:([^&#]+)/)?.[1];
}

export function plainText(markup) {
  return markup.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, hex, code) => String.fromCodePoint(parseInt(code, hex ? 16 : 10)))
    .replace(/&(\w+);/g, (whole, name) => entities[name] ?? whole).replace(/\s+/g, ' ').trim();
}

// Dates later than the publication of the act, with the words around the first mention.
export function laterDates(text, published) {
  const found = new Map();
  const written = new RegExp('\\b(\\d{1,2}) (' + months.join('|') + ') (\\d{4})\\b|\\b(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})\\b', 'g');
  for (const match of text.matchAll(written)) {
    const [day, month, year] = match[1] ? [match[1], months.indexOf(match[2]) + 1, match[3]] : match.slice(4, 7);
    const date = [year, String(month).padStart(2, '0'), day.padStart(2, '0')].join('-');
    if (!isCivilDate(date) || date <= published || found.has(date)) continue;
    found.set(date, text.slice(Math.max(0, match.index - 140), match.index + match[0].length + 60).trim());
  }
  return found;
}

export function gazetteItems(summary) {
  const items = [];
  const visit = (value) => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') {
      if (value.identificador && value.titulo) items.push({ id: value.identificador, title: value.titulo });
      Object.values(value).forEach(visit);
    }
  };
  // Section 1 holds the general provisions, where laws and royal decrees appear.
  for (const issue of [summary.data.sumario.diario].flat()) {
    visit([issue.seccion].flat().filter((section) => section?.codigo === '1'));
  }
  return items;
}

// Countries with a wallet in one of the signed lists of the Commission. Only the contents are read, not the signature.
export function listedCountries(jws) {
  const list = JSON.parse(Buffer.from(jws.trim().split('.')[1] ?? '', 'base64url').toString('utf8') || '{}').LoCW;
  if (!list?.ListAndSchemeInformation) throw new Error('A list of wallets has an unknown format');
  return (list.CertifiedWalletList ?? []).map((entry) => entry.CountryCode).sort();
}

export function review({ data, reviewed, acts, corrections, documents, law, gazette, wallets = {} }) {
  const findings = [];
  const add = (id, message) => findings.push({ id, message });
  const sources = new Map(Object.entries(data.sources).map(([id, source]) => [celexOf(source), id]).filter(([celex]) => celex));
  const listed = new Set(acts.map((act) => act.celex));
  for (const celex of reviewed.acts) {
    if (!listed.has(celex)) throw new Error('The official service no longer lists ' + celex + '. Its answer may be incomplete');
    if (!sources.has(celex)) add(celex, 'Reviewed act without a source in the calendar.');
  }
  for (const act of acts) {
    const source = sources.get(act.celex);
    if (!reviewed.acts.includes(act.celex)) add(act.celex, 'New act: ' + act.title);
    const covered = new Set(data.events.filter((event) => event.references.some((reference) => reference.source === source))
      .map((event) => event.date));
    const dates = new Map([act.published, ...act.dates].map((date) => [date, 'Stated in the official record of the act.']));
    for (const [date, words] of laterDates(act.text, act.published)) if (!dates.has(date)) dates.set(date, '“…' + words + '…”');
    for (const [date, words] of [...dates].sort()) {
      if (!covered.has(date) && !reviewed.dates[act.celex]?.[date]) add(act.celex, 'Date outside the calendar, ' + date + '. ' + words);
    }
  }
  for (const { celex, title } of corrections) {
    if (!sources.has(celex) && !reviewed.documents.includes(celex)) add(celex, 'Correction that affects the English or Spanish text: ' + title);
  }
  for (const { celex, title } of documents) {
    if (!sources.has(celex) && !listed.has(celex) && !reviewed.documents.includes(celex)) add(celex, 'Recent document: ' + title);
  }
  if (law.updated !== reviewed.law.updated) {
    add(law.id, 'The BOE updated its consolidated text on ' + law.updated + '. The review covers ' + reviewed.law.updated + '.');
  }
  for (const [list, countries] of Object.entries(wallets)) {
    if (countries.join() !== reviewed.wallets[list].join()) {
      add('wallets', 'The list of ' + list + ' wallets has changed: ' + (countries.join(', ') || 'none') + '. Review data/countries.json and the page of the wallet deadline.');
    }
  }
  for (const { id, title } of gazette) {
    if (topic.test(title) && !reviewed.documents.includes(id)) add(id, 'BOE, general provisions: ' + title);
  }
  return findings;
}
