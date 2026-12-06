/* Public aggregates only; raw event packages are exported by the collector owner. */
(() => {
  const panel = document.querySelector('[data-analytics-dashboard]');
  if (!panel) return;
  let summary = null;
  let state = 'loading';
  const messages = {
    en: {loading: 'Checking the collector…', ready: 'Live aggregate counts from the collector.', unavailable: 'The collector is not connected yet. Global counts are unavailable; no sample counts are shown.'},
    ne: {loading: 'सङ्कलक जाँच हुँदैछ…', ready: 'सङ्कलकबाट प्राप्त प्रत्यक्ष समग्र गणना।', unavailable: 'सङ्कलकसँग अझै जडान भएको छैन। विश्वव्यापी गणना उपलब्ध छैन; नमुना गणना देखाइएको छैन।'},
  };
  function render() {
    const language = document.documentElement.lang === 'ne' ? 'ne' : 'en';
    const format = new Intl.NumberFormat('en-US');
    const number = {format(value) {
      const text = format.format(value);
      return language === 'ne' ? text.replace(/[0-9]/g, digit => '०१२३४५६७८९'[Number(digit)]) : text;
    }};
    panel.querySelector('[data-analytics-status]').textContent = messages[language][state];
    for (const key of ['activations', 'controls', 'pages']) {
      panel.querySelector(`[data-metric="${key}"]`).textContent = summary ? number.format(summary.totals[key]) : '—';
    }
    const rows = panel.querySelector('tbody');
    rows.replaceChildren();
    for (const control of summary?.controls || []) {
      const row = document.createElement('tr');
      for (const key of ['page_path', 'control_id', 'control_kind', 'activations']) {
        const cell = document.createElement('td');
        cell.textContent = key === 'activations' ? number.format(control[key]) : key === 'control_kind' && language === 'ne'
          ? ({button: 'बटन', link: 'लिङ्क'}[control[key]] || control[key]) : control[key];
        row.append(cell);
      }
      rows.append(row);
    }
    panel.querySelector('[data-analytics-empty]').hidden = !summary || summary.controls.length !== 0;
  }
  async function refresh() {
    state = 'loading'; render();
    const button = panel.querySelector('[data-analytics-refresh]');
    button.disabled = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(panel.dataset.summaryUrl, {mode: 'cors', credentials: 'omit', cache: 'no-store', signal: controller.signal});
      if (!response.ok) throw new Error('Unavailable');
      const result = await response.json();
      if (result.schema_version !== 'netly.analytics.summary.v1' || !Array.isArray(result.controls) || !result.totals ||
          !['activations','controls','pages'].every(key => Number.isSafeInteger(result.totals[key]) && result.totals[key] >= 0)) throw new Error('Invalid contract');
      summary = result; state = 'ready';
    } catch (_) { summary = null; state = 'unavailable'; }
    finally { clearTimeout(timer); button.disabled = false; render(); }
  }
  panel.querySelector('[data-analytics-refresh]').addEventListener('click', refresh);
  addEventListener('netly:language', render);
  render(); refresh();
})();
