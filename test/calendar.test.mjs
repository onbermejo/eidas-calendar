import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { validateCalendar, validateUpdate } from '../src/calendar.mjs';
import { addCivilDate, formatDate, isCivilDate, jurisdictionDate } from '../src/dates.mjs';
import { explain, memberStates, validateCountries, validateExplanations } from '../src/explanations.mjs';
import { validateFeedUpdate } from '../src/feed-update.mjs';
import { feeds } from '../src/feeds.mjs';
import { escapeText, foldLine, makeCalendar } from '../src/ics.mjs';
import { renderPages, renderSitemap } from '../src/pages.mjs';
import { distance, selectDates } from '../src/public/filters.mjs';
import { clamp, countByMonth, monthWeeks, moveDate, nearestMonth, nextDate, shiftMonth } from '../src/public/month.mjs';

const load = async (file) => JSON.parse(await readFile(new URL('../data/' + file, import.meta.url), 'utf8'));
const release = await load('calendar.v1.json');
const guide = await load('explanations.json');
const wallets = await load('countries.json');
const event = (id, data = release) => data.events.find((item) => item.id === id);
const [major, minor, patch] = release.version.split('.').map(Number);
const nextVersion = [major, minor, patch + 1].join('.');
const nextDay = addCivilDate(release.reviewedOn, 'days', 1);
const corrected = (id, update) => {
  const data = structuredClone(release);
  data.version = nextVersion;
  data.reviewedOn = nextDay;
  const entry = event(id, data);
  Object.assign(entry, {
    sequence: entry.sequence + 1, revisedAt: nextDay + 'T10:00:00Z', reviewedOn: nextDay, ...update,
  });
  return data;
};

function readEvents(file) {
  return file.replace(/\r\n[ \t]/g, '').split('BEGIN:VEVENT\r\n').slice(1).map((part) =>
    Object.fromEntries(part.split('END:VEVENT\r\n')[0].trimEnd().split('\r\n').map((line) => {
      const colon = line.indexOf(':');
      return [line.slice(0, colon), line.slice(colon + 1)];
    })));
}

test('release schema identifies official sources and keeps unresolved records undated', () => {
  assert.equal(validateCalendar(release), release);
  assert.ok(release.events.some((entry) => entry.jurisdiction === 'ES'));
  assert.ok(release.events.some((entry) => entry.jurisdiction === 'EU'));
  const draft = release.uncertainties.find((item) => item.id === 'es-wallet-decree');
  assert.equal(draft.status, 'draft');
  assert.ok(!('date' in draft));
  assert.equal(release.uncertainties.find((item) => item.id === 'eu-language-differences-articles-49-and-51').status, 'interpretation');
  const invalid = structuredClone(release);
  invalid.uncertainties[0].date = '2027-01-01';
  assert.throws(() => validateCalendar(invalid), /Invalid undated item/);
});

test('dates for the parent act and original wallet package use OJ publication plus 20 days', () => {
  assert.equal(event('eu-2024-1183-publication').date, '2024-04-30');
  assert.equal(event('eu-2024-1183-entry').date, '2024-05-20');
  for (const id of ['2977', '2979', '2980', '2981', '2982']) {
    assert.equal(event('eu-2024-' + id + '-publication').date, '2024-12-04');
    assert.equal(event('eu-2024-' + id + '-entry').date, '2024-12-24');
  }
});

test('Articles 5a, 45e and 5f use the original 24- or 36-month window', () => {
  const cases = [
    ['eu-wallet-provision', '2026-12-24', '5a(1)', 24],
    ['eu-authentic-source-verification', '2026-12-24', '45e(1)', 24],
    ['eu-private-wallet-acceptance', '2027-12-24', '5f(2)', 36],
  ];
  for (const [id, date, article, period] of cases) {
    const record = event(id);
    assert.equal(record.date, date);
    assert.equal(record.kind, 'deadline');
    assert.equal(record.basis.amount, period);
    assert.ok(record.references[0].article.en.includes(article));
  }
});

test('rejects a deadline that drifts from its official trigger', () => {
  const badDate = corrected('eu-private-wallet-acceptance', { date: '2027-12-31' });
  assert.throws(() => validateCalendar(badDate), /does not match the cited trigger/);
});

