-- The tables of the phone app's server part (worker/index.ts), in Cloudflare D1.
-- Set up with: npx wrangler d1 execute neotes --remote --file worker/schema.sql
CREATE TABLE IF NOT EXISTS subscriptions (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS subscriptions_user ON subscriptions (user_id);
CREATE TABLE IF NOT EXISTS alerts (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  at INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, key)
);
CREATE INDEX IF NOT EXISTS alerts_due ON alerts (sent, at);
-- Fix grammar and Tidy up: how many times each person used AI on each day (UTC).
CREATE TABLE IF NOT EXISTS ai_uses (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
