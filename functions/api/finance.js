import { ensureSchema } from './_db.js';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Vora-Key',
};

function localDay(ms) {
  return new Date(ms + 3 * 3600 * 1000).toISOString().slice(0, 10);
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function onRequestPost({ request, env }) {
  const expected = env.DASH_KEY || 'Vora2026';
  const provided = request.headers.get('X-Vora-Key') || '';
  if (provided !== expected) {
    return new Response(JSON.stringify({ ok: false, error: 'unauthorized' }), {
      status: 401,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }
  const db = env.VORA_DB;
  if (!db) {
    return new Response(JSON.stringify({ ok: false, error: 'db_not_bound' }), {
      status: 500,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }
  await ensureSchema(db);

  const b = await request.json();
  const app = String(b.app || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!app) {
    return new Response(JSON.stringify({ ok: false, error: 'missing_app' }), {
      status: 400,
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }
  const day = /^\d{4}-\d{2}-\d{2}$/.test(b.day || '') ? b.day : localDay(Date.now());
  const admobBanner = Math.max(0, Number(b.admobBanner) || 0);
  const admobInter = Math.max(0, Number(b.admobInter) || 0);
  const admobReward = Math.max(0, Number(b.admobReward) || 0);
  const admobRev = Number(b.admobRev) > 0 ? Number(b.admobRev) : (admobBanner + admobInter + admobReward);
  const adsSpend = Math.max(0, Number(b.adsSpend) || 0);
  const adsClicks = Math.max(0, Math.round(Number(b.adsClicks) || 0));
  const currency = String(b.currency || 'TRY').slice(0, 6).toUpperCase();
  const notes = String(b.notes || '').slice(0, 160);

  await db.prepare(
    `INSERT INTO daily_finance (day, app, admob_rev, admob_banner, admob_inter, admob_reward, ads_spend, ads_clicks, currency, notes, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
     ON CONFLICT(day, app) DO UPDATE SET
       admob_rev = ?3, admob_banner = ?4, admob_inter = ?5, admob_reward = ?6,
       ads_spend = ?7, ads_clicks = ?8, currency = ?9, notes = ?10, updated_at = ?11`
  ).bind(day, app, admobRev, admobBanner, admobInter, admobReward, adsSpend, adsClicks, currency, notes, Date.now()).run();

  return new Response(JSON.stringify({ ok: true, day, app }), {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}
