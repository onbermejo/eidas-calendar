# eIDAS2 Calendar

A bilingual calendar of verifiable EU and Spanish dates for the European Digital Identity Wallet and trust services.
Each milestone links to its official text and identifies the provision, affected parties, review date and status.
Every date also has a short explanation for readers who are not lawyers: what it is, where it stands, whether it affects
them, where it applies and what happens if it is not met.

The home page has two views of the same dates. The calendar runs from 24 December 2026 to the last date, with a month
grid, the text of the chosen day and a table of all the years; `?date=2027-05` or `?date=2027-05-21` opens a month or a
day. The list also has the past dates, the publications and the entries into force, with filters, and works without
JavaScript.

It is an independent project, not linked to the European Commission or any public administration. The official texts
prevail over anything shown here, and nothing here is legal advice.

## Run locally

Use Node.js 22 or newer. The project has no package dependencies.

```sh
npm test
npm run build
npm start
```

The local server listens on `http://127.0.0.1:4177/`. Spanish is at `/` and English is at `/en/`.
Set `EIDAS_PORT` to change the loopback port. The build writes the site, the JSON export and the calendars to `dist/`.

## Data and coverage

The release dataset lives in [data/calendar.v1.json](data/calendar.v1.json). `schemaVersion` defines the shape.
`version` identifies the editorial release and `reviewedOn` records its latest research cutoff. `site` is the public
address used in canonical links, the sitemap and the feeds. Git preserves each revision. The JSON export contains the same source registry, dated records and undated records as the input.

- `sources` identifies the official origin and locale of each text. An event's first reference is its primary
  evidence. Other references may supply a trigger, consolidation, amendment or competent authority guidance.
- `topics` assigns each record to the wallet, trust services or electronic identification. The site filters by
  topic, and the wallet and trust services have their own feeds.
- `events` identifies the stable record ID, jurisdiction, date, kind, status, title, affected parties,
  obligation or legal effect, provisions and date of review. Calculated dates also name the triggering records,
  unit and amount. The jurisdiction is the rule's level, so EU records include Spain where the EU rule applies.
- `dateRole: "reference"` marks a statutory date or civil anniversary whose exact cutoff remains open.
  The website shows the reason in both languages. These dates have a visibly marked title and tentative
  status in the feed.
- `uncertainties` tracks drafts, conditional rules and unresolved interpretations without an assigned calendar date. A confirmed public
  participation deadline can have a dated record linked to the ministry's announcement.

The calendar covers every implementing act based on eIDAS since the 2024 reform, the dates those acts set and a
selection of Spanish national rules. See the [source review](docs/source-review.md) for the date checks and limitations.

## Plain explanations and countries

[data/explanations.json](data/explanations.json) holds the plain texts in both languages, apart from the dataset. Rewording
one does not change a calendar entry that people have already subscribed to, so it needs no new version.

- `records` explains each deadline, application, end of a transition, hearing and undated item under its ID.
  `highlight` puts a record first among the dates of the same day.
- `acts` says what each act is about, for its publication and its entry into force, and `duties` what happens when it
  is not met.

[data/countries.json](data/countries.json) says where the wallet stands in each of the 27 Member States, with the source
of each claim and the date of the check. The page of the wallet deadline shows it. The build stops when an explanation or
a country is missing.

## Source check

```sh
npm run check:sources
```

The check asks the [EU Publications Office](https://publications.europa.eu/webapi/rdf/sparql) and the
[BOE open data service](https://www.boe.es/datosabiertos/) whether something needs a review. It reports:

- a new act based on eIDAS or amending it, and a correction of any of them in English or Spanish
- a date in the official record or in the text of an act that no event covers
- a recent EU document whose title mentions digital identity, trust services or business wallets
- a new consolidated version of Law 6/2020, or a general provision in the BOE about the same subjects
- a change of countries in the Commission's lists of certified and candidate wallets

No date goes unexplained. Each one is either an event that cites the act or has a written reason in
[data/source-watch.json](data/source-watch.json), which also lists the acts already reviewed. The check ends with 0 when
there is nothing new, 1 when there is something to review and 2 when it could not finish. It never edits the calendar.
Periods written in words, such as "twelve months after publication", still need a person to read the act.

## Feed subscription and revisions

The site and feeds are static. Serve the feeds over HTTPS as `text/calendar; charset=utf-8`. Their addresses are
permanent:

| Contents | Spanish | English |
| --- | --- | --- |
| All dates | `/calendar.ics` | `/en/calendar.ics` |
| Wallet | `/cartera.ics` | `/en/wallet.ics` |
| Trust services | `/servicios-de-confianza.ics` | `/en/trust-services.ics` |

An event has the same UID and revision in every feed. The localized pages show the subscription URL on HTTPS using the
address of the current deployment. Links work from a domain root or a project subdirectory. The feeds suggest a daily
refresh, and each calendar client decides. Importing the downloaded file creates a snapshot.

All dates are civil dates and use iCalendar `VALUE=DATE` for both start and end. The exclusive end is the next
civil date, including across daylight-saving changes. The live upcoming filter compares each date with today
in Europe/Brussels or Europe/Madrid. UTC
`DTSTAMP` and `LAST-MODIFIED` record the event revision, independent of the build time. The encoder follows
[RFC 5545](https://www.rfc-editor.org/rfc/rfc5545) for TEXT escaping, CRLF and UTF-8 byte folding.

For future releases, use the following editorial workflow.

1. Run `npm run check:sources` and read what it reports in the Official Journal, the consolidated text and any
   amendments or corrigenda. Update the linked citations and record the verification date here and in
   `data/source-watch.json`. Advance the dataset version when its contents change.
2. Keep the ID of an existing milestone when correcting its date or calendar content. Increase its
   `sequence` and set `revisedAt` to a later UTC timestamp with second precision. A source change that
   changes the calendar text of multiple events requires a revision for each affected event. A review-only
   update preserves the calendar revision.
3. If an event is withdrawn, keep its ID and last calendar date, set `status` to `cancelled`, add a
   bilingual `changeNote` with the reason and cite the official change. Increase its revision. The feed keeps
   the tombstone as `STATUS:CANCELLED` and the site shows it under All dates. Keep tombstones in subsequent
   releases so a subscriber can see the withdrawal after missing a refresh. Client handling depends on
   the calendar application. The feed is a subscription snapshot.
4. Run `npm run check:update -- <previous-release-git-ref>`, then `npm test` and `npm run build`.
   The update check compares the previous tagged dataset and archived feed with the candidate. Feed archives
   start at version 1.0.1, and the English one at 1.1.0. Preserve the final bytes of `dist/calendar.ics` and
   `dist/en/calendar.ics` in `data/releases/<version>.ics` and `<version>.en.ics`, and tag the release `data-v<version>`
   so the next revision can compare the actual feeds.

For a genuinely new occurrence give it a new ID and use sequence zero. When an undated watch item gains a
confirmed date, move it to the dated records with the same ID so its link remains valid. A replacement obligation
gets its own ID if it is legally distinct from the original one.

## Automation

[The workflow](.github/workflows/calendar.yml) tests and builds every change, and runs the source check on weekdays.
The site is published only when the repository variable `PUBLISH_PAGES` is `true`.

## License

The code is under [Apache-2.0](LICENSE). The dataset, the feeds and the texts are under [CC BY 4.0](LICENSE-DATA.md).
