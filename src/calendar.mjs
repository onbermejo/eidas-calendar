import { isDeepStrictEqual } from 'node:util';
import { addCivilDate, isCivilDate } from './dates.mjs';
import { topics } from './feeds.mjs';
import { eventLines } from './ics.mjs';

export const kinds = ['deadline', 'application', 'transition-end', 'entry-into-force', 'publication', 'consultation'];
const jurisdictions = ['EU', 'ES'];
const officialHosts = new Set([
  'eur-lex.europa.eu', 'www.boe.es', 'boe.es', 'digital.gob.es', 'digital-strategy.ec.europa.eu', 'ec.europa.eu',
]);
const sourceTypes = ['law', 'notice', 'guidance', 'proposal'];
const primaryTypes = { consultation: ['notice'], publication: ['law', 'notice'] };
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const version = /^\d+\.\d+\.\d+$/;
const utcStamp = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\dZ$/;
const text = (value) => typeof value === 'string' && value.trim().length > 0 && value.isWellFormed()
  && !/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(value);
const localized = (value) => ['en', 'es'].every((lang) => text(value?.[lang]));
const articleKey = (article) => article.normalize('NFKC').toLowerCase()
  .replace(/\.(?=\s|$)/g, '').replace(/\p{Dash_Punctuation}/gu, '-')
  .replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').trim();

function assert(ok, message) {
  if (!ok) throw new Error(message);
}