test('application is independent from entry into force, including amended provisions', () => {
  assert.equal(event('eu-2025-848-entry').date, '2025-05-27');
  assert.equal(event('eu-2026-1730-entry').date, '2026-08-11');
  assert.equal(event('eu-relying-party-registration-application').date, '2026-12-24');
  assert.equal(event('eu-cross-border-matching-application').date, '2026-12-24');
  assert.equal(event('eu-attribute-attestation-partial-application').date, '2026-08-19');
  assert.equal(event('eu-attribute-verification-amendment-application').date, '2027-01-01');
  assert.equal(event('eu-qwac-standards-application').date, '2027-01-06');
  assert.equal(event('eu-public-signature-format-application').date, '2027-02-23');
  assert.equal(event('eu-wallet-portrait-application').date, '2028-08-11');
  const certificate = event('eu-wallet-registration-cert-validation-application');
  assert.equal(certificate.date, '2028-08-11');
  assert.equal(certificate.references[0].article.en, 'Art. 4(2)(d) and (5)');
});

test('Article 51 transitions and Spanish statutory and public hearing dates stay distinct', () => {
  assert.equal(event('eu-legacy-signature-certificates-transition-end').date, '2026-05-21');
  assert.equal(event('eu-legacy-signature-devices-transition-end').date, '2027-05-21');
  assert.equal(event('eu-qualified-provider-conformity-report').kind, 'deadline');
  assert.match(event('eu-qualified-provider-conformity-report').obligation.en, /Spanish version says before/);
  assert.equal(event('es-wallet-hearing-close').kind, 'consultation');
  assert.equal(event('es-wallet-hearing-close').date, '2026-10-13');
  const report = event('es-trust-provider-activity-report-2027');
  assert.equal(report.date, '2027-02-01');
  assert.match(report.references[0].article.en, /17\(3\).*18\(4\)\(d\)/);
});

test('the 31 March reports remain separate obligations with distinct articles and audiences', () => {
  const records = [
    ['eu-wallet-supervision-report-2027', '46a(6)'],
    ['eu-trust-supervision-report-2027', '46b(6)'],
    ['eu-eidas-statistics-report-2027', '48a(4)'],
  ].map(([id, article]) => {
    const record = event(id);
    assert.equal(record.date, '2027-03-31');
    assert.ok(record.references[0].article.en.includes(article));
    return record;
  });
  assert.equal(new Set(records.map((record) => record.audience.en)).size, records.length);
});

test('rejects duplicate IDs, duplicate legal milestones and unofficial sources', () => {
  const copy = structuredClone(release);
  const first = copy.events[0];
  copy.events.push(structuredClone(first));
  assert.throws(() => validateCalendar(copy), /duplicate ID/);
  copy.events.at(-1).id = 'same-milestone-with-a-different-id';
  assert.throws(() => validateCalendar(copy), /Duplicate milestone/);
  copy.events.pop();
  copy.sources[first.references[0].source].url.es = 'https://example.com/';
  assert.throws(() => validateCalendar(copy), /official URL/);
});

test('civil date arithmetic handles leap days, short months and DST boundaries', () => {
  assert.equal(isCivilDate('2026-02-29'), false);
  assert.equal(isCivilDate('2028-02-29'), true);
  assert.equal(isCivilDate('2028-2-29'), false);
  assert.equal(addCivilDate('2028-02-29', 'days', 1), '2028-03-01');
  assert.equal(addCivilDate('2026-01-31', 'months', 1), '2026-02-28');
  assert.equal(addCivilDate('2026-03-29', 'days', 1), '2026-03-30');
  assert.equal(addCivilDate('2026-12-31', 'days', 1), '2027-01-01');
  assert.equal(formatDate('2026-12-24', 'en'), '24 December 2026');
});

test('upcoming uses the civil date of the jurisdiction and includes the current date', () => {
  const instant = new Date('2026-12-23T23:15:00Z');
  const today = { EU: jurisdictionDate('EU', instant), ES: jurisdictionDate('ES', instant) };
  assert.deepEqual(today, { EU: '2026-12-24', ES: '2026-12-24' });
  assert.equal(jurisdictionDate('ES', new Date('2026-06-20T22:15:00Z')), '2026-06-21');
  const dates = [
    { date: '2026-12-23', jurisdiction: 'EU', status: 'confirmed', kind: 'deadline', index: 'Old deadline' },
    { date: '2026-12-24', jurisdiction: 'EU', status: 'confirmed', kind: 'deadline', index: 'Cartera e identificación' },
    { date: '2026-12-24', jurisdiction: 'ES', status: 'confirmed', kind: 'application', index: 'Cartera' },
    { date: '2027-02-01', jurisdiction: 'ES', status: 'cancelled', kind: 'deadline', index: 'Retirado' },
  ];
  assert.deepEqual(selectDates(dates, { period: 'upcoming', jurisdiction: 'EU', kind: 'deadline', search: 'identificacion cartera' }, today), [dates[1]]);
  assert.deepEqual(selectDates(dates, { period: 'past', search: '' }, today), [dates[0]]);
  assert.deepEqual(selectDates(dates, { period: 'all', jurisdiction: 'ES', search: '' }, today), dates.slice(2));
  assert.deepEqual(selectDates(dates, { period: 'upcoming', search: 'missing' }, today), []);
});

