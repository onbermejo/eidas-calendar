const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const day = (value) => Date.parse(value + 'T00:00:00Z') / 86_400_000;

// "tomorrow", "in 3 weeks", "in 5 months": the unit grows with the distance.
export function distance(date, today, language) {
  const days = day(date) - day(today);
  const [amount, unit] = days < 14 ? [days, 'day'] : days < 60 ? [Math.round(days / 7), 'week']
    : days < 700 ? [Math.round(days / 30.44), 'month'] : [Math.round(days / 365.25), 'year'];
  const text = new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(amount, unit);
  return text[0].toUpperCase() + text.slice(1);
}

export function selectDates(events, filters, today) {
  const terms = normalize(filters.search.trim()).split(/\s+/).filter(Boolean);
  return events.filter((event) => {
    if (filters.jurisdiction && filters.jurisdiction !== event.jurisdiction) return false;
    if (filters.kind && filters.kind !== event.kind) return false;
    if (filters.topic && !event.topics.split(' ').includes(filters.topic)) return false;
    if (filters.period !== 'all') {
      if (event.status === 'cancelled') return false;
      const past = event.date < today[event.jurisdiction];
      if (past !== (filters.period === 'past')) return false;
    }
    const index = normalize(event.index);
    return terms.every((term) => index.includes(term));
  });
}
