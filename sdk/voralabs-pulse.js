// VoraLabs Pulse — Ultra-lightweight anonymous real-time telemetry (no PII)
(function (g) {
  if (g.VoraPulse) return;
  const ENDPOINT = 'https://voralabz.xyz/api/t';
  let appId = '', appVer = '1.0', sid = '', did = '', startMs = Date.now(), timer = null, closed = false;

  function uid() {
    return (Date.now().toString(36) + Math.random().toString(36).slice(2, 10)).slice(0, 20);
  }

  function send(ev, extra) {
    if (!appId) return;
    const payload = JSON.stringify(Object.assign({
      sid, did, app: appId, ev, ver: appVer,
      dur: Math.max(1, Math.round((Date.now() - startMs) / 1000))
    }, extra || {}));
    try {
      if (ev === 'close' && navigator.sendBeacon) {
        navigator.sendBeacon(ENDPOINT, new Blob([payload], { type: 'text/plain' }));
        return;
      }
      fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(function () {});
    } catch (_) {}
  }

  function init(id, ver) {
    if (appId) return;
    appId = String(id || '').toLowerCase();
    appVer = String(ver || '1.0');
    startMs = Date.now();
    sid = uid();
    let isNew = false;
    try {
      did = localStorage.getItem('vl_did');
      if (!did) {
        did = uid();
        localStorage.setItem('vl_did', did);
        isNew = true;
      }
    } catch (_) {
      did = sid;
    }
    send('open', isNew ? { new: 1 } : null);
    timer = setInterval(function () {
      if (!document.hidden) send('ping');
    }, 25000);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        send('close');
        closed = true;
      } else if (closed) {
        closed = false;
        send('ping');
      }
    });
    window.addEventListener('pagehide', function () { send('close'); });
  }

  g.VoraPulse = {
    init: init,
    level: function (lvl) { send('level', { lvl: Number(lvl) || 0 }); },
    ad: function (kind) {
      if (kind === 'banner') send('ad_banner');
      else if (kind === 'interstitial') send('ad_interstitial');
      else if (kind === 'rewarded') send('ad_rewarded');
    }
  };
})(window);
