import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { celexOf, gazetteItems, laterDates, listedCountries, plainText, review } from '../src/source-watch.mjs';

const source = (celex) => ({ type: 'law', url: { en: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A' + encodeURIComponent(celex) } });
const known = 'This act was published. It shall apply from 1 March 2031.';
function sample() {
  return {
    data: {
      sources: { 'act-one': source('32030R0001') },
      events: ['2030-01-10', '2030-01-30', '2031-03-01'].map((date) => ({ date, references: [{ source: 'act-one' }] })),
    },
    reviewed: { acts: ['32030R0001'], dates: {}, documents: [], law: { updated: '20300101T000000Z' } },
    acts: [{ celex: '32030R0001', title: 'Act one', published: '2030-01-10', dates: ['2030-01-30'], text: known }],
    corrections: [], documents: [], law: { id: 'BOE-A-2030-1', updated: '20300101T000000Z' }, gazette: [],
  };
}
const messages = (input) => review(input).map(({ id, message }) => id + ' ' + message);

test('a calendar that covers every date has nothing to review', () => {
  assert.deepEqual(messages(sample()), []);
});

test('reports a new act with its dates', () => {
  const input = sample();
  input.acts.push({ celex: '32030R0002', title: 'Act two', published: '2030-05-01', dates: ['2030-05-21'], text: 'It counts until 17.5.2032.' });
  const found = messages(input);
  assert.equal(found.length, 4);
  assert.match(found[0], /^32030R0002 New act: Act two/);
  assert.match(found.at(-1), /2032-05-17/);
});

test('reports a date in the text that no event covers, unless there is a reason', () => {
  const input = sample();
  input.acts[0].text += ' Earlier accreditations are valid until 17 May 2032.';
  assert.match(messages(input).join(), /outside the calendar, 2032-05-17.*valid until 17 May 2032/);
  input.reviewed.dates = { '32030R0001': { '2032-05-17': 'It affects nobody.' } };
  assert.deepEqual(messages(input), []);
  // The same day in another act does not count.
  input.reviewed.dates = {};
  input.data.events.push({ date: '2032-05-17', references: [{ source: 'another' }] });
  assert.equal(messages(input).length, 1);
});

test('reports corrections, documents, BOE updates and general provisions once', () => {
  const input = sample();
  input.corrections = [{ celex: '32030R0001R(01)', title: 'Corrigendum' }];
  input.documents = [{ celex: '52030PC0001', title: 'Proposal on trust services' }, { celex: '32030R0001', title: 'Act one' }];
  input.law.updated = '20300202T000000Z';
  input.gazette = [{ id: 'BOE-A-2030-7', title: 'Real Decreto de la cartera europea de identidad digital' }, { id: 'BOE-A-2030-8', title: 'Real Decreto de pesca' }];
  assert.equal(messages(input).length, 4);
  input.reviewed.documents = ['32030R0001R(01)', '52030PC0001', 'BOE-A-2030-7'];
  input.reviewed.law.updated = input.law.updated;
  assert.deepEqual(messages(input), []);
});

test('reports a change in the lists of wallets', () => {
  const list = (codes) => 'e30.' + Buffer.from(JSON.stringify({ LoCW: { ListAndSchemeInformation: {}, ...codes && { CertifiedWalletList: codes.map((CountryCode) => ({ CountryCode })) } } })).toString('base64url') + '.x';
  assert.deepEqual(listedCountries(list()), []);
  assert.deepEqual(listedCountries(list(['FI', 'ES'])), ['ES', 'FI']);
  assert.throws(() => listedCountries('<html></html>'), /unknown format/);
  const input = sample();
  input.reviewed.wallets = { certified: [], candidates: ['ES', 'FI'] };
  input.wallets = { certified: [], candidates: ['ES', 'FI'] };
  assert.deepEqual(messages(input), []);
  input.wallets.certified = ['ES'];
  assert.match(messages(input).join(), /list of certified wallets has changed: ES/);
});

test('an incomplete answer stops the check', () => {
  const input = sample();
  input.acts = [];
  assert.throws(() => review(input), /no longer lists 32030R0001/);
});

test('reads dates, markup and the gazette', () => {
  assert.equal(plainText('<style>p{}</style><p>Arts.&#160;1 &amp; 2</p>\n<p>&#x2026;</p>'), 'Arts. 1 & 2 …');
  assert.deepEqual([...laterDates('3 May 2030, 31 February 2031, 31.08.2027, 4 May 2030, 4 May 2030', '2030-05-03').keys()], ['2030-05-04']);
  const item = { identificador: 'BOE-A-1', titulo: 'Uno' };
  const day = (diario) => ({ data: { sumario: { diario } } });
  const issue = { seccion: [{ codigo: '1', departamento: { epigrafe: [{ item }] } }, { codigo: '5A', departamento: { item: { identificador: 'BOE-B-2', titulo: 'Dos' } } }] };
  assert.deepEqual(gazetteItems(day([issue])), [{ id: 'BOE-A-1', title: 'Uno' }]);
  assert.deepEqual(gazetteItems(day({ seccion: issue.seccion[0] })), [{ id: 'BOE-A-1', title: 'Uno' }]);
});

test('the reviewed list matches the acts of the calendar', async () => {
  const load = async (name) => JSON.parse(await readFile(new URL('../data/' + name, import.meta.url), 'utf8'));
  const [data, reviewed] = await Promise.all([load('calendar.v1.json'), load('source-watch.json')]);
  const celex = new Set(Object.values(data.sources).map(celexOf));
  assert.equal(new Set(reviewed.acts).size, reviewed.acts.length);
  for (const act of reviewed.acts) assert.ok(celex.has(act), act);
  assert.ok(reviewed.reviewedOn >= data.reviewedOn);
});
