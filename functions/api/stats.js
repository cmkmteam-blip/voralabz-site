import { ensureSchema } from './_db.js';
const APPS = [
  { id: 'goat-dash', name: 'Goat Dash - Sheep Out', icon: '🐐', pkg: 'com.goatdash.farm.escape.puzzle', track: 'Production' },
  { id: 'egg-dash', name: 'Egg Dash', icon: '🥚', pkg: 'com.catchthecheese.game', track: 'Production' },
  { id: 'wipe-out', name: 'Wipe Out', icon: '🧊', pkg: 'com.icebump.pushparty', track: 'Production' },
  { id: 'ai-hifz', name: 'AI Hifz & Tasmeea', icon: '📖', pkg: 'org.hifztasmeea.app', track: 'Production' },
  { id: 'walk-fit', name: 'Walk Fit: Steps & Diet Plan', icon: '🏃', pkg: 'com.voralabs.walkfit.steps.diet', track: 'Closed testing' },
  { id: 'lamb-jam', name: 'Lamb Jam - Farm Puzzle', icon: '🐑', pkg: 'com.steptrap.puzzle', track: 'Applied Prod' },
  { id: 'rush-girl', name: 'Rush Girl: 3D Runner', icon: '⚡', pkg: 'studio.viora.rush', track: 'Closed testing' },
  { id: 'raptor-drone', name: 'Raptor Drone 3D', icon: '🚁', pkg: 'com.raptordrone3d.game', track: 'Applied Prod' },
  { id: 'tiny-moto', name: 'Tiny Moto: World Tour', icon: '🏍️', pkg: 'com.tinymoto.worldtour', track: 'Closed testing' },
];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Vora-Key',
};

function localDay(ms) {
  return new Date(ms + 3 * 3600 * 1000).toISOString().slice(0, 10);
}

function daysRange(range, now) {
  const today = localDay(now);
  if (range === 'yesterday') {
    const y = localDay(now - 86400000);
    return [y, y];
  }
  if (range === '7d') return [localDay(now - 6 * 86400000), today];
  if (range === '30d') return [localDay(now - 29 * 86400000), today];
  return [today, today];
}

