import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { validateUpdate } from '../src/calendar.mjs';
import { validateFeedUpdate } from '../src/feed-update.mjs';
import { makeCalendar } from '../src/ics.mjs';

const ref = process.argv[2];
if (!ref || ref.startsWith('-')) throw new Error('Usage: npm run check:update -- <previous-git-ref>');
const path = 'data/calendar.v1.json';
const previous = JSON.parse(execFileSync('git', ['show', ref + ':' + path], { encoding: 'utf8' }));
const current = JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));
validateUpdate(previous, current);
const archive = (suffix) => readFile(new URL('../data/releases/' + previous.version + suffix, import.meta.url), 'utf8');
const result = validateFeedUpdate(await archive('.ics'), makeCalendar(current));
// The English feed is archived since 1.1.0.
if (previous.site) validateFeedUpdate(await archive('.en.ics'), makeCalendar(current, { lang: 'en' }));
console.log('Retained ' + result.retained + ' prior feed UIDs and added ' + result.added + ' against ' + ref);
