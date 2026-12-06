/* Netly Analytics: documented activation events, stable IDs, bounded retry queue. */
(() => {
  'use strict';
  if (window.netlyAnalytics) return;
  const script = document.currentScript;
  const endpoint = script?.dataset.endpoint || '';
  const privacyDisabled = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1';
  const QUEUE_KEY = 'netly-analytics-pending-v1';
  const MAX_QUEUE = 500;
  const MAX_BATCH = 50;
  let queue = [];
  let dropped = 0;
  let sequence = 0;
  let sessionId = '';
  let timer = null;
  let busy = false;
  let retryMs = 2000;
  let trackingEnabled = false;
  function randomId() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }
  function persist() {
    try {
      sessionStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    } catch (_) { /* Events remain in this document's bounded memory queue. */ }
  }
  function hash(value) {
    // FNV-1a over UTF-8; deterministic identity fallback, not a security primitive.
    let result = 2166136261;
    for (const byte of new TextEncoder().encode(value)) result = Math.imul(result ^ byte, 16777619) >>> 0;
    return result.toString(16).padStart(8, '0');
  }
  function safePath(value) {
    return /^\/[A-Za-z0-9/_.-]{0,239}$/.test(value) && !value.includes('//') && !value.split('/').includes('..');
  }
  function identity(element) {
    const explicit = element.getAttribute('data-analytics-id');
    if (explicit && /^[a-z0-9][a-z0-9._:/-]{0,119}$/.test(explicit)) return explicit;
    if (element.dataset.language && /^(en|np|ne)$/.test(element.dataset.language)) return 'language.' + element.dataset.language;
    if (element.dataset.filter && /^[a-z0-9-]{1,64}$/.test(element.dataset.filter)) return 'filter.' + element.dataset.filter;
    if (element.matches('a[href]')) {
      try {
        const url = new URL(element.getAttribute('href'), location.href);
        const mode = url.origin === location.origin ? 'internal' : 'external';
        // Search parameters can include identifiers or entered data; never use them.
        const destination = (url.protocol === 'mailto:' || url.protocol === 'tel:') ? url.protocol : url.origin + url.pathname;
        return 'link.' + mode + '.' + hash(destination);
      } catch (_) { /* Continue to the structural identity. */ }
    }
    if (element.id && /^[A-Za-z][A-Za-z0-9_.:-]{0,79}$/.test(element.id)) return 'control.' + element.id.toLowerCase();
    const parts = [];
    for (let node = element; node && node !== document.body && parts.length < 10; node = node.parentElement) {
      const siblings = node.parentElement ? [...node.parentElement.children].filter(other => other.tagName === node.tagName) : [node];
      parts.push(node.tagName.toLowerCase() + ':' + siblings.indexOf(node));
    }
    return 'control.button.' + hash(parts.reverse().join('/'));
  }
  const publicApi = {
    schemaVersion: 'netly.analytics.events.v1',
    describeControl: element => ({control_id: identity(element), control_kind: element.matches('a[href]') ? 'link' : 'button'}),
    state: () => ({enabled: trackingEnabled, queued: queue.length, dropped, persistence: 'per-tab queue; document activation IDs; aggregate counts come from the collector'}),
    flush: () => flush(),
  };
  window.netlyAnalytics = publicApi;
  if (privacyDisabled || !endpoint || !safePath(location.pathname)) return;
  try {
    const url = new URL(endpoint);
    const local = hostname => ['127.0.0.1', 'localhost'].includes(hostname);
    const productionPage = location.protocol === 'https:' && ['netly.ai', 'www.netly.ai'].includes(location.hostname);
    const isolatedLocalTest = script?.dataset.allowLocalTests === 'true' && local(location.hostname) && local(url.hostname);
    // Local previews must never send QA activations to the production collector.
    if (!productionPage && !isolatedLocalTest) return;
    if (url.protocol !== 'https:' && !isolatedLocalTest) return;
    const pending = JSON.parse(sessionStorage.getItem(QUEUE_KEY) || '[]');
    if (Array.isArray(pending)) queue = pending.slice(-MAX_QUEUE);
  } catch (_) { /* A new session and an in-memory queue still work. */ }
  // New tabs can inherit sessionStorage from an opener. A fresh document ID
  // prevents two tabs from generating conflicting sequence identities, while
  // pending records retain their own earlier IDs for exact retry deduplication.
  try { sessionId = randomId(); } catch (_) { return; }
  trackingEnabled = true;
  persist();
  function schedule(delay = 750) {
    if (timer !== null) return;
    timer = setTimeout(() => { timer = null; flush(); }, delay);
  }
  async function flush() {
    if (busy || !queue.length || !navigator.onLine) return;
    busy = true;
    const batch = queue.slice(0, MAX_BATCH);
    const ids = new Set(batch.map(event => event.event_id));
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST', credentials: 'omit', mode: 'cors', keepalive: true,
        headers: {'Content-Type': 'text/plain;charset=UTF-8'},
        body: JSON.stringify({schema_version: publicApi.schemaVersion, events: batch}), signal: controller.signal,
      });
      if (!response.ok) throw new Error('Collector unavailable');
      const result = await response.json();
      if (result.schema_version !== publicApi.schemaVersion) throw new Error('Unexpected collector response');
      const acknowledged = [result.accepted, result.duplicates, result.ignored || 0];
      if (acknowledged.some(value => !Number.isInteger(value) || value < 0) || acknowledged.reduce((sum, value) => sum + value, 0) !== batch.length) throw new Error('Incomplete collector acknowledgement');
      queue = queue.filter(event => !ids.has(event.event_id));
      persist();
      retryMs = 2000;
    } catch (_) {
      schedule(retryMs);
      retryMs = Math.min(retryMs * 2, 60000);
    } finally {
      clearTimeout(timeout);
      busy = false;
      if (queue.length && timer === null) schedule();
    }
  }
  function capture(event) {
    if (!event.isTrusted || (event.type === 'auxclick' && event.button !== 1)) return;
    const element = event.target instanceof Element ? event.target.closest('button,a[href],[role="button"],[role="switch"],input[type="button"],input[type="submit"],input[type="reset"],input[type="image"],summary') : null;
    if (!element || element.matches(':disabled,[aria-disabled="true"]') || element.closest('[data-analytics-ignore]')) return;
    if (event.type === 'auxclick' && !element.matches('a[href]')) return;
    const kind = element.matches('a[href]') ? 'link' : 'button';
    const language = document.documentElement.lang.toLowerCase();
    if (sequence >= 2147483647) { sessionId = randomId(); sequence = 0; }
    sequence += 1;
    const record = {
      event_id: sessionId + ':' + sequence, session_id: sessionId, sequence,
      page_path: location.pathname, control_id: identity(element), control_kind: kind,
      language: language.startsWith('ne') || language === 'np' ? 'ne' : language.startsWith('en') ? 'en' : 'und',
      occurred_at: new Date().toISOString(),
    };
    if (queue.length >= MAX_QUEUE) { queue.shift(); dropped += 1; }
    queue.push(record);
    persist();
    schedule();
  }
  document.addEventListener('click', capture, {capture: true, passive: true});
  document.addEventListener('auxclick', capture, {capture: true, passive: true});
  addEventListener('online', () => schedule(0));
  addEventListener('pagehide', () => {
    if (!queue.length || !navigator.sendBeacon) return;
    const batch = queue.slice(0, MAX_BATCH);
    // Leave queued until an acknowledged fetch; event IDs make beacon retries safe.
    navigator.sendBeacon(endpoint, new Blob([JSON.stringify({schema_version: publicApi.schemaVersion, events: batch})], {type: 'text/plain;charset=UTF-8'}));
  });
  if (queue.length) schedule(0);
})();
