# eIDAS2 Calendar

A bilingual calendar of verifiable EU and Spanish dates for the European Digital Identity Wallet and trust services.
Each milestone links to its official text and identifies the provision, affected parties, review date and status.

## Run locally

Use Node.js 22 or newer. The project has no package dependencies.

```sh
npm test
npm run build
npm start
```

The local server listens on `http://127.0.0.1:4177/`. Spanish is at `/` and English is at `/en/`.
Set `EIDAS_PORT` to change the loopback port. The build writes the site, JSON and calendar to `dist/`.

## Data and coverage

The release dataset lives in [data/calendar.v1.json](data/calendar.v1.json). `schemaVersion` defines the shape.
`version` identifies the editorial release and `reviewedOn` records its latest research cutoff. Git preserves each
revision. The JSON export contains the same source registry, dated records and undated records as the input.

- `sources` identifies the official origin and locale of each text. An event's first reference is its primary
  evidence. Other references may supply a trigger, consolidation, amendment or competent authority guidance.
- `events` identifies the stable record ID, jurisdiction, date, kind, status, title, affected parties,
  obligation or legal effect, provisions and date of review. Calculated dates also name the triggering records,
  unit and amount. The jurisdiction is the rule's level, so EU records include Spain where the EU rule applies.
- `dateRole: "reference"` marks a statutory date or civil anniversary whose exact cutoff remains open.
  The website shows the reason in both languages. These dates have a visibly marked title and tentative
  status in the feed.
- `uncertainties` tracks drafts, conditional rules and unresolved interpretations without an assigned calendar date. A confirmed public
  participation deadline can have a dated record linked to the ministry's announcement.

See the [source review](docs/source-review.md) for the initial coverage, date checks and limitations.

## Feed subscription and revisions

The site and feeds are static. On an HTTPS host, use one permanent URL ending in `/calendar.ics` and serve it as
`text/calendar; charset=utf-8`. The two localized pages reveal the same subscription URL on HTTPS using the
address of the current deployment. Links work from a domain root or a project subdirectory.
Calendar clients control their refresh interval. Importing the downloaded file creates a snapshot.

All dates are civil dates and use iCalendar `VALUE=DATE` for both start and end. The exclusive end is the next
civil date, including across daylight-saving changes. The live upcoming filter compares each date with today
in Europe/Brussels or Europe/Madrid. The feed uses Spanish event titles and bilingual descriptions. UTC
`DTSTAMP` and `LAST-MODIFIED` record the event revision, independent of the build time. The encoder follows
[RFC 5545](https://www.rfc-editor.org/rfc/rfc5545) for TEXT escaping, CRLF and UTF-8 byte folding.

For future releases, use the following editorial workflow.

1. Compare the Official Journal, consolidated text and any amendments or corrigenda. Update the linked
   citations and record the verification date. Advance the dataset version when its contents change.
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
   start at version 1.0.1. Preserve the final `dist/calendar.ics` bytes in `data/releases/<version>.ics`
   and tag the release so the next revision can compare the actual feeds.

For a genuinely new occurrence give it a new ID and use sequence zero. When an undated watch item gains a
confirmed date, move it to the dated records with the same ID so its link remains valid. A replacement obligation
gets its own ID if it is legally distinct from the original one.
