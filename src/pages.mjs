import { posix } from 'node:path';
import { kinds, sortedEvents } from './calendar.mjs';
import { formatDate } from './dates.mjs';
import { countryName, explain, isAct, walletStatuses } from './explanations.mjs';
import { feeds, topics } from './feeds.mjs';
import { labels } from './labels.mjs';
import { detail, home } from './paths.mjs';

const escape = (value) => String(value).replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
// The calendar view starts on the day every country must offer its wallet. Earlier dates stay in the list.
const calendarStart = '2026-12-24';
const inCalendar = (event) => Boolean(event.date) && !isAct(event) && event.date >= calendarStart;
const icons = {
  what: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>',
  now: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  you: '<circle cx="12" cy="8" r="4"/><path d="M5 20c.6-3.6 3.4-5.5 7-5.5s6.4 1.9 7 5.5"/>',
  where: '<path d="M12 21c4.5-4.7 6.8-8.3 6.8-11a6.8 6.8 0 0 0-13.6 0c0 2.7 2.3 6.3 6.8 11z"/><circle cx="12" cy="10" r="2.4"/>',
  otherwise: '<path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17v.01"/>',
};
const statusClass = (status) => status === 'confirmed' ? '' : ' neutral';

function link(from, to) {
  const [path, fragment] = to.split('#');
  const relative = posix.relative(from || '.', path || '.') || '.';
  return relative + (!path || path.endsWith('/') ? '/' : '') + (fragment ? '#' + fragment : '');
}

const names = (count, options, date) => (lang) => Array.from({ length: count }, (_, index) => {
  const format = (style) => new Intl.DateTimeFormat(lang === 'es' ? 'es-ES' : 'en-GB', { [options]: style, timeZone: 'UTC' }).format(date(index));
  return { long: format('long'), short: format('short').slice(0, 3) };
});
const weekdays = names(7, 'weekday', (index) => Date.UTC(2024, 0, 1 + index));
const months = names(12, 'month', (index) => Date.UTC(2024, index, 1));

function dateHtml(value, lang) {
  return `<time datetime="${value}">${escape(formatDate(value, lang))}</time>`;
}

function layout({ lang, path, otherPath, title, description, body, data, assets }) {
  const t = labels[lang];
  const other = lang === 'es' ? 'en' : 'es';
  const languageLink = escape(link(path, otherPath));
  const address = escape(data.site + path);
  const otherAddress = escape(data.site + otherPath);
  const spanish = lang === 'es' ? address : otherAddress;
  const schedule = escape(link(path, home(lang) + '#calendar'));
  const review = escape(link(path, home(lang) + '#under-review'));
  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escape(description)}">
  <title>${escape(title)}</title>
  <link rel="canonical" href="${address}">
  <link rel="alternate" hreflang="${lang}" href="${address}">
  <link rel="alternate" hreflang="${other}" href="${otherAddress}">
  <link rel="alternate" hreflang="x-default" href="${spanish}">
  <link rel="alternate" type="text/calendar" title="${t.name}" href="${link(path, feeds[lang][0].path)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${t.name}">
  <meta property="og:locale" content="${lang === 'es' ? 'es_ES' : 'en_GB'}">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:url" content="${address}">
  <meta property="og:image" content="${escape(data.site)}og-${lang}.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="stylesheet" href="${link(path, 'styles.css')}${assets}">
</head>
<body>
  <a class="skip" href="#content">${t.skip}</a>
  <header class="masthead">
    <div class="shell masthead-inner">
      <a class="brand" href="${link(path, home(lang))}"><span class="brand-icon" aria-hidden="true"></span>${t.name}</a>
      <nav aria-label="${t.name}" class="masthead-nav">
        <a href="${schedule}">${t.schedule}</a>
        <a href="${review}">${t.review}</a>
        <a href="${escape(link(path, home(lang) + '#subscribe'))}">${t.subscribe}</a>
        <a class="language" rel="alternate" hreflang="${other}" lang="${other}" href="${languageLink}">${other === 'es' ? 'Español' : 'English'}</a>
      </nav>
    </div>
  </header>
  <main id="content">${body}</main>
  <footer class="footer"><div class="shell footer-inner"><p>${t.notice} ${t.reuse} <a rel="license" href="${t.reuseUrl}">CC BY 4.0</a>.</p><a href="${link(path, 'calendar.json')}">JSON ${escape(data.version)}</a></div></footer>