test('feed has stable unique UIDs and deterministic output across rebuild order', () => {
  const feed = makeCalendar(release);
  assert.equal(feed, makeCalendar({ ...release, events: [...release.events].reverse() }));
  const items = readEvents(feed);
  assert.equal(items.length, release.events.length);
  assert.equal(new Set(items.map((item) => item.UID)).size, items.length);
  for (const entry of release.uncertainties) assert.ok(!feed.includes(entry.id + '@'));
});

test('feed uses exclusive all-day DTEND and UTC revision timestamps', () => {
  const sample = 'eu-qwac-standards-application';
  const items = readEvents(makeCalendar(release));
  const item = items.find((item) => item.UID.startsWith(sample + '@'));
  assert.equal(item['DTSTART;VALUE=DATE'], '20270106');
  assert.equal(item['DTEND;VALUE=DATE'], '20270107');
  assert.equal(item.DTSTAMP, item['LAST-MODIFIED']);
  assert.match(item.DTSTAMP, /^\d{8}T\d{6}Z$/);
  for (const entry of items) {
    assert.match(entry['DTSTART;VALUE=DATE'], /^\d{8}$/);
    assert.ok(entry['DTEND;VALUE=DATE'] > entry['DTSTART;VALUE=DATE']);
    assert.ok(Object.keys(entry).every((key) => !key.includes('TZID')));
  }
  const nextYear = corrected(sample, { date: '2027-12-31' });
  const rollover = readEvents(makeCalendar(nextYear)).find((item) => item.UID.startsWith(sample + '@'));
  assert.equal(rollover['DTEND;VALUE=DATE'], '20280101');
});

