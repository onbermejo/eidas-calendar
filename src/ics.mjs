import { addCivilDate } from './dates.mjs';
import { feeds } from './feeds.mjs';
import { labels } from './labels.mjs';
import { detail, home } from './paths.mjs';

export function escapeText(value) {
  return value.replace(/[\\;,\r\n]/g, (character, index) => {
    if (character === '\r') return value[index + 1] === '\n' ? '' : '\\n';
    if (character === '\n') return '\\n';
    return '\\' + character;
  });
}

export function foldLine(line) {
  let bytes = 0;
  let folded = '';
  for (const character of line) {
    const width = Buffer.byteLength(character);
    if (bytes + width > 75) {
      folded += '\r\n ';
      bytes = 1;
    }
    folded += character;
    bytes += width;
  }
  return folded;
}

const compact = (value) => value.replace(/[-:]/g, '');

export function eventLines(event, data, lang = 'es') {
  const t = labels[lang];
  const referenceDate = event.dateRole === 'reference';
  const details = [t.audience + ': ' + event.audience[lang], event.obligation[lang]];
  if (referenceDate) details.push(event.dateNote[lang]);
  if (event.changeNote) details.push(event.changeNote[lang]);
  details.push('', t.sources + ':');
  for (const ref of event.references) {
    const source = data.sources[ref.source];
    details.push(source.label[lang] + ' · ' + ref.article[lang] + ' · ' + source.url[lang]);
  }
  if (data.site) details.push('', t.record + ': ' + data.site + detail(lang, event.id));
  details.push(t.shortNotice);
  return [
    'BEGIN:VEVENT',
    'UID:' + event.id + '@eidas-calendar.onbermejo.github.io',
    'DTSTAMP:' + compact(event.revisedAt),
    'LAST-MODIFIED:' + compact(event.revisedAt),
    'SEQUENCE:' + event.sequence,
    'DTSTART;VALUE=DATE:' + compact(event.date),
    'DTEND;VALUE=DATE:' + compact(addCivilDate(event.date, 'days', 1)),
    'SUMMARY;LANGUAGE=' + lang + ':' + escapeText((referenceDate ? t.referenceDate + ' · ' : '') + event.title[lang]),
    'DESCRIPTION;LANGUAGE=' + lang + ':' + escapeText(details.join('\n')),
    'URL:' + data.sources[event.references[0].source].url[lang],
    'CATEGORIES:' + [event.jurisdiction, event.kind, ...event.topics ?? []].join(','),
    ...(referenceDate ? ['X-EIDAS-DATE-ROLE:REFERENCE'] : []),
    'STATUS:' + (event.status === 'cancelled' ? 'CANCELLED' : referenceDate ? 'TENTATIVE' : 'CONFIRMED'),
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
  ];
}

// NAME, DESCRIPTION, SOURCE and REFRESH-INTERVAL come from RFC 7986. The X- properties say the same to the clients
// that read only those. A daily refresh is a hint: each client decides how often it asks.
export function makeCalendar(data, { lang = 'es', topic, path = feeds[lang].find((feed) => feed.topic === topic).path } = {}) {
  const t = labels[lang];
  const name = escapeText(t.name + (topic ? ' · ' + t.topic[topic] : ''));
  const about = escapeText(t.notice);
  const ordered = data.events.filter((event) => !topic || event.topics.includes(topic))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//onbermejo//eIDAS Calendar//' + lang.toUpperCase(),
    'CALSCALE:GREGORIAN',
    'NAME:' + name,
    'X-WR-CALNAME:' + name,
    'DESCRIPTION:' + about,
    'X-WR-CALDESC:' + about,
    'URL:' + data.site + home(lang),
    'SOURCE;VALUE=URI:' + data.site + path,
    'REFRESH-INTERVAL;VALUE=DURATION:P1D',
    'X-PUBLISHED-TTL:P1D',
    ...ordered.flatMap((event) => eventLines(event, data, lang)),
    'END:VCALENDAR',
    '',
  ].map(foldLine).join('\r\n');
}