</body>
</html>`;
}

function tag(t, item) {
  return `<span class="tag${statusClass(item.status)}">${escape(item.status === 'confirmed' ? t.kind[item.kind] : t[item.status])}</span>`;
}

function option(value, label) {
  return `<option value="${value}">${escape(label)}</option>`;
}

function timelineRow(event, data, guide, lang, path) {
  const t = labels[lang];
  const ref = event.references[0];
  const source = data.sources[ref.source];
  const plain = explain(event, data, guide, lang);
  const index = [plain.name, plain.what, event.title[lang], event.audience[lang], event.obligation[lang], t.kind[event.kind], t.jurisdiction[event.jurisdiction], ...event.topics.map((topic) => t.topic[topic]),
    ...event.references.map(({ source, article }) => data.sources[source].label[lang] + ' ' + article[lang])].join(' ');
  const article = ref.article[lang];
  return `
      <li class="timeline-row" data-date="${event.date}" data-jurisdiction="${event.jurisdiction}" data-kind="${event.kind}" data-topics="${event.topics.join(' ')}" data-status="${event.status}"${plain.highlight ? ' data-highlight' : ''} data-index="${escape(index)}">
        <time datetime="${event.date}" class="row-date" aria-label="${escape(formatDate(event.date, lang))}">
          <strong aria-hidden="true">${event.date.slice(-2)}</strong>
          <span aria-hidden="true">${escape(formatDate(event.date, lang, { month: 'short', year: 'numeric' }))}</span>
        </time>
        <div class="row-main">
          <span class="jurisdiction">${t.jurisdiction[event.jurisdiction]}</span> <span class="distance" hidden></span>
          <h3><a href="${link(path, detail(lang, event.id))}">${escape(plain.name)}</a></h3>
          <p class="plain">${escape(plain.what)}</p>
        </div>
        <div class="row-meta">${tag(t, event)}
          ${event.dateRole === 'reference' && event.status === 'confirmed' ? `<span class="tag neutral">${t.referenceDate}</span>` : ''}
          <a class="source" href="${escape(source.url[lang])}">${escape(source.label[lang])} <span>· ${escape(article)}</span></a>
        </div>
      </li>`;
}

function homePage(data, guide, lang, assets) {
  const t = labels[lang];
  const path = home(lang);
  const other = lang === 'es' ? 'en' : 'es';
  const calendarUrl = link(path, feeds[lang][0].path);
  // On a day with several dates, the one most people look for goes first.
  const rank = (event) => (guide.records[event.id]?.highlight ? 0 : 1);
  const dated = sortedEvents(data.events).sort((a, b) => a.date.localeCompare(b.date) || rank(a) - rank(b));
  const open = dated.filter(inCalendar);
  const firstYear = Number(calendarStart.slice(0, 4));
  const years = Array.from({ length: Math.max(firstYear, ...open.map((event) => Number(event.date.slice(0, 4)))) - firstYear + 1 }, (_, index) => firstYear + index);
  const body = `
  <section class="intro">
    <div class="shell intro-inner">
      <div>
        <p class="scope">${t.geography}</p>
        <h1>${t.heading}</h1>
        <p class="introduction">${t.introduction}</p>
        <dl class="release"><div><dt>${t.revision}</dt><dd>${dateHtml(data.reviewedOn, lang)}</dd></div><div><dt>${t.release}</dt><dd>${escape(data.version)}</dd></div></dl>
      </div>
      <section class="next" aria-labelledby="next-title" hidden data-next data-remaining="${t.remaining.join('|')}" data-day="${t.day.join('|')}" data-today="${t.isToday}" data-same-day="${t.sameDay.join('|')}">
        <h2 id="next-title">${t.nextUp}</h2>
        <p class="countdown"><span data-next-before></span> <strong data-next-days></strong> <span data-next-unit></span></p>
        <p class="next-date" data-next-date></p>
        <h3><a href="#milestones" data-next-link></a></h3>
        <p data-next-what></p>
        <p class="next-others" data-next-others></p>
      </section>
    </div>
  </section>
  <section class="shell dates" id="calendar" aria-labelledby="dates-title">
    <div class="section-heading">
      <h2 id="dates-title">${t.milestones}</h2>
      <div class="view-switch" role="group" aria-label="${t.viewChoice}" hidden>
        ${Object.entries(t.views).map(([view, name]) => `<button type="button" data-show="${view}" aria-pressed="false">${name}</button>`).join('')}
      </div>
    </div>
    <div class="explorer" data-view="calendar" hidden data-explorer data-from="${calendarStart}" data-more="${t.more}" data-empty="${t.emptyMonth}" data-free="${t.freeDay}" data-next="${t.nextDay}" data-last="${t.lastDay}" data-one="${t.count[0]}" data-many="${t.count[1]}">
      <p class="section-intro">${t.calendarText}</p>
      <fieldset class="topic-choice"><legend>${t.topicChoice}</legend>
        ${['', ...topics].map((topic) => `<label><input type="radio" name="explorer-topic" value="${topic}"${topic ? '' : ' checked'}><span>${escape(topic ? t.topic[topic] : t.all)}</span></label>`).join('')}
      </fieldset>
      <div class="explorer-grid">
        <div class="month">
          <div class="month-bar">
            <div class="month-fields">
              <select data-month-field aria-label="${t.monthField}" autocomplete="off">${months(lang).map(({ long }, index) => option(String(index + 1).padStart(2, '0'), long[0].toUpperCase() + long.slice(1))).join('')}</select>
              <select data-year-field aria-label="${t.yearField}" autocomplete="off">${years.map((year) => option(String(year), String(year))).join('')}</select>
            </div>
            <div class="month-buttons">
              <button type="button" class="button secondary" data-today>${t.today}</button>
              <button type="button" class="button secondary icon" data-previous aria-label="${t.previousMonth}"><span aria-hidden="true">‹</span></button>
              <button type="button" class="button secondary icon" data-following aria-label="${t.nextMonth}"><span aria-hidden="true">›</span></button>
            </div>
          </div>
          <table class="month-table" aria-label="${t.calendarTitle}">
            <thead><tr>${weekdays(lang).map(({ long, short }) => `<th scope="col"><abbr title="${long}">${short}</abbr></th>`).join('')}</tr></thead>
            <tbody data-month-body></tbody>
          </table>
          <div class="month-jump">
            <button type="button" class="text-button" data-jump="-1"><span aria-hidden="true">←</span> ${t.previousDates}</button>
            <button type="button" class="text-button" data-jump="1">${t.nextDates} <span aria-hidden="true">→</span></button>
          </div>
          <ul class="legend">${kinds.filter((kind) => open.some((event) => event.kind === kind)).map((kind) => `<li data-kind="${kind}">${t.kind[kind]}</li>`).join('')}</ul>
        </div>
        <div class="agenda" aria-live="polite">
          <div class="agenda-heading"><h3 data-agenda-title></h3><button type="button" class="text-button" data-whole-month hidden>${t.wholeMonth}</button></div>
          <ol data-agenda></ol>
        </div>
      </div>
      <div class="years">
        <h3>${t.yearsTitle}</h3>
        <table class="years-table"><thead><tr><td></td>${months(lang).map(({ long, short }) => `<th scope="col"><abbr title="${long}">${short}</abbr></th>`).join('')}</tr></thead><tbody data-years></tbody></table>
      </div>
    </div>
    <div class="milestones" id="milestones" data-view="list">
      <p class="result-count" role="status" data-one="${t.count[0]}" data-many="${t.count[1]}">${dated.length} ${t.count[1]}</p>
      <form class="filters" hidden aria-label="${t.milestones}">
        <label>${t.period}<select name="period">${option('upcoming', t.upcoming)}${option('past', t.past)}${option('all', t.all)}</select></label>
        <label>${t.topicFilter}<select name="topic">${option('', t.anyTopic)}${topics.map((topic) => option(topic, t.topic[topic])).join('')}</select></label>
        <label>${t.geographyFilter}<select name="jurisdiction">${option('', t.anyGeography)}${option('EU', t.jurisdiction.EU)}${option('ES', t.nationalOnly)}</select></label>
        <label>${t.kindFilter}<select name="kind">${option('', t.anyKind)}${kinds.map((kind) => option(kind, t.kind[kind])).join('')}</select></label>
        <label class="wide">${t.search}<input name="search" type="search" placeholder="${t.searchHint}"></label>
        <button class="button secondary" type="reset">${t.reset}</button>
      </form>
      <ul class="timeline" data-timeline>${dated.map((event) => timelineRow(event, data, guide, lang, path)).join('')}
      </ul>
      <p class="empty" hidden>${t.noResults}</p>
    </div>
  </section>
  <section class="exports-section" id="subscribe" aria-labelledby="exports">
    <div class="shell exports-inner">
      <div>
        <h2 id="exports">${t.exports}</h2>
        <p class="section-intro">${t.exportsText}</p>
      </div>
      <div class="exports">
        <label class="feed-choice" hidden>${t.feed}<select data-feed autocomplete="off">${feeds[lang].map((feed) => option(link(path, feed.path), feed.topic ? t.topic[feed.topic] : t.wholeFeed)).join('')}</select></label>
        <div class="subscription" data-subscription>
          <p data-subscription-note>${t.localSubscription}</p>
          <div class="subscription-tools" hidden>
            <div class="download-row">
              <a class="button primary" href="${calendarUrl}" data-google-feed>${t.openInGoogle}</a>
              <a class="button primary" href="${calendarUrl}" data-open-feed>${t.openInCalendar}</a>
            </div>
            <p>${t.subscribeHint}</p>
            <label for="feed-address">${t.feedUrl}</label>
            <div class="address-tools"><input id="feed-address" readonly><button type="button" class="button secondary" data-copy data-copied="${t.copied}" data-copy-failed="${t.copyFailed}">${t.copy}</button></div>
            <p class="copy-status" role="status"></p>
          </div>
        </div>
        <div class="download-row">
          <a class="button secondary" href="${calendarUrl}" download data-feed-download>${t.download}</a>
          <a class="button secondary" href="${link(path, 'calendar.json')}" download>${t.json}</a>
        </div>
      </div>
    </div>
  </section>
  <section class="review-section" id="under-review">
    <div class="shell">
      <div class="section-heading"><h2>${t.reviewTitle}</h2></div>
      <p class="section-intro">${t.reviewText}</p>
      <ul class="watch-list">${data.uncertainties.map((item) => `
        <li><div>${tag(t, item)} <span class="jurisdiction">${t.jurisdiction[item.jurisdiction]}</span></div>
          <h3><a href="${link(path, detail(lang, item.id))}">${escape(explain(item, data, guide, lang).name)}</a></h3>
          <p>${escape(explain(item, data, guide, lang).what)}</p></li>`).join('')}
      </ul>
      <details class="method">
        <summary>${t.methodology}</summary>
        ${t.methodologyText.map((paragraph) => `<p>${escape(paragraph)}</p>`).join('')}
      </details>
    </div>
  </section>
  <script type="module" src="${link(path, 'client.mjs')}${assets}"></script>`;
  return layout({ lang, path, otherPath: home(other), title: t.name, description: t.introduction, body, data, assets });
}

function countriesHtml(wallets, lang) {
  const t = labels[lang];
  const byStatus = [...wallets.countries].sort((a, b) => walletStatuses.indexOf(a.status) - walletStatuses.indexOf(b.status)
    || countryName(a.code, lang).localeCompare(countryName(b.code, lang), lang));
  return `
    <section class="countries" id="countries" aria-labelledby="countries-title">
      <h2 id="countries-title">${t.countriesTitle}</h2>
      <p>${t.countriesText} ${t.checked} ${dateHtml(wallets.checkedOn, lang)}.</p>
      <p>${t.officialLists}: ${Object.entries(wallets.lists).map(([list, url]) => `<a href="${escape(url)}">${t.walletLists[list]}</a>`).join(' · ')}</p>
      <ul class="country-summary">${walletStatuses.map((status) => [status, byStatus.filter((country) => country.status === status).length])
        .filter(([, count]) => count).map(([status, count]) => `<li data-wallet="${status}"><strong>${count}</strong> ${t.walletStatus[status]}</li>`).join('')}</ul>
      <ul class="country-list">${byStatus.map(({ code, status, name, when, fact, source }) => `
        <li data-wallet="${status}"><h3>${escape(countryName(code, lang))}</h3><span class="country-status">${escape(when ? when[lang] : t.walletStatus[status])}</span>
          <p>${name ? `<strong>${escape(name)}.</strong> ` : ''}${escape(fact[lang])}${source ? ` <a href="${escape(source)}">${t.countrySource}<span class="visually-hidden">: ${escape(countryName(code, lang))}</span></a>` : ''}</p></li>`).join('')}
      </ul>
    </section>`;
}

function detailPage(event, data, guide, wallets, lang, assets) {
  const t = labels[lang];
  const path = detail(lang, event.id);
  const other = lang === 'es' ? 'en' : 'es';
  const plain = explain(event, data, guide, lang);
  const heading = plain.name;
  const target = event.date ? '#calendar' : '#under-review';
  const back = event.date
    ? link(path, home(lang)) + (inCalendar(event) ? '?date=' + event.date : '') + '#calendar'
    : link(path, home(lang) + '#under-review');
  const basis = event.basis;
  const dateLabel = event.status === 'cancelled' ? t.formerDate
    : event.dateRole === 'reference' ? t.referenceDate : basis ? t.calculated : t.official;
  const basisHtml = basis && event.status !== 'cancelled' ? `
    <section class="detail-block">
      <h3>${t.basis}</h3>
      <p>${basis.amount} ${basis.unit === 'months' ? t.calendarMonths : t.calendarDays}</p>
      <ul class="reference-list">${basis.anchors.map((id) => {
        const anchor = data.events.find((event) => event.id === id);
        return `<li><a href="${link(path, detail(lang, id))}">${escape(anchor.title[lang])}</a><span>${dateHtml(anchor.date, lang)}</span></li>`;
      }).join('')}</ul>
    </section>` : '';
  const related = event.date ? sortedEvents(data.events).filter((item) => item.id !== event.id && item.references[0].source === event.references[0].source) : [];
  const relatedHtml = related.length ? `
    <section class="detail-block">
      <h3>${t.related}</h3>
      <ul class="reference-list">${related.map((item) => `<li><a href="${link(path, detail(lang, item.id))}">${escape(isAct(item) ? t.kind[item.kind] : explain(item, data, guide, lang).name)}</a><span>${dateHtml(item.date, lang)}</span></li>`).join('')}</ul>
    </section>` : '';
  const showCountries = event.id === 'eu-wallet-provision' && wallets;
  const body = `
  <article class="shell detail-page">
    <a class="back" href="${back}"><span aria-hidden="true">←</span> ${event.date ? t.calendarTitle : t.reviewTitle}</a>
    <header class="detail-header">
      <div>${tag(t, event)} <span class="jurisdiction">${t.jurisdiction[event.jurisdiction]}</span></div>
      <h1>${escape(heading)}</h1>
      ${event.date ? `<p class="detail-date">${dateHtml(event.date, lang)} <span>${dateLabel}</span></p>` : `<p class="detail-date">${t.uncertainty}</p>`}
    </header>
    <section class="plain-block" aria-labelledby="plain-title">
      <h2 id="plain-title">${t.plain}</h2>
      <dl>${Object.keys(t.question).filter((field) => plain[field]).map((field) => `
        <div data-question="${field}"><dt><svg viewBox="0 0 24 24" aria-hidden="true">${icons[field]}</svg>${t.question[field]}</dt><dd>${escape(plain[field])}${field === 'where' && showCountries ? ` <a href="#countries">${t.countriesLink}</a>` : ''}</dd></div>`).join('')}
      </dl>
      <p class="plain-checked">${t.checked} ${dateHtml(event.reviewedOn, lang)}. ${t.shortNotice}</p>
    </section>${showCountries ? countriesHtml(wallets, lang) : ''}
    <section class="legal" aria-labelledby="legal-title">
      <h2 id="legal-title">${t.legal}</h2>
      <div class="detail-grid">
        <div>
          ${heading === event.title[lang] ? '' : `<section class="detail-block"><h3>${t.legalTitle}</h3><p>${escape(event.title[lang])}</p></section>`}
          <section class="detail-block"><h3>${t.definition}</h3><p>${escape(event.obligation[lang])}</p>${event.dateNote && event.status === 'confirmed' ? `<p>${escape(event.dateNote[lang])}</p>` : ''}</section>
          <section class="detail-block"><h3>${t.audience}</h3><p>${escape(event.audience[lang])}</p></section>
          ${event.changeNote ? `<section class="detail-block"><h3>${t.update}</h3><p>${escape(event.changeNote[lang])}</p></section>` : ''}
          ${basisHtml}${relatedHtml}
        </div>
        <aside class="detail-aside" aria-label="${t.sources}">
          <h3>${t.sources}</h3>
          <ul class="reference-list">${event.references.map((ref) => {
            const source = data.sources[ref.source];
            return `<li><a href="${escape(source.url[lang])}">${escape(source.label[lang])}</a><span>${escape(ref.article[lang])}</span></li>`;
          }).join('')}</ul>
          <dl class="detail-meta"><div><dt>${t.topicFilter}</dt><dd>${event.topics.map((topic) => t.topic[topic]).join(' · ')}</dd></div><div><dt>${t.status}</dt><dd>${t[event.status]}</dd></div><div><dt>${t.revision}</dt><dd>${dateHtml(event.reviewedOn, lang)}</dd></div></dl>
        </aside>
      </div>
    </section>
  </article>`;
  return layout({ lang, path, otherPath: detail(other, event.id), title: heading + ' | ' + t.name, description: plain.what, body, data, assets });
}

// `assets` goes after the address of the styles and the script, so a new version never meets a cached old one.
export function renderPages(data, guide, wallets, assets = '') {
  const pages = new Map();
  for (const lang of ['es', 'en']) {
    pages.set(home(lang) + 'index.html', homePage(data, guide, lang, assets));
    for (const event of [...data.events, ...data.uncertainties]) {
      pages.set(detail(lang, event.id) + 'index.html', detailPage(event, data, guide, wallets, lang, assets));
    }
  }
  return pages;
}

export function renderSitemap(data, pages) {
  const addresses = [...pages.keys()].map((file) => data.site + file.replace(/index\.html$/, ''));
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + addresses.map((address) => '  <url><loc>' + escape(address) + '</loc><lastmod>' + data.reviewedOn + '</lastmod></url>\n').join('')
    + '</urlset>\n';
}
