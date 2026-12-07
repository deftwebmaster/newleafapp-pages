# Architecture

## Static app and navigation

`public/` is both the source for the browser and the deployment output. A static host serves the entry point, CSS, native JavaScript modules, JSON, images, and the manifest. Recovery features run without server endpoints or runtime dependencies.

`app.js` is the entry point. It routes, renders, wires shared events and starts the app. The rest of the shell lives in `js/shell/`: `context.js` holds shared state (`app`, `main`, `dialog`, filters) and the `shell` hooks that `app.js` fills in at startup, so other modules can redraw the page without importing `app.js`. `dialog.js` opens dialogs and saves generated files, `drafts.js` saves journal and Step Four drafts, and `privacy.js`, `profile.js`, `writing.js`, `sponsees.js`, `push.js` and `pwa.js` each export a map of `data-action` handlers. `writing.js` exports `formHandlers`, keyed by form ID, which other shell modules extend. Every submission inside `main` is cancelled first, so no form can be sent to a server and private text never ends up in a URL.

The registry maps an ID to a renderer, label, icon, navigation group, enabled status, and optional Today card. Routes use `#/<feature>/<optional segments>`; a hash change re-renders the current module and moves keyboard focus to the main landmark. Browser Back and Forward retain route history. For a new module, export a renderer that accepts the context and returns `{ title, html }` for a known route or `null` for an unknown one. Add `shareTitle` to a detail with a public share button. Use the existing UI helpers to escape display text and build links, cards and reading sections.

The browser requests the app shell for each direct link. Fragments remain in the browser, including for difficult-moment screens. Browser history can retain those fragments. There is no app-level history of situation visits, and requests contain no personal recovery information. Shared routes identify resources. The preview shares its actual origin, and the configured production origin can supply a canonical base.

## Guide pages for search engines

`scripts/build-site.mjs` reads `content/library.json` and writes static pages into folders it owns (`guides`, `prayers`, `steps`, `moments`, `practice`, `principles`, `new-to-recovery`, `find-a-meeting`), plus `robots.txt` and `sitemap.xml`. The pages use `app.css` and no JavaScript, include only prayers cleared for publication, and carry a canonical link, Open Graph tags and JSON-LD (Article or CollectionPage, plus BreadcrumbList). JSON-LD is a data block, so the `script-src 'self'` policy doesn't need to change. `npm test` rebuilds the pages in memory and fails if a committed file differs or is no longer generated. The service worker doesn't cache them. They're plain pages for visitors who arrive from search. Each page has its own Open Graph image in `public/assets/og/`, named after its path (for example `steps-step-4.jpg`), showing the page's kicker, title and opening line. `scripts/build-og.mjs` serves `scripts/og/render.html`, which draws every card on a canvas in a browser, and saves each as a JPEG. The tests fail if a page has no card or a card has no page.

## Reminder notifications

Notifications are optional and off by default. `js/core/push.js` subscribes with the VAPID public key in `config.push`, then posts the push address, its keys, the device time zone and the chosen reminders (`morning`, `evening`, `checkin`, `principle`, each with a local `HH:MM`) to `https://push.newleafapp.org/subscriptions`. A copy of the schedule is kept in the `push-reminders` profile record so Settings can show it. It isn't backed up, because a subscription belongs to one browser. Turning notifications off, or clearing personal data, unsubscribes the browser and deletes the schedule.

The `newleaf-push` Worker (`edge/push/`) stores subscriptions and reminders in D1, with a precomputed `next_at` per reminder. A cron trigger runs every minute, sends due reminders with RFC 8291 encryption and RFC 8292 VAPID signing using Web Crypto, and schedules the next one in the subscription's time zone, so reminders keep local time through daylight saving changes. Reminders more than 30 minutes late are skipped. Workers rate limiting allows about 30 writes a minute per IP address and 3 test notifications a minute per subscription. These limits are approximate and counted per Cloudflare location. A second cron trigger on Sundays removes subscriptions not refreshed in 180 days, and the app resends its schedule at most weekly when it's opened or comes back on screen, so subscriptions in use stay current. The payload holds fixed text and an app route. The service worker shows it and focuses or opens Newleaf at that route when it's tapped. On iPhone and iPad, Web Push needs the Home Screen app, and Settings says so in Safari.