function bestAd(banner, inter, reward, revBanner = 0, revInter = 0, revReward = 0) {
  if (revBanner + revInter + revReward > 0) {
    const arr = [
      { k: 'rewarded', label: 'Rewarded', val: revReward },
      { k: 'interstitial', label: 'Interstitial', val: revInter },
      { k: 'banner', label: 'Banner', val: revBanner },
    ].sort((a, b) => b.val - a.val);
    return arr[0].val > 0 ? arr[0].label : '—';
  }
  // Weighted value score when only impressions are present (Rewarded ~10x Banner, Interstitial ~5x Banner)
  const arr = [
    { k: 'rewarded', label: 'Rewarded', val: reward * 10 },
    { k: 'interstitial', label: 'Interstitial', val: inter * 5 },
    { k: 'banner', label: 'Banner', val: banner },
  ].sort((a, b) => b.val - a.val);
  return arr[0].val > 0 ? arr[0].label : '—';
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function onRequestGet({ request, env }) {
  const expected = env.DASH_KEY || 'Vora2026';
  const provided = request.headers.get('X-Vora-Key') || new URL(request.url).searchParams.get('key') || '';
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

  const url = new URL(request.url);
  const range = url.searchParams.get('range') || 'today';
  const appFilter = url.searchParams.get('app') || 'all';
  const now = Date.now();
  const onlineCutoff = now - 45000;
  const [fromDay, toDay] = daysRange(range, now);

  // Per-app aggregates
  const appRows = (await db.prepare(
    `SELECT
       app,
       COUNT(*) AS opens,
       COUNT(DISTINCT did) AS unique_users,
       SUM(is_new) AS real_installs,
       SUM(CASE WHEN closed = 0 AND last_seen >= ?3 THEN 1 ELSE 0 END) AS online_now,
       SUM(CASE WHEN (closed = 1 OR last_seen < ?3) AND duration_sec < 15 THEN 1 ELSE 0 END) AS quick_exit,
       AVG(CASE WHEN duration_sec > 0 THEN duration_sec ELSE NULL END) AS avg_dur,
       SUM(levels_done) AS levels_done,
       MAX(max_level) AS max_level,
       SUM(ad_banner) AS ad_banner,
       SUM(ad_interstitial) AS ad_interstitial,
       SUM(ad_rewarded) AS ad_rewarded
     FROM sessions
     WHERE day >= ?1 AND day <= ?2
     GROUP BY app`
  ).bind(fromDay, toDay, onlineCutoff).all()).results || [];

  const finRows = (await db.prepare(
    `SELECT
       app,
       SUM(admob_rev) AS admob_rev,
       SUM(admob_banner) AS admob_banner,
       SUM(admob_inter) AS admob_inter,
       SUM(admob_reward) AS admob_reward,
       SUM(ads_spend) AS ads_spend,
       SUM(ads_clicks) AS ads_clicks,
       MAX(currency) AS currency
     FROM daily_finance
     WHERE day >= ?1 AND day <= ?2
     GROUP BY app`
  ).bind(fromDay, toDay).all()).results || [];

  const countryByAppRows = (await db.prepare(
    `SELECT app, country, COUNT(*) AS cnt
     FROM sessions
     WHERE day >= ?1 AND day <= ?2
     GROUP BY app, country
     ORDER BY cnt DESC`
  ).bind(fromDay, toDay).all()).results || [];

  const byApp = Object.fromEntries(appRows.map(r => [r.app, r]));
  const finByApp = Object.fromEntries(finRows.map(r => [r.app, r]));
  const countriesByApp = {};
  for (const r of countryByAppRows) {
    (countriesByApp[r.app] ||= []).push({ country: r.country, count: r.cnt });
  }

  const apps = APPS.map(meta => {
    const r = byApp[meta.id] || {};
    const f = finByApp[meta.id] || {};
    const opens = r.opens || 0;
    const realInstalls = r.real_installs || 0;
    const adBanner = r.ad_banner || 0;
    const adInter = r.ad_interstitial || 0;
    const adReward = r.ad_rewarded || 0;
    const admobRev = Number(f.admob_rev || 0);
    const adsSpend = Number(f.ads_spend || 0);
    return {
      ...meta,
      opens,
      uniqueUsers: r.unique_users || 0,
      realInstalls,
      onlineNow: r.online_now || 0,
      quickExit: r.quick_exit || 0,
      avgDurSec: Math.round(r.avg_dur || 0),
      levelsDone: r.levels_done || 0,
      maxLevel: r.max_level || 0,
      adBanner,
      adInter,
      adReward,
      totalAds: adBanner + adInter + adReward,
      bestAd: bestAd(adBanner, adInter, adReward, f.admob_banner || 0, f.admob_inter || 0, f.admob_reward || 0),
      admobRev: Math.round(admobRev * 100) / 100,
      admobBanner: Math.round(Number(f.admob_banner || 0) * 100) / 100,
      admobInter: Math.round(Number(f.admob_inter || 0) * 100) / 100,
      admobReward: Math.round(Number(f.admob_reward || 0) * 100) / 100,
      adsSpend: Math.round(adsSpend * 100) / 100,
      adsClicks: f.ads_clicks || 0,
      currency: f.currency || 'TRY',
      cpi: realInstalls > 0 && adsSpend > 0 ? Math.round((adsSpend / realInstalls) * 100) / 100 : 0,
      profit: Math.round((admobRev - adsSpend) * 100) / 100,
      topCountries: (countriesByApp[meta.id] || []).slice(0, 4),
    };
  });

  // Compute totals for selected filter
  const targetApps = appFilter === 'all' ? apps : apps.filter(a => a.id === appFilter);
  const totals = targetApps.reduce((acc, a) => {
    acc.opens += a.opens;
    acc.uniqueUsers += a.uniqueUsers;
    acc.realInstalls += a.realInstalls;
    acc.onlineNow += a.onlineNow;
    acc.quickExit += a.quickExit;
    acc.levelsDone += a.levelsDone;
    acc.adBanner += a.adBanner;
    acc.adInter += a.adInter;
    acc.adReward += a.adReward;
    acc.totalAds += a.totalAds;
    acc.admobRev += a.admobRev;
    acc.admobBanner += a.admobBanner;
    acc.admobInter += a.admobInter;
    acc.admobReward += a.admobReward;
    acc.adsSpend += a.adsSpend;
    acc.durWeighted += a.avgDurSec * a.opens;
    return acc;
  }, {
    opens: 0, uniqueUsers: 0, realInstalls: 0, onlineNow: 0, quickExit: 0,
    levelsDone: 0, adBanner: 0, adInter: 0, adReward: 0, totalAds: 0,
    admobRev: 0, admobBanner: 0, admobInter: 0, admobReward: 0, adsSpend: 0, durWeighted: 0,
  });
  totals.avgDurSec = totals.opens > 0 ? Math.round(totals.durWeighted / totals.opens) : 0;
  totals.bestAd = bestAd(totals.adBanner, totals.adInter, totals.adReward, totals.admobBanner, totals.admobInter, totals.admobReward);
  totals.admobRev = Math.round(totals.admobRev * 100) / 100;
  totals.adsSpend = Math.round(totals.adsSpend * 100) / 100;
  totals.profit = Math.round((totals.admobRev - totals.adsSpend) * 100) / 100;
  totals.cpi = totals.realInstalls > 0 && totals.adsSpend > 0 ? Math.round((totals.adsSpend / totals.realInstalls) * 100) / 100 : 0;

  // Countries aggregate for selected filter
  const cMap = {};
  for (const r of countryByAppRows) {
    if (appFilter !== 'all' && r.app !== appFilter) continue;
    cMap[r.country] = (cMap[r.country] || 0) + r.cnt;
  }
  const countries = Object.entries(cMap)
    .map(([country, count]) => ({ country, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  // Live sessions feed (latest 40)
  const feedSql = appFilter === 'all'
    ? `SELECT * FROM sessions WHERE day >= ?1 AND day <= ?2 ORDER BY last_seen DESC LIMIT 40`
    : `SELECT * FROM sessions WHERE day >= ?1 AND day <= ?2 AND app = ?3 ORDER BY last_seen DESC LIMIT 40`;
  const feedStmt = appFilter === 'all'
    ? db.prepare(feedSql).bind(fromDay, toDay)
    : db.prepare(feedSql).bind(fromDay, toDay, appFilter);
  const feedRows = (await feedStmt.all()).results || [];

  const liveSessions = feedRows.map(s => {
    const isOnline = s.closed === 0 && s.last_seen >= onlineCutoff;
    const isQuick = !isOnline && s.duration_sec < 15;
    return {
      app: s.app,
      country: s.country,
      city: s.city,
      isNew: !!s.is_new,
      status: isOnline ? 'online' : isQuick ? 'quick' : 'closed',
      durationSec: s.duration_sec,
      levelsDone: s.levels_done,
      maxLevel: s.max_level,
      adBanner: s.ad_banner,
      adInter: s.ad_interstitial,
      adReward: s.ad_rewarded,
      startedAt: s.started_at,
      lastSeen: s.last_seen,
      ver: s.app_ver,
    };
  });

  return new Response(JSON.stringify({
    ok: true,
    serverTime: now,
    fromDay,
    toDay,
    range,
    appFilter,
    totals,
    apps,
    countries,
    liveSessions,
  }), {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
