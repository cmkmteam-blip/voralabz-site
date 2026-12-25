let ready = false;
export async function ensureSchema(db) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS sessions (
      sid TEXT PRIMARY KEY,
      did TEXT NOT NULL,
      app TEXT NOT NULL,
      country TEXT DEFAULT 'XX',
      city TEXT DEFAULT '',
      is_new INTEGER DEFAULT 0,
      started_at INTEGER NOT NULL,
      last_seen INTEGER NOT NULL,
      closed INTEGER DEFAULT 0,
      duration_sec INTEGER DEFAULT 0,
      levels_done INTEGER DEFAULT 0,
      max_level INTEGER DEFAULT 0,
      ad_banner INTEGER DEFAULT 0,
      ad_interstitial INTEGER DEFAULT 0,
      ad_rewarded INTEGER DEFAULT 0,
      app_ver TEXT DEFAULT '',
      day TEXT NOT NULL
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_sessions_day_app ON sessions(day, app)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_sessions_last_seen ON sessions(last_seen)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS daily_finance (
      day TEXT NOT NULL,
      app TEXT NOT NULL,
      admob_rev REAL DEFAULT 0,
      admob_banner REAL DEFAULT 0,
      admob_inter REAL DEFAULT 0,
      admob_reward REAL DEFAULT 0,
      ads_spend REAL DEFAULT 0,
      ads_clicks INTEGER DEFAULT 0,
      currency TEXT DEFAULT 'TRY',
      notes TEXT DEFAULT '',
      updated_at INTEGER DEFAULT 0,
      PRIMARY KEY (day, app)
    )`),
  ]);
  ready = true;
}