## Site analytics

The online production app embeds a sandboxed frame from `metrics.newleafapp.org` once per document load. The separate Cloudflare Worker `newleaf-analytics` serves the frame from `edge/analytics-worker.js`. Deploy that module with its shared import in `public/js/core/analytics-source.js` when the Worker changes. Cloudflare Pages only deploys `public/`.

The frame sends a GA4 page view for the Newleaf homepage with a fixed referral label when available. It has separate browser storage and receives no app route, recovery data, raw referrer, or arbitrary campaign values. The Worker enables host-only 90-day analytics cookies for U.S. requests without Global Privacy Control. Other requests use GA4 cookieless signals. Advertising consent and personalization are disabled. When the `CF_BEACON_TOKEN` variable is set, the same frame also loads the Cloudflare Web Analytics beacon with single-page tracking off, so both tools count the same frame loads and can be compared. The beacon is never allowed on the app page: its `script-src 'self'` policy blocks it, which keeps route changes such as `#/moment/urge` out of analytics. The frame sends `Referrer-Policy: strict-origin`, so requests carry only `https://metrics.newleafapp.org/`. Deploy the Worker with `npx wrangler deploy --config edge/analytics-wrangler.toml`.

## Data

Database `daymark-local`, version 6. Each store uses `id` as its key path. The name predates the Newleaf rename and stays fixed so existing installs keep their data.

| Store | Key | Value |
| --- | --- | --- |
| `profile` | `sobriety` | Local calendar date as `YYYY-MM-DD`. No record when unset. |
| `profile` | `sponsor`, `backup-contact` | `{ name, phone }`. Name may be empty, phone needs three or more digits. No record when unset. |
| `profile` | `last-backup` | Local timestamp of the last saved or shared backup file. Excluded from backups. |
| `profile` | `backup-reminder` | Timestamp until which the Today backup reminder stays hidden. Excluded from backups. |
| `profile` | `app-lock` | `{ salt, hash, iterations }` for the optional passcode, a base64 PBKDF2-SHA-256 hash. Excluded from backups and kept on restore. Clearing personal data removes it. |
| `profile` | `vault` | `{ salt, iv, wrapped, iterations }` when encryption is on: the AES-GCM data key, wrapped with a key derived from the passcode. Excluded from backups and kept on restore. |
| `profile` | `sobriety-history` | Earlier sober periods, `[{ start, end }]`, up to 100. |
| `profile` | `phone-list` | `[{ id, name, phone, role }]`, up to 50 people. |
| `profile` | `home-group` | Meeting name string. No record when unset. |
| `profile` | `meeting-goal` | `{ start }` for 90 meetings in 90 days. No record when unset. |
| `profile` | `push-reminders` | `{ timeZone, reminders: [{ kind, time }] }` while notifications are on. Excluded from backups. |
| `preferences` | `theme`, `language`, `size`, `motion`, `shortcut`, `onboarding`, `hideJournalPreviews`, `hostPresets`, `stepBookmark`, `showTotalDays`, `sponsorMode` | One validated setting per record |
| `favorites` | Resource route path | Presence means saved |
| `journal` | Local calendar date as `YYYY-MM-DD` | `{ id, gratitude: [up to 3 strings], reflection }`, one entry per day |
| `journalDrafts` | Local calendar date as `YYYY-MM-DD` | The entry being edited, separate from the saved journal |
| `inventory` | Entry UUID | `{ id, worksheet, date, updated, answers }`, with an answer for each worksheet prompt |
| `inventoryDrafts` | Entry UUID or `new-<worksheet>` | Inventory fields with `prompt`, the zero-based active prompt. One new-entry draft per worksheet. |
| `amends` | Entry UUID | `{ id, name, harm, amend, status, date, updated }`. Status is `not-ready`, `willing` or `made`. |
| `meetings` | Entry UUID | `{ id, date, name, note }` |
| `checkins` | Local calendar date as `YYYY-MM-DD` | `{ id, mood (1–5), craving (0–10), triggers, note, updated }`, one per day |
| `sponsees` | Entry UUID | `{ id, name, phone, date, step (0–12), notes, log: [{ date, note }], updated }`. Phone may be empty and date null. Up to 100 people and 100 log entries each. |
| `metadata` | `schema` | Schema marker |

