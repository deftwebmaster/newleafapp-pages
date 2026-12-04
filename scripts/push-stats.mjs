// Counts how many browsers use reminder notifications, and which reminders they chose.
//   npm run stats:push
// Reads counts only from the newleaf-push D1 database. Needs `npx wrangler login`.
import { execFileSync } from 'node:child_process';

const sql = `SELECT 'browsers' AS item, COUNT(*) AS count FROM subscriptions
UNION ALL SELECT 'active in the last 30 days', COUNT(*) FROM subscriptions WHERE updated > (strftime('%s', 'now') - 30 * 86400) * 1000
UNION ALL SELECT 'reminder: ' || kind, COUNT(*) FROM reminders GROUP BY kind`;
const output = execFileSync('npx', ['--no-install', 'wrangler', 'd1', 'execute', 'newleaf-push', '--remote', '--json',
  '--config', 'edge/push/wrangler.toml', '--command', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const rows = JSON.parse(output)[0]?.results ?? [];
for (const { item, count } of rows) console.log(`${String(count).padStart(6)}  ${item}`);
