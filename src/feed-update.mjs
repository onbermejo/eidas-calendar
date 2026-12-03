import { isDeepStrictEqual } from 'node:util';

const controls = new Set(['SEQUENCE', 'DTSTAMP', 'LAST-MODIFIED']);

function entries(feed) {
  const lines = feed.replace(/\r?\n[ \t]/g, '').trimEnd().split(/\r?\n/);
  if (lines[0] !== 'BEGIN:VCALENDAR' || lines.at(-1) !== 'END:VCALENDAR') throw new Error('Invalid calendar envelope');
  const result = new Map();
  let event;
  for (const line of lines.slice(1, -1)) {
    if (line === 'BEGIN:VEVENT') {
      if (event) throw new Error('Nested calendar event');
      event = new Map();
    } else if (line === 'END:VEVENT') {
      const uid = event?.get('UID');
      if (!uid || result.has(uid)) throw new Error('Missing or duplicate feed UID ' + uid);
      const sequence = event.get('SEQUENCE');
      const stamp = event.get('DTSTAMP');
      const modified = event.get('LAST-MODIFIED');
      const utc = /^\d{8}T\d{6}Z$/;
      if (!/^\d+$/.test(sequence) || !utc.test(stamp) || !utc.test(modified)) {
        throw new Error('Invalid feed revision for ' + uid);
      }
      result.set(uid, { sequence: Number(sequence), stamp, modified, event });
      event = undefined;
    } else if (event) {
      const colon = line.indexOf(':');
      const key = line.slice(0, colon);
      if (colon < 1 || event.has(key)) throw new Error('Invalid or duplicate calendar property ' + key);
      event.set(key, line.slice(colon + 1));
    }
  }
  if (event) throw new Error('Unclosed calendar event');
  return result;
}

export function validateFeedUpdate(previousFeed, nextFeed) {
  const before = entries(previousFeed);
  const after = entries(nextFeed);
  for (const [uid, old] of before) {
    const current = after.get(uid);
    if (!current) throw new Error('Missing previous feed UID ' + uid);
    const payload = (entry) => new Map([...entry.event].filter(([key]) => !controls.has(key)));
    const advanced = current.sequence > old.sequence && current.stamp > old.stamp && current.modified > old.modified;
    const stable = current.sequence === old.sequence && current.stamp === old.stamp && current.modified === old.modified;
    const changed = !isDeepStrictEqual(payload(old), payload(current));
    if (!(advanced || (!changed && stable))) throw new Error('Invalid feed revision for ' + uid);
    if (current.event.get('STATUS') === 'CANCELLED'
      && current.event.get('DTSTART;VALUE=DATE') !== old.event.get('DTSTART;VALUE=DATE')) {
      throw new Error('Keep the last calendar date on cancellation for ' + uid);
    }
  }
  return { retained: before.size, added: after.size - before.size };
}
