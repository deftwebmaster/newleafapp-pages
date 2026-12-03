-- D1 schema for newleaf-push. Apply with:
--   npx wrangler d1 execute newleaf-push --remote --file=edge/push/schema.sql
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,          -- SHA-256 of the endpoint
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reminders (
  subscription_id TEXT NOT NULL,
  kind TEXT NOT NULL,           -- morning, evening, checkin or principle
  time TEXT NOT NULL,           -- local HH:MM
  next_at INTEGER NOT NULL,     -- next send time, Unix milliseconds
  PRIMARY KEY (subscription_id, kind)
);
CREATE INDEX IF NOT EXISTS reminders_due ON reminders (next_at);