Version 1 created `profile`, `preferences`, `favorites` and `metadata`. Version 2 added `journal`, and version 3 added `journalDrafts` and `inventory`. Version 4 added `inventoryDrafts`, version 5 added `amends`, `meetings` and `checkins`, and version 6 adds `sponsees`. Add future stores by checking `oldVersion` in `onupgradeneeded` and keeping existing data. Updating a preference writes its individual key. Toggling a favorite writes or deletes its key. Saving a journal or inventory entry writes the entry and removes its draft in the same transaction. Clear updates all personal stores, while backup restore updates only the backed-up stores.

After a write commits, the visible state is updated directly. Only a full restore rereads every store. Each write posts a message on the `newleaf-storage` BroadcastChannel. Other open tabs reread storage when they're visible and the user isn't mid-edit. Without BroadcastChannel, a tab rereads on focus.

Opening the database allows 10 seconds and retries one failed open. If it still can't open, or another tab blocks an upgrade, the app runs from memory and shows a notice with a Reload button. If another tab upgrades or deletes the database, the connection closes. Later writes then fail with a reload message instead of being lost silently.

Journal entries and drafts may be dated up to two days after the device's current date, both in storage and in backups. A backup made after midnight in one time zone can then be restored where it's still the previous day. Each data section allows up to 40,000 records, and the encrypted payload may be up to 48 MB.

After the first meaningful save, the app asks the browser to keep its storage persistent (`navigator.storage.persist()`). Settings shows whether the browser agreed. Drafts save 500 ms after typing stops. They save immediately before navigation, when the page is hidden, and before a reload or update.

The localStorage keys `daymark.theme`, `daymark.size` and `daymark.motion` are synchronous copies for first paint. They're written only when they differ from the defaults. Successful database reads replace them with the authoritative values.

Optional encryption covers the journal, journal drafts, check-ins, Step Four inventory and drafts, the amends list and sponsees. A random AES-GCM-256 data key encrypts each record as `{ id, sealed: { iv, data } }`. The store name and record ID are authenticated as additional data, so sealed records can't be moved between stores or keys. The data key is wrapped with an AES-GCM key derived from the passcode (PBKDF2-SHA-256, 310,000 iterations). Changing the passcode rewraps only the key, and saves the new passcode check and the rewrapped key in one transaction so they can't disagree. Record IDs, which are dates and UUIDs, and record counts stay visible. While locked, the key is dropped from memory along with the decrypted records. Turning encryption on or off rewrites all private records in one transaction. Web Crypto runs before each transaction opens, because a transaction closes while it waits on other work. A forgotten passcode makes encrypted records unrecoverable, and the interface says so before encryption is turned on.

The optional passcode lock covers the journal, check-in, Step Four inventory, amends and sponsee routes. Today's sponsor mode card shows counts only, never names. Exports and restores ask for the passcode while the lock is on. It locks when the app opens and after a minute in the background. Each failed attempt after the fifth adds an increasing delay. On its own, the lock hides pages without encrypting them, and the interface says so. Encryption is a separate opt-in that needs the passcode.

Encrypted backup format version 2 added Step Four drafts. Version 3 added the amends, meeting and check-in sections and the new profile fields, and version 4 adds sponsees. Profiles from older backups keep this device's history, phone list and meeting setup on restore. Each encrypted backup wraps selected sections in an AES-256-GCM payload using Web Crypto. The envelope contains `{ format, version, salt, iv, ciphertext }`. Each export uses a fresh 16-byte salt and 12-byte nonce. PBKDF2 uses SHA-256 and 600,000 iterations. The format and version are authenticated with the ciphertext. The password is required for restore and is held only for the operation.

