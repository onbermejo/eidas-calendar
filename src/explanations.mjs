// Plain-language explanations for readers who are not lawyers. They live apart from the dataset: rewording one
// never changes a calendar entry that people have already subscribed to.
import { formatDate, isCivilDate } from './dates.mjs';
import { labels } from './labels.mjs';

const fields = ['name', 'what', 'now', 'you', 'otherwise'];
const maxWords = 75;
const filled = (value) => ['en', 'es'].every((lang) => typeof value?.[lang] === 'string' && value[lang].trim() === value[lang]
  && value[lang].length > 0 && value[lang].split(/\s+/).length <= maxWords);

export const walletStatuses = ['available', 'pilot', 'announced', 'national-app', 'no-date', 'unknown'];
export const memberStates = ['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU',
  'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK'];

// The publication and the entry into force of an act share one text about the act itself.
export const isAct = (item) => ['publication', 'entry-into-force'].includes(item.kind);

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

export function validateExplanations(data, guide) {
  for (const item of [...data.events, ...data.uncertainties]) {
    const record = guide.records[item.id];
    if (record || !isAct(item)) {
      assert(record && fields.every((field) => filled(record[field])) && (!record.where || filled(record.where)),
        'Missing or invalid plain explanation for ' + item.id);
    } else {
      const act = guide.acts[item.references[0].source];
      assert(act && filled(act.about) && filled(guide.duties[act.duty]), 'Missing plain explanation of the act for ' + item.id);
    }
  }
  return guide;
}

export function validateCountries(wallets) {
  assert(isCivilDate(wallets.checkedOn), 'Invalid check date for the countries');
  assert(JSON.stringify(wallets.countries.map(({ code }) => code)) === JSON.stringify(memberStates), 'Expected the 27 Member States in order');
  for (const list of ['certified', 'candidates', 'rollout']) assert(wallets.lists[list]?.startsWith('https://'), 'Missing official list: ' + list);
  for (const { code, status, when, fact, source } of wallets.countries) {
    assert(walletStatuses.includes(status) && filled(fact) && (!when || filled(when)), 'Invalid status or text for ' + code);
    assert(status === 'unknown' ? !source || source.startsWith('https://') : source?.startsWith('https://'), 'Missing source for ' + code);
  }
  return wallets;
}

export const countryName = (code, lang) => new Intl.DisplayNames(lang, { type: 'region' }).of(code);

export function explain(item, data, guide, lang) {
  const t = labels[lang];
  const record = guide.records[item.id];
  const where = t.whereDefault[item.jurisdiction];
  if (record) {
    return { name: record.name[lang], what: record.what[lang], now: record.now[lang], you: record.you[lang],
      where: record.where?.[lang] ?? where, otherwise: record.otherwise[lang], highlight: Boolean(record.highlight) };
  }
  const { source } = item.references[0];
  const { about, duty } = guide.acts[source];
  const published = item.kind === 'publication';
  const past = item.date <= data.reviewedOn;
  const entry = data.events.find((event) => event.kind === 'entry-into-force' && event.references[0].source === source && event.status === 'confirmed');
  const later = !published && data.events.some((event) => !isAct(event) && event.date > item.date && event.references[0].source === source);
  return {
    name: item.title[lang],
    what: t.actDay[item.kind][item.jurisdiction] + ' ' + about[lang],
    now: published ? t.published + (entry ? ' ' + (entry.date <= data.reviewedOn ? t.enteredOn : t.entersOn).replace('{date}', formatDate(entry.date, lang)) : '')
      : (past ? t.inForce : t.notYetInForce) + (later ? ' ' + t.laterParts : ''),
    where,
    otherwise: published && duty !== 'none' ? t.publicationBinds : guide.duties[duty][lang],
    highlight: false,
  };
}
