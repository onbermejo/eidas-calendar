const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function selectDates(events, filters, today) {
  const terms = normalize(filters.search.trim()).split(/\s+/).filter(Boolean);
  return events.filter((event) => {
    if (filters.jurisdiction && filters.jurisdiction !== event.jurisdiction) return false;
    if (filters.kind && filters.kind !== event.kind) return false;
    if (filters.period !== 'all') {
      if (event.status === 'cancelled') return false;
      const past = event.date < today[event.jurisdiction];
      if (past !== (filters.period === 'past')) return false;
    }
    const index = normalize(event.index);
    return terms.every((term) => index.includes(term));
  });
}
