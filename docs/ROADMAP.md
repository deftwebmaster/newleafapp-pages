# Roadmap

## Release checks

- Confirm real-device installation and offline reopening on iOS and Android. Walk through keyboard, VoiceOver and TalkBack navigation.
- On newleafapp.org, verify installability, deep links, updates and offline content after each release.
- On iPhone and Android, check Save to Files for backups and images, opening calendar files, sending texts, encryption and vibration.
- Feedback from recovery and sponsorship readers is welcome, but it isn't required before a release. Matt Livingston decides what ships.

## After release

- Add more edited prayers, literature assignments and printable resources using stable IDs.
- Explore a spiritual principles library and clinically appropriate links to meeting and recovery-support resources.
- Shipped in 1.9: start-again flow with sobriety history, phone list, sending the gratitude list, urge surfing and HALT, daily check-ins, meeting log with 90 in 90, Step Eight amends list, and optional encryption. Next, test these on real devices.
- Polished in 1.9: I Need a Moment puts saved contacts first, Today is shorter (compact backup reminder, two-column practice tiles with done checks, New to Recovery hidden after 90 days), Settings is grouped into four collapsible sections with routes such as `#/settings/privacy`, check-ins show a summary once saved, older milestones fold away, and new features have their own icons. Automated accessibility checks pass. A VoiceOver and TalkBack walkthrough on real devices is still open.
- 1.9.1 fixes: passcode changes with encryption on are saved in one step, unsaved check-in, meeting and amends text survives background refreshes, earlier sober time can't overlap, the urge timer lets the screen sleep when you leave it, period removal matches by date, and the strong-craving banner shows only for today. It also adds the new share card.
- Shipped in 2.0: sponsor mode (sponsees with step, milestones and a check-in log, encrypted and backed up), a spiritual principle each day, Find a meeting (map searches and official directories, with no location access), four milestone card designs in three shapes with message choices, optional reminder notifications through the `newleaf-push` Worker, crawlable guide pages with structured data and a sitemap, and `app.js` split into `js/shell/`.
- 2.0 release checks: deploy `newleaf-push` (see `edge/push/README.md`), then turn on notifications from the Home Screen app on iPhone and from Chrome on Android, send a test, and confirm a scheduled reminder arrives. Submit the sitemap to Google Search Console and Bing Webmaster Tools.
- Consider Spanish, with translated and reviewed content.
- Consider original StepOneArt artwork, audio prayers and accessible transcripts, after checking usage rights.
- Evaluate other recovery traditions and any synchronization separately. Each would need its own scope and privacy design.
- Possible next steps for sponsor mode: a printable sponsee summary, and reminders to call a sponsee who is due for a check-in.