Import accepts encrypted format version 1 and earlier `daymark-backup` JSON files (versions 1 and 2). The unencrypted legacy restore path preserves the backup contact, drafts and inventory. New imports validate the envelope size, decrypt and validate the selected sections, then show the restore scope for confirmation. Restore writes all selected sections in one IndexedDB transaction.

## Visual system

Headings use Fraunces, a variable serif under the SIL Open Font License, bundled in `public/assets/fonts` with its license so it works offline. Its `SOFT` and `WONK` axes give the wordmark and italic tagline their rounded, leafy character. Surfaces sit on a faint grain texture (`assets/images/grain.svg`) with layered shadow tokens. On phones the tab bar floats as a frosted pill.

The growth mark (`js/core/growth.js`) is an SVG sprig that gains a leaf on the calendar days of the 24-hour, 1-week, 30-, 60- and 90-day, 6- and 9-month, 1-year, 18-month and 2-year milestones, and blooms at two years. Leaf days come from `sobriety()`, so a leaf never appears before its milestone. A ring around it fills toward the next milestone. The Today hero follows the local time of day (morning, afternoon, evening, night) with a greeting, a suggested practice and a tinted sky. These are CSS overlays on the single daybreak image, so no extra artwork is needed.

Route changes use the View Transitions API where available, and cards rise in on arrival. Milestone days get drifting leaves. All motion stops when the device or the app's Motion setting asks for reduced motion. The CSP disallows inline `style` attributes, so dynamic values such as the breathing phase length are set through the CSSOM (`style.setProperty`).

Milestone share cards come in four designs (Sunrise, Meadow, Night sky and Bloom), three shapes (4:5 post, 9:16 story and square) and a choice of messages, including up to 48 characters of the person's own. They're drawn on a canvas from the bundled artwork and fonts, previewed as the canvas itself (no `blob:` image URLs under the CSP), and shared through the Web Share API with a download fallback. The picker also offers today's day count. They show the milestone only, never the sobriety date.

Generated files (backups, calendar reminders, milestone images) are saved by `js/core/files.js`. Home Screen apps on iPhone and iPad use the share sheet, which offers Save to Files. Other browsers use a download link. Backups and calendar files are saved from a Save button in a second dialog, so the share sheet gets a fresh tap after the slow encryption step.

Daily reminders are an `.ics` calendar file with floating local times and a daily repeat. The calendar app delivers the alerts, so there's no server or notification permission. The file contains only the reminder text and a link to the practice.

## Calendar model

The chosen local date counts as zero. An integer Gregorian ordinal gives elapsed calendar days across daylight saving time and leap years. The “24 hours” milestone uses the next calendar date. Months and years use the start date as the anchor and clamp to the last day of shorter target months. Progress measures the fraction from the latest milestone or day zero to the next milestone. The app checks the local date on focus, on visibility, and periodically while open. The prayer and the spiritual principle of the day rotate with a step that has no common factor with the list length, so every item comes up. The meeting finder opens a map search in Apple Maps on iPhone, iPad and touch Macs, and Google Maps elsewhere. The maps app handles location, and Newleaf never reads it.

## Loading performance

`index.html` lists every app module with `<link rel="modulepreload">`, between `modulepreload` markers, so the browser fetches them in parallel instead of discovering imports one level at a time. It also preloads the upright Fraunces font. `npm run build:site` rewrites the list from the import graph (`scripts/preload.mjs`), and a test fails if it's out of date. `_headers` doesn't send `no-transform`, so Cloudflare compresses HTML, CSS, JavaScript and JSON. Keep Cloudflare features that rewrite pages, such as Rocket Loader and Email Obfuscation, turned off for newleafapp.org. Images are sized to about twice their largest display size: the crests at 512 px and the About artwork at 800 px, all WebP, and the QR code at 512 px with a 64-color palette. Earlier, larger versions are in git history. The install icons and the About artwork aren't precached. They load from the network when needed.

