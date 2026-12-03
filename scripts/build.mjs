import { copyFile, mkdir, mkdtemp, readFile, realpath, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { validateCalendar, sortedEvents } from '../src/calendar.mjs';
import { makeCalendar } from '../src/ics.mjs';
import { renderPages } from '../src/pages.mjs';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const output = join(root, 'dist');
const source = JSON.parse(await readFile(join(root, 'data', 'calendar.v1.json'), 'utf8'));
const data = validateCalendar(source);
const artifacts = renderPages(data);
artifacts.set('calendar.json', JSON.stringify({ ...data, events: sortedEvents(data.events) }, null, 2) + '\n');
artifacts.set('calendar.ics', makeCalendar(data));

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
  for (const asset of ['client.mjs', 'filters.mjs', 'styles.css']) {
    await copyFile(join(root, 'src', 'public', asset), join(next, asset));
  }
  await copyFile(join(root, 'src', 'dates.mjs'), join(next, 'dates.mjs'));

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
console.log('Built ' + (artifacts.size - 2) + ' pages, calendar.json and calendar.ics from dataset ' + data.version);
