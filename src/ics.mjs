import { addCivilDate } from './dates.mjs';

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

export function eventLines(event, data) {
  const referenceDate = event.dateRole === 'reference';
  const details = [];
  for (const lang of ['es', 'en']) {
    details.push(event.title[lang], event.audience[lang], event.obligation[lang]);
    if (referenceDate) details.push(event.dateNote[lang]);
    if (event.changeNote) details.push(event.changeNote[lang]);
    for (const ref of event.references) {
      const source = data.sources[ref.source];
      details.push(source.label[lang] + ' · ' + ref.article[lang] + ' · ' + source.url[lang]);
    }
    details.push('');
  }
  return [
    'BEGIN:VEVENT',
    'UID:' + event.id + '@eidas-calendar.onbermejo.github.io',
    'DTSTAMP:' + compact(event.revisedAt),
    'LAST-MODIFIED:' + compact(event.revisedAt),
    'SEQUENCE:' + event.sequence,
    'DTSTART;VALUE=DATE:' + compact(event.date),
    'DTEND;VALUE=DATE:' + compact(addCivilDate(event.date, 'days', 1)),
    'SUMMARY;LANGUAGE=es:' + escapeText((referenceDate ? 'Fecha de referencia · ' : '') + event.title.es),
    'DESCRIPTION:' + escapeText(details.join('\n').trimEnd()),
    'URL:' + data.sources[event.references[0].source].url.es,
    'CATEGORIES:' + event.jurisdiction + ',' + event.kind,
    ...(referenceDate ? ['X-EIDAS-DATE-ROLE:REFERENCE'] : []),
    'STATUS:' + (event.status === 'cancelled' ? 'CANCELLED' : referenceDate ? 'TENTATIVE' : 'CONFIRMED'),
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
  ];
}

export function makeCalendar(data) {
  const ordered = [...data.events].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//onbermejo//eIDAS Calendar//ES',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Calendario eIDAS2',
    ...ordered.flatMap((event) => eventLines(event, data)),
    'END:VCALENDAR',
    '',
  ].map(foldLine).join('\r\n');
}