## PWA

Install precaches the complete release in a cache keyed by scope and version. The worker caches the HTML entry point by its directory URL so the Pages redirect from `index.html` works with offline navigation. It serves the entry point and static assets from the same cache to keep the shell and content on the same release. The fallback page handles other navigation in scope when the network is unavailable. Unlisted requests use the network. The app does not cache external pages or place personal data in Cache Storage. When the app becomes visible or comes back online, it checks for a new worker at most once an hour, because installed apps can stay open for days. The manifest includes real screenshots and shortcut icons for richer install sheets.

A new worker remains waiting while the current worker serves installed clients. The app displays **Reload to update** when the worker has cached the new release. Selecting it sends an activation message and reloads that tab after the controller changes. Activation removes old app caches in the same scope and leaves IndexedDB intact. Other open tabs continue showing their current page and receive the new files when reloaded. Every deployment that changes the shell or library must use a new cache version.

## Accessibility

Settings groups its sections in four `details` elements. A route such as `#/settings/people` or `#/settings/privacy` opens one group, which lets other pages link straight to the right place. After saving a check-in or logging a meeting, focus moves to the result instead of the top of the page.

Use native links, forms, fieldsets, buttons, and dialogs. The shell provides labeled navigation, a skip link and a focus target for route changes. Confirm destructive changes in a modal with focus initially on Cancel. Use the system text scale, three reading sizes, sufficient text and focus contrast, reduced-motion preferences, and responsive navigation. Screen reader and native installation checks should be repeated on physical devices before publication.

## Artwork

The built-in ImageGen tool generated the landscape and reframed it for the larger StepOneArt crest. The active photo is `public/assets/images/daybreak.jpg`. The original generation prompt was:

> Create a landscape 3:2 image for the right half of a premium recovery companion web app hero. Editorial analog landscape photograph, lightly film-grained, timeless and peaceful. Sunrise in the Appalachian foothills, slender layered jade and dark forest green ridges, valley mist, a small soft golden sun just above the hills in the upper middle-right, deep grassy foreground with delicate backlit meadow stems at the far right edge. Celadon shadows and warm amber sky, restrained palette, cinematic and quiet, realistic image with good tonal depth, dark left margin for a forest-green gradient overlay leading into the hero card. No people, buildings, type, borders, graphics, lens flare or excessive saturation. Strong composition when cropped in wide and narrow frames.

The edit prompt used the original sunrise as its image reference.

> Reframe the supplied Daymark sunrise landscape photograph for the website hero, landscape 3:2. Keep the recognizable Appalachian foothill landscape, layered jade and forest green ridges, soft valley mist, and dark botanicals in foreground, as well as the warmth and film texture of the reference. Change the composition decisively: position the only sun as a distinct round golden-white disc centered about 58% from the left and 43% down from the top, sitting just clear above the distant ridgeline. Give the disc about 3% of the image width, with a soft warm halo and open sky so its round edge reads clearly in a phone crop. Keep the left 40% rich dark evergreen with quiet low-detail texture for overlaid cream text. The bottom right should have natural muted detail for a separately overlaid crest. Retain realistic morning exposure, warm olive and amber light on the right, and soft foreground grasses. Recompose the ridgeline descending from left to that low sunrise and rising gently on the far right. The file is the landscape photograph only, with no logo, badge, letters, double sun, graphics, border, lens flare, or blown-out haze.

The wordmark, favicon, and install icons use the supplied dew-covered leaf concept. The 512-pixel maskable icon uses the full-bleed artwork with the leaf in the central safe area. The Newleaf social card is exported at 1200 × 630 pixels as `public/assets/images/newleaf-share-mattlivingston.jpg`. It shows the app's sunrise artwork, Fraunces type, the StepOneArt crest and Matt Livingston's logo. Give a redesigned card a new filename so link-preview caches fetch it again. Static Open Graph metadata points to the production image so link previews can load without JavaScript.
