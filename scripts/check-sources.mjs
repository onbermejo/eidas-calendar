// Asks the EU Publications Office and the BOE whether anything in the calendar needs a review. It reads and reports:
// a person updates the calendar. Exit code 0: nothing new. 1: something to review. 2: the check did not finish.
import { appendFile, readFile } from 'node:fs/promises';
import { addCivilDate, jurisdictionDate } from '../src/dates.mjs';
import { gazetteItems, listedCountries, plainText, review } from '../src/source-watch.mjs';

const endpoint = 'https://publications.europa.eu/webapi/rdf/sparql';
const boe = 'https://www.boe.es/datosabiertos/api/';
const walletLists = 'https://trust.tech.ec.europa.eu/lists/eudiw/';
const prefixes = 'PREFIX cdm: <http://publications.europa.eu/ontology/cdm#> PREFIX xsd: <http://www.w3.org/2001/XMLSchema#> ';
const english = '<http://publications.europa.eu/resource/authority/language/ENG>';
const load = async (path) => JSON.parse(await readFile(new URL('../data/' + path, import.meta.url), 'utf8'));

async function get(url, headers = {}, missing) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, { headers: { 'User-Agent': 'eidas-calendar source check', ...headers }, signal: AbortSignal.timeout(45_000) });
      if (response.status === 404 && missing !== undefined) return missing;
      if (response.status !== 200) throw new Error('HTTP ' + response.status);
      return await response.text();
    } catch (error) {
      if (attempt === 3) throw new Error(url.slice(0, 120) + ': ' + error.message);
      await new Promise((resolve) => setTimeout(resolve, 2_000 * attempt));
    }
  }
}

async function query(sparql) {
  const address = endpoint + '?' + new URLSearchParams({ query: prefixes + sparql, format: 'application/sparql-results+json' });
  return JSON.parse(await get(address)).results.bindings.map((row) =>
    Object.fromEntries(Object.entries(row).map(([key, { value }]) => [key, value])));
}

async function each(list, limit, work) {
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < list.length) {
      const index = next;
      next += 1;
      results[index] = await work(list[index]);
    }
  }));
  return results;
}

async function run() {
  const [data, reviewed] = await Promise.all([load('calendar.v1.json'), load('source-watch.json')]);
  const today = jurisdictionDate('ES');
  const days = [];
  for (let day = reviewed.reviewedOn; day <= today; day = addCivilDate(day, 'days', 1)) days.push(day);
  if (days.length > 120) throw new Error('The last review is from ' + reviewed.reviewedOn + '. Review the sources by hand and update data/source-watch.json');

  const eidas = '?base cdm:resource_legal_id_celex "32014R0910"^^xsd:string . ';
  const title = 'OPTIONAL { ?e cdm:expression_belongs_to_work ?w ; cdm:expression_uses_language ' + english + ' ; cdm:expression_title ?title } ';
  const [rows, corrected, documents, law, summaries, certified, candidates] = await Promise.all([
    query('SELECT DISTINCT ?celex ?published ?date ?title WHERE { ' + eidas
      + '{ ?w cdm:resource_legal_based_on_resource_legal ?base } UNION { ?w cdm:resource_legal_amends_resource_legal ?base } '
      + '?w cdm:resource_legal_id_celex ?celex ; cdm:official-journal-act_date_publication ?published . '
      + 'FILTER(STRSTARTS(STR(?celex), "3") && ?published > "2024-04-01"^^xsd:date) '
      + 'OPTIONAL { ?w cdm:resource_legal_date_entry-into-force ?date } ' + title + '} ORDER BY ?celex ?date'),
    query('SELECT DISTINCT ?target ?celex ?title WHERE { ?w cdm:resource_legal_corrects_resource_legal ?t ; cdm:resource_legal_id_celex ?celex ; '
      + 'cdm:work_date_document ?date . ?t cdm:resource_legal_id_celex ?target . FILTER(?date > "2024-04-01"^^xsd:date) '
      + eidas + 'FILTER(?t = ?base || EXISTS { ?t cdm:resource_legal_based_on_resource_legal ?base } || EXISTS { ?t cdm:resource_legal_amends_resource_legal ?base }) '
      + '?x cdm:expression_belongs_to_work ?w ; cdm:expression_uses_language ?language . FILTER(REGEX(STR(?language), "/(ENG|SPA)$")) ' + title + '}'),
    query('SELECT DISTINCT ?celex ?title WHERE { ?e cdm:expression_uses_language ' + english + ' ; cdm:expression_title ?title ; cdm:expression_belongs_to_work ?w . '
      + '?w cdm:resource_legal_id_celex ?celex ; cdm:work_date_document ?date . FILTER(?date >= "' + addCivilDate(reviewed.reviewedOn, 'days', -21) + '"^^xsd:date '
      + '&& !STRSTARTS(STR(?celex), "0") && REGEX(?title, "digital identity|910/2014|2024/1183|trust services?|electronic identification|business wallet", "i")) }'),
    get(boe + 'legislacion-consolidada/id/' + reviewed.law.id + '/metadatos', { Accept: 'application/json' }).then(JSON.parse),
    each(days, 4, (day) => get(boe + 'boe/sumario/' + day.replaceAll('-', ''), { Accept: 'application/json' }, null)),
    get(walletLists + 'certified-wallets.json').then(listedCountries),
    get(walletLists + 'candidate-wallets.json').then(listedCountries),
  ]);

  const acts = [...Map.groupBy(rows, (row) => row.celex)].map(([celex, group]) => ({
    celex, title: group[0].title ?? '', published: group.map((row) => row.published).sort()[0],
    dates: [...new Set(group.map((row) => row.date).filter(Boolean))],
  }));
  await each(acts, 6, async (act) => {
    act.text = plainText(await get('https://publications.europa.eu/resource/celex/' + encodeURIComponent(act.celex),
      { Accept: 'application/xhtml+xml', 'Accept-Language': 'eng' }));
    if (act.text.length < 1_000) throw new Error('The text of ' + act.celex + ' is not readable');
  });
  const findings = review({
    data, reviewed, acts, documents,
    corrections: corrected.map((row) => ({ celex: row.celex, title: row.title ?? row.target })),
    law: { id: reviewed.law.id, updated: law.data[0].fecha_actualizacion },
    wallets: { certified, candidates },
    gazette: summaries.filter(Boolean).flatMap((summary) => gazetteItems(JSON.parse(summary))),
  });
  const scope = acts.length + ' EU acts, ' + corrected.length + ' corrections, the two lists of wallets and the BOE from ' + reviewed.reviewedOn + ' to ' + today;
  return { findings, text: (findings.length ? 'To review: ' + findings.length + '\n\n' : 'Nothing to review. ') + 'Checked ' + scope + '.\n'
    + findings.map(({ id, message }) => '- ' + id + ' · ' + message + '\n').join('') };
}

try {
  const { findings, text } = await run();
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, text);
  process.exitCode = findings.length ? 1 : 0;
} catch (error) {
  console.error('The check did not finish. ' + error.message);
  process.exitCode = 2;
}
