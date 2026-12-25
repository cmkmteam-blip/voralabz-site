import { ensureSchema } from './_db.js';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function localDay(ms) {
  // UTC+3 (Turkey / Saudi / Levant local time)
  const d = new Date(ms + 3 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function onRequestPost({ request, env }) {
  try {
    const db = env.VORA_DB;
    if (!db) {
      return new Response(JSON.stringify({ ok: false, err: 'no_db' }), {
        status: 500,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }
    await ensureSchema(db);

    const raw = await request.text();
    const b = JSON.parse(raw || '{}');
    const sid = String(b.sid || '').slice(0, 48);
    const did = String(b.did || sid).slice(0, 48);
    const app = String(b.app || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32);
    const ev = String(b.ev || 'ping').slice(0, 24);
    if (!sid || !app) {
      return new Response(JSON.stringify({ ok: false }), {
        status: 400,
        headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    const now = Date.now();
    const day = localDay(now);
    const country = (request.cf && request.cf.country) ? String(request.cf.country).toUpperCase() : 'XX';
    const city = (request.cf && request.cf.city) ? String(request.cf.city).slice(0, 40) : '';
    const ver = String(b.ver || '').slice(0, 16);
    const dur = Math.max(0, Math.min(86400, Math.round(Number(b.dur) || 0)));
    const lvl = Math.max(0, Math.min(10000, Math.round(Number(b.lvl) || 0)));
    const isNew = ev === 'open' && b.new ? 1 : 0;

    // Ensure session row exists
    await db.prepare(
      `INSERT INTO sessions (sid, did, app, country, city, is_new, started_at, last_seen, closed, duration_sec, app_ver, day)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, 0, ?8, ?9, ?10)
       ON CONFLICT(sid) DO UPDATE SET
         last_seen = ?7,
         closed = CASE WHEN ?11 = 'close' THEN 1 ELSE 0 END,
         duration_sec = MAX(duration_sec, ?8)`
    ).bind(sid, did, app, country, city, isNew, now, dur, ver, day, ev).run();

    if (ev === 'level') {
      await db.prepare(
        `UPDATE sessions SET levels_done = levels_done + 1, max_level = MAX(max_level, ?1), last_seen = ?2 WHERE sid = ?3`
      ).bind(lvl, now, sid).run();
    } else if (ev === 'ad_banner') {
      await db.prepare(`UPDATE sessions SET ad_banner = ad_banner + 1, last_seen = ?1 WHERE sid = ?2`).bind(now, sid).run();
    } else if (ev === 'ad_interstitial') {
      await db.prepare(`UPDATE sessions SET ad_interstitial = ad_interstitial + 1, last_seen = ?1 WHERE sid = ?2`).bind(now, sid).run();
    } else if (ev === 'ad_rewarded') {
      await db.prepare(`UPDATE sessions SET ad_rewarded = ad_rewarded + 1, last_seen = ?1 WHERE sid = ?2`).bind(now, sid).run();
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, err: String(e) }), {
      status: 200,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }
}
