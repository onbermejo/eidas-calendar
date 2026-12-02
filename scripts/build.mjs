import { copyFile, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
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

const existing = await realpath(output).catch((error) => {
  if (error.code !== 'ENOENT') throw error;
});
if (existing && relative(root, existing) !== 'dist') throw new Error('Expected the build directory inside this checkout');
await rm(output, { recursive: true, force: true });
for (const [file, contents] of artifacts) {
  const destination = join(output, file);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, contents);
}
for (const asset of ['client.mjs', 'filters.mjs', 'styles.css']) {
  await copyFile(join(root, 'src', 'public', asset), join(output, asset));
}
await copyFile(join(root, 'src', 'dates.mjs'), join(output, 'dates.mjs'));
console.log('Built ' + (artifacts.size - 2) + ' pages, calendar.json and calendar.ics from dataset ' + data.version);
