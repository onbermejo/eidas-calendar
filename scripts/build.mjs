import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, realpath, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { validateCalendar, sortedEvents } from '../src/calendar.mjs';
import { validateCountries, validateExplanations } from '../src/explanations.mjs';
import { feeds } from '../src/feeds.mjs';
import { makeCalendar } from '../src/ics.mjs';
import { renderPages, renderSitemap } from '../src/pages.mjs';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const output = join(root, 'dist');
const read = async (file) => JSON.parse(await readFile(join(root, 'data', file), 'utf8'));
const data = validateCalendar(await read('calendar.v1.json'));
const guide = validateExplanations(data, await read('explanations.json'));
const wallets = validateCountries(await read('countries.json'));

// The styles and scripts carry a version in their address, also when one script imports another.
const files = { 'dates.mjs': 'src/dates.mjs' };
for (const file of ['client.mjs', 'explorer.mjs', 'filters.mjs', 'month.mjs', 'styles.css']) files[file] = 'src/public/' + file;
const assets = await Promise.all(Object.entries(files).map(async ([file, source]) => [file, await readFile(join(root, source), 'utf8')]));
const version = '?v=' + createHash('sha256').update(JSON.stringify(assets)).digest('hex').slice(0, 10);

const artifacts = renderPages(data, guide, wallets, version);
const pages = artifacts.size;
artifacts.set('sitemap.xml', renderSitemap(data, artifacts));
artifacts.set('calendar.json', JSON.stringify({ ...data, events: sortedEvents(data.events) }, null, 2) + '\n');
const calendars = Object.entries(feeds).flatMap(([lang, list]) => list.map((feed) => ({ lang, ...feed })));
for (const feed of calendars) artifacts.set(feed.path, makeCalendar(data, feed));
for (const [file, contents] of assets) artifacts.set(file, contents.replace(/(from '\.\/[\w-]+\.mjs)'/g, `$1${version}'`));

async function move(from, to) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      if (process.platform !== 'win32' || attempt === 7
        || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      await delay(50 * (attempt + 1));
    }
  }
}

const lock = join(root, '.build-lock');
await mkdir(lock);
let staging;
let keepStaging = false;
try {
  const existing = await realpath(output).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing && relative(root, existing) !== 'dist') throw new Error('Expected the build directory inside this checkout');

  staging = await mkdtemp(join(root, '.build-'));
  const next = join(staging, 'next');
  const previous = join(staging, 'previous');
  for (const [file, contents] of artifacts) {
    const destination = join(next, file);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, contents);
  }
  for (const asset of ['og-es.png', 'og-en.png']) {
    await copyFile(join(root, 'src', 'public', asset), join(next, asset));
  }

  if (existing) await move(output, previous);
  try {
    await move(next, output);
  } catch (error) {
    if (existing) {
      try {
        await move(previous, output);
      } catch (rollback) {
        keepStaging = true;
        throw new AggregateError([error, rollback], 'The previous build is preserved at ' + previous);
      }
    }
    throw error;
  }
} finally {
  try {
    if (staging && !keepStaging && dirname(await realpath(staging)) === root) {
      await rm(staging, { recursive: true, force: true });
    }
  } finally {
    await rmdir(lock);
  }
}
console.log('Built ' + pages + ' pages, calendar.json and ' + calendars.length + ' calendars from dataset ' + data.version);
