import { posix } from 'node:path';
import { kinds, sortedEvents } from './calendar.mjs';
import { formatDate } from './dates.mjs';
import { labels } from './labels.mjs';

const escape = (value) => String(value).replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const home = (lang) => lang === 'es' ? '' : 'en/';
const detail = (lang, id) => home(lang) + (lang === 'es' ? 'plazos/' : 'deadlines/') + id + '/';
const statusClass = (status) => status === 'confirmed' ? '' : ' neutral';

function link(from, to) {
  const [path, fragment] = to.split('#');
  const relative = posix.relative(from || '.', path || '.') || '.';
  return relative + (!path || path.endsWith('/') ? '/' : '') + (fragment ? '#' + fragment : '');
}

function dateHtml(value, lang) {
  return `<time datetime="${value}">${escape(formatDate(value, lang))}</time>`;
}

function layout({ lang, path, otherPath, title, description, body, release }) {
  const t = labels[lang];
  const other = lang === 'es' ? 'en' : 'es';
  const languageLink = escape(link(path, otherPath));
  const schedule = escape(link(path, home(lang) + '#milestones'));
  const review = escape(link(path, home(lang) + '#under-review'));
  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escape(description)}">
  <title>${escape(title)}</title>
  <link rel="alternate" hreflang="${other}" href="${languageLink}">
  <link rel="alternate" type="text/calendar" title="Calendario eIDAS2" href="${link(path, 'calendar.ics')}">
  <link rel="stylesheet" href="${link(path, 'styles.css')}">
</head>
<body>
  <a class="skip" href="#content">${t.skip}</a>
  <header class="masthead">
    <div class="shell masthead-inner">
      <a class="brand" href="${link(path, home(lang))}"><span class="brand-icon" aria-hidden="true"></span>${t.name}</a>
      <nav aria-label="${t.name}" class="masthead-nav">
        <a href="${schedule}">${t.schedule}</a>
        <a href="${review}">${t.review}</a>
        <a class="language" rel="alternate" hreflang="${other}" lang="${other}" href="${languageLink}">${other === 'es' ? 'Español' : 'English'}</a>
      </nav>
    </div>
  </header>
  <main id="content">${body}</main>
  <footer class="footer"><div class="shell footer-inner"><span>${t.footer}</span><a href="${link(path, 'calendar.json')}">JSON ${escape(release)}</a></div></footer>
