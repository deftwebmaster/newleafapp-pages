// The public guide pages (scripts/build-site.mjs) and the app route that shows the same content.
// Inside the app, links to a guide page open the app route instead, so the app never leaves its shell.
const patterns = [
  [/^\/guides\/$/, () => 'toolkit'],
  [/^\/prayers\/([a-z0-9-]+)\/$/, id => `prayers/${id}`],
  [/^\/steps\/(step-(?:[1-9]|1[0-2]))\/$/, id => `toolkit/steps/${id}`],
  [/^\/moments\/([a-z0-9-]+)\/$/, id => `moment/${id}`],
  [/^\/practice\/([a-z0-9-]+)\/$/, id => `practice/${id}`],
  [/^\/principles\/$/, () => 'principles'],
  [/^\/principles\/([a-z0-9-]+)\/$/, id => `principles/${id}`],
  [/^\/new-to-recovery\/$/, () => 'new-to-recovery'],
  [/^\/find-a-meeting\/$/, () => 'meetings/find'],
];

// Returns the app route for a guide page path, or null.
export function appRouteFor(pathname) {
  for (const [pattern, route] of patterns) {
    const match = pattern.exec(pathname);
    if (match) return route(match[1]);
  }
  return null;
}
