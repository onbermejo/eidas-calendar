import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { validateUpdate } from '../src/calendar.mjs';

const ref = process.argv[2];
if (!ref || ref.startsWith('-')) throw new Error('Usage: npm run check:update -- <previous-git-ref>');
const path = 'data/calendar.v1.json';
const previous = JSON.parse(execFileSync('git', ['show', ref + ':' + path], { encoding: 'utf8' }));
const current = JSON.parse(await readFile(new URL('../' + path, import.meta.url), 'utf8'));
validateUpdate(previous, current);
console.log('Calendar revisions are compatible with ' + ref);