test('feed folds by UTF-8 bytes with CRLF and escapes calendar TEXT values', () => {
  const mixed = 'a,b;c\\d\r\né\nf\rg';
  assert.equal(escapeText(mixed), 'a\\,b\\;c\\\\d\\né\\nf\\ng');
  const line = 'DESCRIPTION:' + 'á'.repeat(30) + '🪪'.repeat(30);
  const folded = foldLine(line);
  assert.equal(folded.replace(/\r\n /g, ''), line);
  assert.ok(folded.split('\r\n').every((part) => Buffer.byteLength(part) <= 75));
  const feed = makeCalendar(release);
  assert.ok(feed.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(feed.endsWith('END:VCALENDAR\r\n'));
  assert.doesNotMatch(feed.replaceAll('\r\n', ''), /[\r\n]/);
  assert.ok(feed.split('\r\n').every((part) => Buffer.byteLength(part) <= 75));
});

test('a changed date keeps the UID and must advance sequence and timestamp', () => {
  const id = 'eu-qwac-standards-application';
  const next = corrected(id, { date: '2027-02-01' });
  validateUpdate(release, next);
  const find = (data) => readEvents(makeCalendar(data)).find((item) => item.UID.startsWith(id + '@'));
  const original = find(release);
  const change = find(next);
  assert.equal(change.UID, original.UID);
  assert.equal(change.SEQUENCE, String(event(id).sequence + 1));
  assert.equal(change['DTSTART;VALUE=DATE'], '20270201');
  assert.ok(change.DTSTAMP > original.DTSTAMP);
  event(id, next).sequence = event(id).sequence;
  assert.throws(() => validateUpdate(release, next), /Advance SEQUENCE/);
  event(id, next).sequence += 1;
  event(id, next).revisedAt = event(id).revisedAt;
  assert.throws(() => validateUpdate(release, next), /Advance SEQUENCE/);
});

test('cancellation is a tombstone with the same UID and date, and cannot be dropped', () => {
  const id = 'es-trust-provider-activity-report-2027';
  const next = corrected(id, { status: 'cancelled', changeNote: { en: 'Replacement act', es: 'Norma sustitutiva' } });
  validateUpdate(release, next);
  const items = readEvents(makeCalendar(next));
  const cancelled = items.find((item) => item.UID.startsWith(id + '@'));
  assert.equal(cancelled.STATUS, 'CANCELLED');
  assert.equal(cancelled['DTSTART;VALUE=DATE'], '20270201');
  assert.equal(cancelled.SEQUENCE, String(event(id).sequence + 1));
  assert.match(cancelled['DESCRIPTION;LANGUAGE=es'], /Norma sustitutiva/);
  event(id, next).date = '2027-02-02';
  assert.throws(() => validateUpdate(release, next), /Keep the last calendar date/);
  next.events = next.events.filter((item) => item.id !== id);
  assert.throws(() => validateUpdate(release, next), /Keep the existing UID/);
});

test('review-only changes preserve calendar bytes and embedded source edits require a revision', () => {
  const id = 'es-wallet-hearing-close';
  const next = structuredClone(release);
  next.version = nextVersion;
  next.reviewedOn = nextDay;
  event(id, next).reviewedOn = next.reviewedOn;
  validateUpdate(release, next);
  assert.equal(makeCalendar(next), makeCalendar(release));
  next.sources['es-wallet-hearing'].label.en += ' (ministry notice)';
  assert.throws(() => validateUpdate(release, next), /Advance SEQUENCE/);
  next.version = release.version;
  assert.throws(() => validateUpdate(release, next), /Advance the dataset version/);
});

test('both site languages have stable detail pages and working relative internal links under a prefix', () => {
  const pages = renderPages(release, guide, wallets);
  const staticFiles = ['calendar.json', 'styles.css', 'client.mjs', 'explorer.mjs', 'filters.mjs', 'month.mjs', 'dates.mjs', ...Object.values(feeds).flat().map((feed) => feed.path)];
  assert.equal(pages.size, (1 + release.events.length + release.uncertainties.length) * 2);
  for (const [path, html] of pages) {
    assert.match(html, /^<!doctype html>\n<html lang="(?:es|en)">/);
    for (const [, href] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const target = new URL(href.replaceAll('&amp;', '&'), 'https://example.test/preview/' + path);
      if (target.host !== 'example.test') continue;
      assert.ok(target.pathname.startsWith('/preview/'), href + ' from ' + path);
      const relative = target.pathname.slice('/preview/'.length);
      const targetFile = relative.endsWith('/') || !relative ? relative + 'index.html' : relative;
      assert.ok(pages.has(targetFile) || staticFiles.includes(targetFile), href + ' from ' + path);
      if (target.hash) assert.ok(pages.get(targetFile).includes('id="' + target.hash.slice(1) + '"'), href);
    }
  }
  const wallet = pages.get('plazos/eu-wallet-provision/index.html');
  assert.match(wallet, /2026-12-24/);
  assert.match(wallet, /eu-2024-2981-entry/);
  assert.match(wallet, /hreflang="en".*en\/deadlines\/eu-wallet-provision\//);
  assert.match(pages.get('en/deadlines/es-wallet-decree/index.html'), /No confirmed date/);
  const back = (path) => pages.get(path + '/index.html').match(/class="back" href="([^"]+)"/)[1];
  assert.equal(back('plazos/eu-wallet-provision'), '../../?date=2026-12-24#calendar');
  assert.equal(back('plazos/eu-2024-1183-entry'), '../../#calendar');
  assert.equal(back('en/deadlines/es-wallet-decree'), '../../#under-review');
});

test('a frozen release detects incompatible changes from the encoder itself', async () => {
  const frozen = await readFile(new URL('../data/releases/1.0.1.ics', import.meta.url), 'utf8');
  const updated = makeCalendar(release);
  assert.deepEqual(validateFeedUpdate(frozen, updated), { retained: 64, added: release.events.length - 64 });
  assert.throws(() => validateFeedUpdate(frozen, updated.replaceAll('@eidas-calendar.onbermejo.github.io', '@example.test')),
    /Missing previous feed UID/);
  assert.throws(() => validateFeedUpdate(frozen, frozen.replace('STATUS:CONFIRMED', 'STATUS:TENTATIVE')),
    /Invalid feed revision/);
  const referenceUid = 'es-trust-provider-activity-report-2027@eidas-calendar.onbermejo.github.io';
  const before = readEvents(frozen).find((item) => item.UID === referenceUid);
  const after = readEvents(updated).find((item) => item.UID === referenceUid);
  assert.equal(after.STATUS, 'TENTATIVE');
  assert.equal(after['X-EIDAS-DATE-ROLE'], 'REFERENCE');
  assert.match(after['SUMMARY;LANGUAGE=es'], /^Fecha de referencia/);
  assert.ok(Number(after.SEQUENCE) > Number(before.SEQUENCE));
});

test('confirmed application dates include both 2027 acts and the corrected 2025 act', () => {
  for (const id of ['eu-2025-1566-application', 'eu-2025-1567-application']) {
    assert.equal(event(id).date, '2027-08-19');
    assert.equal(event(id).kind, 'application');
  }
  const notification = event('eu-2025-1570-application');
  assert.equal(notification.date, '2025-11-19');
  assert.equal(notification.references[0].source, 'eu-2025-1570-corrigendum');
});

test('normalizes duplicate citation punctuation and rejects ICS-incompatible dates and TEXT', () => {
  const recordId = 'eu-qwac-standards-application';
  const duplicate = structuredClone(release);
  const copy = structuredClone(event(recordId));
  copy.id += '-copy';
  copy.references[0].article.en = '  ARTS 1–2 and Annex ';
  duplicate.events.push(copy);
  assert.throws(() => validateCalendar(duplicate), /Duplicate milestone/);
  copy.references[0].article.en = 'Arts. 12 and Annex';
  assert.doesNotThrow(() => validateCalendar(duplicate));
  assert.throws(() => validateCalendar(corrected(recordId, { date: '9999-12-31' })), /Invalid dated event/);
  assert.throws(() => validateCalendar(corrected(recordId, { title: { en: 'Before\0after', es: 'Título' } })),
    /Missing bilingual text/);
});

test('historic cancellation dates and review URLs survive later versions', () => {
  const id = 'eu-qwac-standards-application';
  const cancelled = corrected(id, { status: 'cancelled', changeNote: { en: 'Withdrawn', es: 'Retirado' } });
  const later = structuredClone(cancelled);
  const day = addCivilDate(nextDay, 'days', 1);
  later.version = [major, minor, patch + 2].join('.');
  later.reviewedOn = day;
  Object.assign(event(id, later), { date: '2027-01-07', sequence: event(id, cancelled).sequence + 1, reviewedOn: day, revisedAt: day + 'T09:00:00Z' });
  assert.throws(() => validateUpdate(cancelled, later), /Keep the last calendar date/);
  assert.throws(() => validateFeedUpdate(makeCalendar(cancelled), makeCalendar(later)), /Keep the last calendar date/);

  const withoutDraft = structuredClone(release);
  withoutDraft.version = nextVersion;
  withoutDraft.uncertainties = withoutDraft.uncertainties.filter((item) => item.id !== 'es-wallet-decree');
  assert.throws(() => validateUpdate(release, withoutDraft), /Keep the existing detail URL/);
});

test('a failed asset copy preserves the complete previous build', async (context) => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const temp = await realpath(tmpdir());
  const fixture = await mkdtemp(join(temp, 'eidas-build-test-'));
  context.after(async () => {
    if (dirname(await realpath(fixture)) === temp) await rm(fixture, { recursive: true, force: true });
  });
  for (const directory of ['scripts', 'src']) {
    await cp(join(root, directory), join(fixture, directory), { recursive: true });
  }
  await mkdir(join(fixture, 'data'));
  const sample = { ...release, events: [event('es-wallet-hearing-close')], uncertainties: [] };
  await writeFile(join(fixture, 'data', 'calendar.v1.json'), JSON.stringify(sample));
  for (const file of ['explanations.json', 'countries.json']) await cp(join(root, 'data', file), join(fixture, 'data', file));
  const build = () => promisify(execFile)(process.execPath, ['scripts/build.mjs'], { cwd: fixture });
  await build();
  const css = join(fixture, 'dist', 'styles.css');
  const feed = join(fixture, 'dist', 'calendar.ics');
  const page = await readFile(join(fixture, 'dist', 'index.html'), 'utf8');
  const [version] = page.match(/\?v=[0-9a-f]{10}/);
  assert.ok(page.includes(`styles.css${version}"`) && page.includes(`client.mjs${version}"`));
  for (const file of ['client.mjs', 'explorer.mjs', 'filters.mjs', 'month.mjs']) {
    for (const [line] of (await readFile(join(fixture, 'dist', file), 'utf8')).matchAll(/^import .*$/gm)) assert.ok(line.endsWith(version + "';"), line);
  }
  const old = await readFile(feed, 'utf8');
  await rm(join(fixture, 'src', 'public', 'styles.css'));
  sample.events[0] = { ...sample.events[0], title: { en: 'Changed date', es: 'Fecha corregida' } };
  await writeFile(join(fixture, 'data', 'calendar.v1.json'), JSON.stringify(sample));
  await assert.rejects(build(), /ENOENT.*styles.css/s);
  assert.equal(await readFile(feed, 'utf8'), old);
  assert.ok((await readFile(css, 'utf8')).length > 0);
});