export function sortedEvents(events) {
  return [...events].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

// Releases before 1.1.0 had no topics and no site address. They are only read to compare them with a newer one.
export function validateCalendar(data, { archived = false } = {}) {
  assert(data.schemaVersion === 1 && version.test(data.version) && isCivilDate(data.reviewedOn), 'Invalid release metadata');
  assert(archived || (typeof data.site === 'string' && /^https:\/\/[^?#]+\/$/.test(data.site)), 'Invalid site address');
  assert(data.sources && Object.keys(data.sources).length, 'Missing official source registry');
  assert(Array.isArray(data.events) && Array.isArray(data.uncertainties), 'Expected events and uncertainties');
  for (const [id, source] of Object.entries(data.sources)) {
    assert(slug.test(id) && localized(source.label) && localized(source.url)
      && sourceTypes.includes(source.type), 'Invalid source ' + id);
    for (const address of Object.values(source.url)) {
      const url = new URL(address);
      assert(url.protocol === 'https:' && officialHosts.has(url.hostname) && !url.username
        && !url.password && !url.port && url.href === address, 'Expected a canonical official URL for ' + id);
    }
  }

  const ids = new Set();
  for (const item of [...data.events, ...data.uncertainties]) {
    assert(typeof item.id === 'string' && slug.test(item.id) && !ids.has(item.id), 'Invalid or duplicate ID ' + item.id);
    ids.add(item.id);
    assert(jurisdictions.includes(item.jurisdiction) && isCivilDate(item.reviewedOn)
      && item.reviewedOn <= data.reviewedOn, 'Invalid scope or review date for ' + item.id);
    assert((archived && !item.topics) || (Array.isArray(item.topics) && item.topics.length && new Set(item.topics).size === item.topics.length
      && item.topics.every((topic) => topics.includes(topic))), 'Invalid topics for ' + item.id);
    assert(['title', 'audience', 'obligation'].every((key) => localized(item[key])), 'Missing bilingual text for ' + item.id);
    assert(Array.isArray(item.references) && item.references.length && item.references.every((reference) =>
      Object.hasOwn(data.sources, reference.source) && localized(reference.article)), 'Missing official references for ' + item.id);
  }

  const byId = new Map(data.events.map((event) => [event.id, event]));
  const keys = new Set();
  for (const event of data.events) {
    const { id, jurisdiction, date, kind, status, sequence, revisedAt, basis, references } = event;
    assert(kinds.includes(kind) && isCivilDate(date) && date < '9999-12-31'
      && ['confirmed', 'cancelled'].includes(status), 'Invalid dated event ' + id);
    if (Object.hasOwn(event, 'dateRole') || Object.hasOwn(event, 'dateNote')) {
      assert(kind === 'deadline' && event.dateRole === 'reference' && localized(event.dateNote),
        'Expected a bilingual reference-date note for ' + id);
    }
    assert(Number.isInteger(sequence) && sequence >= 0 && sequence <= 2147483647 && typeof revisedAt === 'string'
      && utcStamp.test(revisedAt) && isCivilDate(revisedAt.slice(0, 10))
      && revisedAt.slice(0, 10) <= event.reviewedOn, 'Invalid calendar revision for ' + id);
    assert(status !== 'cancelled' || (sequence > 0 && localized(event.changeNote)), 'Missing cancellation revision or reason for ' + id);
    assert(status !== 'confirmed' || !Object.hasOwn(event, 'changeNote') || localized(event.changeNote), 'Invalid revision note for ' + id);
    const key = JSON.stringify([jurisdiction, kind, date, references[0].source, articleKey(references[0].article.en)]);
    assert(!keys.has(key), 'Duplicate milestone ' + id);
    keys.add(key);
    assert((primaryTypes[kind] ?? ['law']).includes(data.sources[references[0].source].type), 'Invalid primary source for ' + id);
    if (basis && status === 'confirmed') {
      assert(basis.type === 'calculated' && ['days', 'months'].includes(basis.unit)
        && Number.isInteger(basis.amount) && basis.amount > 0 && basis.amount <= 400
        && Array.isArray(basis.anchors) && basis.anchors.length && new Set(basis.anchors).size === basis.anchors.length,
      'Invalid date basis for ' + id);
      const anchors = basis.anchors.map((anchor) => byId.get(anchor));
      assert(anchors.every((anchor) => anchor?.status === 'confirmed' && anchor.date < date
        && ['publication', 'entry-into-force'].includes(anchor.kind)), 'Invalid date anchor for ' + id);
      assert(addCivilDate(anchors.map((anchor) => anchor.date).sort().at(-1), basis.unit, basis.amount) === date,
        'Date does not match the cited trigger for ' + id);
    }
  }

  for (const item of data.uncertainties) {
    assert(['draft', 'conditional', 'interpretation', 'closed'].includes(item.status)
      && !['date', 'dateRole', 'dateNote', 'sequence', 'revisedAt'].some((key) => Object.hasOwn(item, key)), 'Invalid undated item: ' + item.id);
  }
  return data;
}

export function validateUpdate(previous, next) {
  validateCalendar(previous, { archived: true });
  validateCalendar(next);
  if (isDeepStrictEqual(previous, next)) return;
  const previousParts = previous.version.split('.').map(Number);
  const difference = next.version.split('.').map(Number).map((part, i) => part - previousParts[i]).find((part) => part !== 0);
  assert(difference > 0 && next.reviewedOn >= previous.reviewedOn, 'Advance the dataset version and preserve the review chronology');

  const nextEvents = new Map(next.events.map((event) => [event.id, event]));
  const nextUncertainties = new Set(next.uncertainties.map((item) => item.id));
  for (const old of previous.uncertainties) {
    assert(nextUncertainties.has(old.id) || nextEvents.has(old.id), 'Keep the existing detail URL for ' + old.id);
  }
  for (const old of previous.events) {
    const current = nextEvents.get(old.id);
    assert(current, 'Keep the existing UID and publish a cancellation for ' + old.id);
    const payload = (event, data) => ['es', 'en'].flatMap((lang) => eventLines(event, data, lang)).filter((line) => !/^(?:SEQUENCE|DTSTAMP|LAST-MODIFIED):/.test(line));
    const changed = !isDeepStrictEqual(payload(old, previous), payload(current, next));
    assert(current.sequence >= old.sequence && current.revisedAt >= old.revisedAt
      && current.reviewedOn >= old.reviewedOn, 'Calendar revision went backwards for ' + old.id);
    if (changed || current.sequence !== old.sequence) {
      assert(current.sequence > old.sequence && current.revisedAt > old.revisedAt, 'Advance SEQUENCE and revision time for ' + old.id);
    } else {
      assert(current.revisedAt === old.revisedAt, 'Keep revision time stable when calendar content is unchanged for ' + old.id);
    }
    if (current.status === 'cancelled') {
      assert(current.date === old.date, 'Keep the last calendar date on cancellation for ' + old.id);
    }
  }
}