</body>
</html>`;
}

function tag(t, item) {
  return `<span class="tag${statusClass(item.status)}">${escape(item.status === 'confirmed' ? t.kind[item.kind] : t[item.status])}</span>`;
}

function option(value, label) {
  return `<option value="${value}">${escape(label)}</option>`;
}

function timelineRow(event, data, lang, path) {
  const t = labels[lang];
  const ref = event.references[0];
  const source = data.sources[ref.source];
  const index = [event.title[lang], event.audience[lang], event.obligation[lang], t.kind[event.kind], t.jurisdiction[event.jurisdiction],
    ...event.references.map(({ source, article }) => data.sources[source].label[lang] + ' ' + article[lang])].join(' ');
  const article = ref.article[lang];
  return `
      <li class="timeline-row" data-date="${event.date}" data-jurisdiction="${event.jurisdiction}" data-kind="${event.kind}" data-status="${event.status}" data-index="${escape(index)}">
        <time datetime="${event.date}" class="row-date" aria-label="${escape(formatDate(event.date, lang))}">
          <strong aria-hidden="true">${event.date.slice(-2)}</strong>
          <span aria-hidden="true">${escape(formatDate(event.date, lang, { month: 'short', year: 'numeric' }))}</span>
        </time>
        <div class="row-main">
          <span class="jurisdiction">${t.jurisdiction[event.jurisdiction]}</span>
          <h3><a href="${link(path, detail(lang, event.id))}">${escape(event.title[lang])}</a></h3>
          <p>${escape(event.audience[lang])}</p>
        </div>
        <div class="row-meta">${tag(t, event)}
          ${event.dateRole === 'reference' && event.status === 'confirmed' ? `<span class="tag neutral">${t.referenceDate}</span>` : ''}
          <a class="source" href="${escape(source.url[lang])}">${escape(source.label[lang])} <span>· ${escape(article)}</span></a>
        </div>
      </li>`;
}

function homePage(data, lang) {
  const t = labels[lang];
  const path = home(lang);
  const other = lang === 'es' ? 'en' : 'es';
  const calendarUrl = link(path, 'calendar.ics');
  const dated = sortedEvents(data.events);
  const body = `
  <section class="intro">
    <div class="shell intro-inner">
      <div>
        <p class="scope">${t.geography}</p>
        <h1>${t.heading}</h1>
        <p class="introduction">${t.introduction}</p>
        <dl class="release"><div><dt>${t.revision}</dt><dd>${dateHtml(data.reviewedOn, lang)}</dd></div><div><dt>${t.release}</dt><dd>${escape(data.version)}</dd></div></dl>
      </div>
      <section class="exports" aria-labelledby="exports">
        <h2 id="exports">${t.exports}</h2>
        <div class="download-row">
          <a class="button primary" href="${calendarUrl}" download>${t.download}</a>
          <a class="button secondary" href="${link(path, 'calendar.json')}" download>${t.json}</a>
        </div>
        <details class="subscription" data-subscription>
          <summary>${t.subscribe}</summary>
          <p data-subscription-note>${t.localSubscription}</p>
          <div class="subscription-tools" hidden>
            <p>${t.subscribeHint}</p>
            <label for="feed-address">${t.feedUrl}</label>
            <div class="address-tools"><input id="feed-address" readonly><button type="button" class="button secondary" data-copy data-copied="${t.copied}" data-copy-failed="${t.copyFailed}">${t.copy}</button></div>
            <p class="copy-status" role="status"></p>
          </div>
        </details>
      </section>
    </div>
  </section>
  <section class="shell milestones" id="milestones" aria-labelledby="milestones-title">
    <div class="section-heading">
      <h2 id="milestones-title">${t.milestones}</h2>
      <p class="result-count" role="status" data-one="${t.count[0]}" data-many="${t.count[1]}">${dated.length} ${t.count[1]}</p>
    </div>
    <form class="filters" hidden aria-label="${t.milestones}">
      <label>${t.period}<select name="period">${option('upcoming', t.upcoming)}${option('past', t.past)}${option('all', t.all)}</select></label>
      <label>${t.geographyFilter}<select name="jurisdiction">${option('', t.anyGeography)}${option('EU', t.jurisdiction.EU)}${option('ES', t.nationalOnly)}</select></label>
      <label>${t.kindFilter}<select name="kind">${option('', t.anyKind)}${kinds.map((kind) => option(kind, t.kind[kind])).join('')}</select></label>
      <label>${t.search}<input name="search" type="search" placeholder="${t.searchHint}"></label>
      <button class="button secondary" type="reset">${t.reset}</button>
    </form>
    <ul class="timeline" data-timeline>${dated.map((event) => timelineRow(event, data, lang, path)).join('')}
    </ul>
    <p class="empty" hidden>${t.noResults}</p>
  </section>
  <section class="review-section" id="under-review">
    <div class="shell">
      <div class="section-heading"><h2>${t.reviewTitle}</h2></div>
      <p class="section-intro">${t.reviewText}</p>
      <ul class="watch-list">${data.uncertainties.map((item) => `
        <li><div>${tag(t, item)} <span class="jurisdiction">${t.jurisdiction[item.jurisdiction]}</span></div>
          <h3><a href="${link(path, detail(lang, item.id))}">${escape(item.title[lang])}</a></h3>
          <p>${escape(item.audience[lang])}</p></li>`).join('')}
      </ul>
      <details class="method">
        <summary>${t.methodology}</summary>
        ${t.methodologyText.map((paragraph) => `<p>${escape(paragraph)}</p>`).join('')}
      </details>
    </div>
  </section>
  <script type="module" src="${link(path, 'client.mjs')}"></script>`;
  return layout({ lang, path, otherPath: home(other), title: t.name, description: t.introduction, body, release: data.version });
}

function detailPage(event, data, lang) {
  const t = labels[lang];
  const path = detail(lang, event.id);
  const other = lang === 'es' ? 'en' : 'es';
  const heading = event.title[lang];
  const description = event.obligation[lang];
  const target = event.date ? '#milestones' : '#under-review';
  const back = escape(link(path, home(lang) + target));
  const basis = event.basis;
  const dateLabel = event.status === 'cancelled' ? t.formerDate
    : event.dateRole === 'reference' ? t.referenceDate : basis ? t.calculated : t.official;
  const basisHtml = basis && event.status !== 'cancelled' ? `
    <section class="detail-block">
      <h2>${t.basis}</h2>
      <p>${basis.amount} ${basis.unit === 'months' ? t.calendarMonths : t.calendarDays}</p>
      <ul class="reference-list">${basis.anchors.map((id) => {
        const anchor = data.events.find((event) => event.id === id);
        return `<li><a href="${link(path, detail(lang, id))}">${escape(anchor.title[lang])}</a><span>${dateHtml(anchor.date, lang)}</span></li>`;
      }).join('')}</ul>
    </section>` : '';
  const body = `
  <article class="shell detail-page">
    <a class="back" href="${back}">${event.date ? t.milestones : t.reviewTitle}</a>
    <header class="detail-header">
      <div>${tag(t, event)} <span class="jurisdiction">${t.jurisdiction[event.jurisdiction]}</span></div>
      <h1>${escape(heading)}</h1>
      ${event.date ? `<p class="detail-date">${dateHtml(event.date, lang)} <span>${dateLabel}</span></p>` : `<p class="detail-date">${t.uncertainty}</p>`}
      ${event.dateNote && event.status === 'confirmed' ? `<p>${escape(event.dateNote[lang])}</p>` : ''}
    </header>
    <div class="detail-grid">
      <div>
        <section class="detail-block"><h2>${t.definition}</h2><p>${escape(description)}</p></section>
        <section class="detail-block"><h2>${t.audience}</h2><p>${escape(event.audience[lang])}</p></section>
        ${event.changeNote ? `<section class="detail-block"><h2>${t.update}</h2><p>${escape(event.changeNote[lang])}</p></section>` : ''}
        ${basisHtml}
      </div>
      <aside class="detail-aside" aria-label="${t.sources}">
        <h2>${t.sources}</h2>
        <ul class="reference-list">${event.references.map((ref) => {
          const source = data.sources[ref.source];
          return `<li><a href="${escape(source.url[lang])}">${escape(source.label[lang])}</a><span>${escape(ref.article[lang])}</span></li>`;
        }).join('')}</ul>
        <dl class="detail-meta"><div><dt>${t.status}</dt><dd>${t[event.status]}</dd></div><div><dt>${t.revision}</dt><dd>${dateHtml(event.reviewedOn, lang)}</dd></div></dl>
      </aside>
    </div>
  </article>`;
  return layout({ lang, path, otherPath: detail(other, event.id), title: heading + ' | ' + t.name, description, body, release: data.version });
}

export function renderPages(data) {
  const pages = new Map();
  for (const lang of ['es', 'en']) {
    pages.set(home(lang) + 'index.html', homePage(data, lang));
    for (const event of [...data.events, ...data.uncertainties]) {
      pages.set(detail(lang, event.id) + 'index.html', detailPage(event, data, lang));
    }
  }
  return pages;
}
