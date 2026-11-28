# Newleaf

Newleaf is a browser-local recovery companion for sobriety milestones, prayer, morning and evening reflection, difficult moments, and Twelve Step sponsorship. It runs from static files and works offline after its first successful online load.

Newleaf is a partnership between John Hyder ([StepOneArt](https://steponeart24.com/)) and Matt Livingston ([voidhaze](https://voidhaze.com/)), who leads its design and development.

## Run locally

From this directory, serve `public/` with any static web server. For example:

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory public
```

Open [Newleaf locally](http://127.0.0.1:8765/). A local loopback address is a secure context for service workers. Use HTTPS for hosted or cross-device testing. Keep the hostname and port consistent to retain that browser profile’s data. The app has no build or install step.

## Tests

Unit tests cover date math and sobriety history, backup encryption and validation, the passcode lock and data encryption, calendar files, 90 in 90, amends suggestions, the backup reminder and the crisis-line region check. Release checks confirm that every script is in the offline shell, that manifest images exist, that the app and cache versions match, that library cross-references resolve, and that no asset is left unused. They need Node 20 or later and no packages:

```sh
npm test
```

`package.json` exists only for the test command. Cloudflare Pages still serves `public/` with no build. GitHub Actions runs a syntax check and the tests on every push and pull request (`.github/workflows/test.yml`).

## Static hosting and Cloudflare Pages

Serve the contents of `public/` as the web root with HTTPS and correct JavaScript, JSON and manifest MIME types. The site uses hash routing and supports links such as [Step Four](http://127.0.0.1:8765/#/toolkit/steps/step-4) without server-side routing rules. On other static hosts, mirror the security headers in `public/_headers` where supported. Serve `sw.js` with revalidation.

Cloudflare Pages can accept the `public` folder directly via **Workers & Pages → Create application → Get started → Drag and drop your files**. For Git integration, use no framework preset, set the output directory to `public`, and leave the build command empty or use Cloudflare’s documented no-op `exit 0`. The intended custom hostname lives in `public/js/config.js`. [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) · [Static HTML setup](https://developers.cloudflare.com/pages/framework-guides/deploy-anything/)

Production is configured for [newleafapp.org](https://newleafapp.org/) with the Cloudflare Pages project `newleafapp-pages` and the [newleafapp-pages GitHub repository](https://github.com/deftwebmaster/newleafapp-pages). Cloudflare deploys the `main` branch.

## Code map

| Location | Responsibility |
| --- | --- |
| `public/index.html` | Semantic entry point, stylesheet and native ES module |
| `public/js/config.js` | Product name, tagline, StepOneArt link, theme colors, deployment URL, app version |
| `public/js/registry.js` | Feature IDs, navigation placement, home cards and renderers |
| `public/js/app.js` | Hash routing, shell, actions, dialog, preference and PWA integration |
| `public/js/core/` | Calendar dates, time of day, IndexedDB, validated backups, content loader, growth mark, passcode hashing, record encryption, file saving and shared UI |
| `public/js/modules/` | Today, tracker and journey, milestone cards, prayers, guided practice, journal, check-ins, meetings, breathing, urge surfing and HALT, difficult moments, toolkit, Step Four inventory, Step Eight amends, settings, passcode lock and calendar reminders |
| `tests/` | Node unit tests (`npm test`) |
| `public/content/library.json` | Versioned recovery library and source metadata |
| `public/css/app.css` | Design tokens, Fraunces type, motion, adaptive layout, accessibility and print styles |
| `public/assets/fonts/` | Fraunces variable font files and their OFL license |
| `public/sw.js` | Versioned offline shell, cache cleanup and user-controlled updates |

[Architecture](docs/ARCHITECTURE.md) covers the design decisions and IndexedDB details. [Content guide](docs/CONTENT-GUIDE.md) covers schemas and editorial workflow.

## Add content or features

- Add a prayer in `prayers` with an immutable ID, category IDs, attribution, editorial status, optional text variants, and related prayer IDs. Keep unresolved historical text fields null.
- Add a difficult moment in `situations` with a choice label, grounding copy, principle, Newleaf prayers, reading ID, practical next actions and a connection prompt.
- Add sponsor resources in `resources`, `readings` or `worksheets`. Assign the relevant category or step, and link the IDs from the appropriate step or other resource. The existing templates render shareable routes and print styles.
- Add a feature by exporting its renderer and registering it in `registry.js`. The registry controls navigation and the Today resource cards. Add any new files to the worker’s shell list so they work offline.

## Branding and versions

Change in-app branding, the StepOneArt logo and artwork, the voidhaze marks (`partner.mark` for the Today hero, `partner.logo` for the About voidhaze page), and the deployment URL in `public/js/config.js`. Change surface colors and type in `public/css/app.css`. When rebranding, sync the browser-facing manifest, initial HTML metadata, offline title, and icon files. Keep the manifest ID and app scope stable for existing installs. The app uses the current host for preview links and the configured base URL on the production origin.

Update `config.version` for an app release and `library.json`’s `version` for a content release. Increment `CACHE_VERSION` in `sw.js` whenever any precached file changes, even for content-only releases. Increment database and backup schemas only for data format changes and provide explicit migration code.

The [daybreak artwork](public/assets/images/daybreak.jpg) was generated with built-in ImageGen. Its complete generation prompt is recorded in the [architecture notes](docs/ARCHITECTURE.md#artwork).

## Local data and PWA behavior

Browser storage is tied to the site’s origin. To move data from a previous Newleaf address, create an encrypted backup in Settings on the previous site, then restore it in Settings on `newleafapp.org`.

The `daymark-local` IndexedDB database uses schema 5. It retains its original name so existing installs keep their data. Journal drafts and Step Four drafts are stored separately from their saved entries. Step Four keeps the current prompt with each draft. Drafts save half a second after typing stops and immediately when leaving the page. Synchronous localStorage hints for theme, text size and motion avoid a flash or reflow at startup. IndexedDB is authoritative. Open tabs keep each other up to date through a BroadcastChannel.

Personal data stored in the browser is readable within that browser profile. After the first meaningful save, Newleaf asks the browser to keep its storage persistent so it isn't cleared automatically. Settings shows whether the browser agreed. An optional passcode in Settings hides the journal, check-ins, Step Four inventory and amends list on this device. With encryption turned on, it also encrypts them. A forgotten passcode then makes them unrecoverable without a backup. New backups are encrypted with a user-chosen password and can include the profile and settings, journal entries and drafts, Step Four inventory and drafts, the amends list, the meeting log and check-ins. Today suggests a backup when there's writing and no backup in the last 30 days. Settings shows when this browser last saved a backup. In a Home Screen app on iPhone or iPad, backups and images open the share sheet, where **Save to Files** works. Keep the backup file and password together for restore. Restore replaces the sections shown in the confirmation dialog. Older JSON backups are still supported. Clearing personal data erases all personal stores. If IndexedDB is unavailable or another tab blocks it, Newleaf displays a notice with a Reload button and keeps changes in memory for that visit. If another tab updates the database, this tab asks for a reload before saving again.

The browser downloads the app shell and library during the initial service worker installation. Subsequent updates prepare a complete cache and wait for **Reload to update**. An open or installed app checks for updates at most once an hour when it comes back on screen. Web links and phone services require their respective connections. Install instructions are in Settings. On iOS, open the app in Safari and use **Share → Add to Home Screen**.

## Verification and launch limits

- Chromium browser checks covered all ten difficult moments, both reflections, the twelve step guides, search and language switching, favorites, assignment link fallback, printable worksheet layout, local storage, invalid imports, backup restore, and destructive-action confirmation.
- Checked Chromium install eligibility and manifest validation, an offline deep-link reload, and a two-version service worker update that preserved local data.
- Checked keyboard navigation and focus, light and dark themes, narrow and landscape layouts, enlarged reading text, and calendar calculations across daylight saving transitions and leap years.
- Physical-device installation, VoiceOver and TalkBack walkthroughs, and production-origin smoke tests remain release checks. Native sharing varies by browser. The app offers clipboard and manual copying where needed.
- The library includes cleared prayer text and excerpts, the short Serenity Prayer, the Step Eleven Peace Prayer, and original Newleaf companion prayers. The emergency and crisis numbers are labeled for the United States and shown first on devices in U.S. time zones. Elsewhere, the app leads with a link to find a local helpline. Morning and evening reminders are offered as a calendar file, so the app needs no server or notification permission. See the [editorial record](docs/EDITORIAL-REVIEW.md).

[Implementation plan](docs/IMPLEMENTATION-PLAN.md) · [Roadmap](docs/ROADMAP.md)