test('each language has a complete feed and one per topic, with the same revisions', () => {
  const complete = readEvents(makeCalendar(release));
  for (const [lang, list] of Object.entries(feeds)) {
    for (const feed of list) {
      const text = makeCalendar(release, { lang, ...feed });
      const items = readEvents(text);
      const expected = release.events.filter((entry) => !feed.topic || entry.topics.includes(feed.topic));
      assert.ok(items.length > 20 && items.length === expected.length, feed.path);
      for (const item of items) {
        const same = complete.find((other) => other.UID === item.UID);
        assert.deepEqual([item.SEQUENCE, item.DTSTAMP, item['DTSTART;VALUE=DATE']], [same.SEQUENCE, same.DTSTAMP, same['DTSTART;VALUE=DATE']]);
        assert.ok(item['SUMMARY;LANGUAGE=' + lang] && item['DESCRIPTION;LANGUAGE=' + lang], feed.path);
      }
      const header = text.replace(/\r\n[ \t]/g, '').split('BEGIN:VEVENT')[0];
      assert.ok(header.includes('SOURCE;VALUE=URI:' + release.site + feed.path + '\r\n'));
      assert.match(header, /REFRESH-INTERVAL;VALUE=DURATION:P1D\r\nX-PUBLISHED-TTL:P1D\r\n/);
      assert.match(header, lang === 'es' ? /no es asesoramiento jurídico/ : /not legal advice/);
    }
  }
  const provision = readEvents(makeCalendar(release, { lang: 'en' })).find((item) => item.UID.startsWith('eu-wallet-provision@'));
  assert.match(provision['SUMMARY;LANGUAGE=en'], /^Reference date · Make at least one EU Digital Identity Wallet available$/);
  assert.match(provision['DESCRIPTION;LANGUAGE=en'], /Record: https:\/\/onbermejo\.github\.io\/eidas-calendar\/en\/deadlines\/eu-wallet-provision\//);
});

test('a change in the text of either language needs a new revision', () => {
  const id = 'eu-qwac-standards-application';
  for (const lang of ['es', 'en']) {
    const next = structuredClone(release);
    next.version = nextVersion;
    next.reviewedOn = nextDay;
    event(id, next).obligation[lang] += ' (x)';
    assert.throws(() => validateUpdate(release, next), /Advance SEQUENCE/, lang);
  }
});

test('topics are required, known and unique, and older releases are still accepted for comparison', () => {
  for (const topics of [undefined, [], ['other'], ['wallet', 'wallet'], 'wallet']) {
    const copy = structuredClone(release);
    copy.events[0].topics = topics;
    assert.throws(() => validateCalendar(copy), /Invalid topics/);
  }
  const old = structuredClone(release);
  delete old.site;
  for (const item of [...old.events, ...old.uncertainties]) delete item.topics;
  assert.throws(() => validateCalendar(old), /Invalid site address/);
  assert.doesNotThrow(() => validateCalendar(old, { archived: true }));
});

test('a proposal cannot be the primary source of a dated record', () => {
  const copy = structuredClone(release);
  event('eu-qwac-standards-application', copy).references.unshift({ source: 'eu-2025-838-proposal', article: { en: 'Art. 1', es: 'Art. 1' } });
  assert.throws(() => validateCalendar(copy), /Invalid primary source/);
});

test('dates set by the acts missing from release 1.0.2', () => {
  const dates = {
    'eu-2025-1572-application': '2026-08-19',
    'eu-conformity-body-accreditation-transition-end': '2027-05-17',
    'eu-attestation-legacy-crypto-certification-end': '2027-08-31',
    'eu-legacy-signature-format-recognition-end': '2028-02-23',
    'eu-fips-140-3-acceptance-end': '2030-12-31',
  };
  for (const [id, date] of Object.entries(dates)) assert.equal(event(id).date, date);
  assert.equal(event('eu-commission-notification-system').date, '2025-12-04');
  assert.equal(event('es-trust-services-law-publication').references[0].article.es, 'BOE núm. 298');
  for (const item of Object.values(release.sources)) assert.doesNotMatch(item.label.es, /\(EU\)/);
});

test('filters by topic and says how far a date is', () => {
  const dates = [{ date: '2027-01-01', jurisdiction: 'EU', topics: 'wallet eid', index: '' }, { date: '2027-01-01', jurisdiction: 'EU', topics: 'trust-services', index: '' }];
  assert.deepEqual(selectDates(dates, { period: 'all', topic: 'eid', search: '' }, {}), [dates[0]]);
  assert.deepEqual(selectDates(dates, { period: 'all', topic: '', search: '' }, {}), dates);
  const cases = [['2026-12-22', 'es', 'Hoy'], ['2026-12-23', 'en', 'Tomorrow'], ['2026-12-24', 'es', 'Pasado mañana'], ['2027-01-04', 'es', 'Dentro de 13 días'],
    ['2027-02-01', 'en', 'In 6 weeks'], ['2027-05-17', 'es', 'Dentro de 5 meses'], ['2030-12-31', 'en', 'In 4 years']];
  for (const [date, language, text] of cases) assert.equal(distance(date, '2026-12-22', language), text);
});

test('pages carry their public address, the legal notice and a complete sitemap', () => {
  const pages = renderPages(release, guide, wallets);
  for (const [path, html] of pages) {
    const address = release.site + path.replace('index.html', '');
    assert.ok(html.includes('<link rel="canonical" href="' + address + '">'), path);
    assert.ok(html.includes('<meta property="og:url" content="' + address + '">'), path);
    assert.match(html, path.startsWith('en/') ? /not legal advice/ : /no es asesoramiento jurídico/);
    assert.match(html, /<a rel="license" href="https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/[^"]*">CC BY 4\.0<\/a>/, path);
    assert.equal(html.match(/<link rel="alternate" hreflang=/g).length, 3);
  }
  const sitemap = renderSitemap(release, pages);
  assert.equal(sitemap.match(/<loc>/g).length, pages.size);
  assert.ok(sitemap.includes('<loc>' + release.site + '</loc>'));
});

test('every date has a plain explanation in both languages, and a gap stops the build', () => {
  assert.equal(validateExplanations(release, guide), guide);
  for (const item of [...release.events, ...release.uncertainties]) {
    for (const lang of ['es', 'en']) {
      const plain = explain(item, release, guide, lang);
      for (const field of ['name', 'what', 'now', 'where', 'otherwise']) assert.ok(plain[field], field + ' of ' + item.id);
      assert.doesNotMatch(Object.values(plain).join(' '), /undefined|\{date\}/);
    }
  }
  const known = new Set([...release.events, ...release.uncertainties].map(({ id }) => id));
  assert.deepEqual(Object.keys(guide.records).filter((id) => !known.has(id)), []);
  const without = (change) => {
    const copy = structuredClone(guide);
    change(copy);
    return () => validateExplanations(release, copy);
  };
  assert.throws(without((copy) => { delete copy.records['eu-wallet-provision']; }), /eu-wallet-provision/);
  assert.throws(without((copy) => { copy.records['es-wallet-decree'].what.en = ''; }), /es-wallet-decree/);
  assert.throws(without((copy) => { delete copy.acts['eu-2024-1183']; }), /explanation of the act/);
});

test('explanations of publications and entries into force follow the review date', () => {
  const before = { ...release, reviewedOn: '2024-05-01' };
  const entry = event('eu-2024-1183-entry');
  assert.match(explain(entry, before, guide, 'en').now, /^Not yet in force\./);
  assert.match(explain(entry, release, guide, 'es').now, /^En vigor desde ese día\./);
  assert.match(explain(event('eu-2024-1183-publication'), before, guide, 'en').now, /It enters into force on 20 May 2024/);
  assert.match(explain(event('eu-2024-1183-publication'), release, guide, 'es').now, /Entró en vigor el 20 de mayo de 2024/);
});

test('the country table lists the 27 Member States with a source for each claim', () => {
  assert.equal(memberStates.length, 27);
  assert.equal(validateCountries(wallets), wallets);
  const changed = (change) => {
    const copy = structuredClone(wallets);
    change(copy.countries);
    return () => validateCountries(copy);
  };
  assert.throws(changed((list) => list.pop()), /27 Member States/);
  assert.throws(changed((list) => { list[0] = { ...list[0], status: 'available', source: undefined }; }), /Missing source for AT/);
  const pages = renderPages(release, guide, wallets);
  assert.equal(pages.get('plazos/eu-wallet-provision/index.html').match(/<li data-wallet="[^"]+"><h3>/g).length, 27);
  assert.ok(![...pages].some(([path, html]) => !path.includes('eu-wallet-provision') && html.includes('id="countries"')));
});

test('month grid starts on Monday and keeps leap days', () => {
  const december = monthWeeks('2026-12');
  assert.deepEqual(december[0], [null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  assert.equal(december[3][3], '2026-12-24');
  assert.ok(monthWeeks('2028-02').flat().includes('2028-02-29'));
  assert.ok(!monthWeeks('2027-02').flat().includes('2027-02-29'));
  for (const month of ['2026-02', '2026-08', '2027-01']) assert.ok(monthWeeks(month).every((week) => week.length === 7));
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
  const counts = countByMonth(release.events);
  assert.equal([...counts.values()].reduce((sum, count) => sum + count, 0), release.events.length);
  assert.equal(nearestMonth(new Map([['2026-05', 1], ['2027-01', 2]]), '2026-08', 1), '2027-01');
  assert.equal(nearestMonth(new Map([['2026-05', 1], ['2027-01', 2]]), '2026-08', -1), '2026-05');
  assert.equal(nearestMonth(new Map([['2026-05', 1]]), '2026-08', 1), undefined);
});

test('the keyboard moves by day, week and month inside the range of the calendar', () => {
  const moves = [['ArrowRight', '2027-01-01'], ['ArrowLeft', '2026-12-30'], ['ArrowUp', '2026-12-24'], ['ArrowDown', '2027-01-07'],
    ['Home', '2026-12-28'], ['End', '2027-01-03'], ['PageUp', '2026-11-30'], ['PageDown', '2027-01-31']];
  for (const [key, date] of moves) assert.equal(moveDate('2026-12-31', key), date, key);
  assert.equal(moveDate('2028-01-31', 'PageDown'), '2028-02-29');
  assert.equal(moveDate('2026-12-31', 'Enter'), undefined);
  assert.deepEqual(['2026-12-23', '2027-05-01', '2031-01-01'].map((date) => clamp(date, '2026-12-24', '2030-12-31')), ['2026-12-24', '2027-05-01', '2030-12-31']);
});

test('the calendar view offers every year from the wallet deadline to the last date', () => {
  const dates = release.events.filter((item) => !['publication', 'entry-into-force'].includes(item.kind)).map((item) => item.date).sort();
  const pages = renderPages(release, guide, wallets, '?v=1');
  for (const path of ['index.html', 'en/index.html']) {
    const html = pages.get(path);
    assert.match(html, /data-explorer data-from="2026-12-24"/);
    const years = html.match(/<select data-year-field.*?<\/select>/s)[0].match(/value="\d{4}"/g).map((value) => value.slice(7, 11));
    assert.deepEqual([years[0], years.at(-1), years.length], ['2026', dates.at(-1).slice(0, 4), Number(dates.at(-1).slice(0, 4)) - 2025]);
    assert.equal(html.match(/<select data-month-field.*?<\/select>/s)[0].match(/<option/g).length, 12);
  }
  for (const html of pages.values()) assert.doesNotMatch(html, /(?:styles\.css|client\.mjs)"/);
});

test('the next date is the nearest one, with the highlighted record first', () => {
  const dates = release.events.map((item) => ({ ...item, highlight: Boolean(guide.records[item.id]?.highlight) }))
    .filter((item) => !['publication', 'entry-into-force'].includes(item.kind));
  const next = nextDate(dates, { EU: '2026-12-22', ES: '2026-12-22' });
  assert.equal(next.event.id, 'eu-wallet-provision');
  assert.equal(next.others, dates.filter((item) => item.date === '2026-12-24').length - 1);
  assert.equal(nextDate(dates, { EU: '2026-12-24', ES: '2026-12-24' }).event.date, '2026-12-24');
  assert.ok(nextDate(dates, { EU: '2026-12-25', ES: '2026-12-25' }).event.date > '2026-12-24');
  assert.equal(nextDate(dates, { EU: '2099-01-01', ES: '2099-01-01' }), undefined);
});
