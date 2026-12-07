/* Session-gated internal analytics; all private requests require server authentication. */
(() => {
  const app = document.querySelector('[data-analytics-auth]');
  if (!app) return;
  const base = app.dataset.authBase;
  const gate = app.querySelector('[data-account-gate]');
  const panel = app.querySelector('[data-private-analytics]');
  const status = app.querySelector('[data-auth-status]');
  let account = null;
  let csrf = '';
  let summary = null;
  let message = 'checking';
  const copy = {
    en: {checking:'Checking your session…', signin:'Sign in to open the internal workspace.', ready:'Signed in.', offline:'The account service is not available yet. Contact your Netly administrator.', invalid:'Sign-in failed. Check your email and password.', invitation:'Account creation failed. Check your invitation and use a password with at least 14 characters.', counts:'Counts are currently unavailable.', signedout:'Signed out.'},
    ne: {checking:'तपाईंको सेसन जाँच हुँदैछ…', signin:'आन्तरिक कार्यस्थल खोल्न साइन इन गर्नुहोस्।', ready:'साइन इन भएको छ।', offline:'खाता सेवा अझै उपलब्ध छैन। नेट्ली प्रशासकलाई सम्पर्क गर्नुहोस्।', invalid:'साइन इन हुन सकेन। इमेल र पासवर्ड जाँच्नुहोस्।', invitation:'खाता बनाउन सकिएन। निमन्त्रणा जाँच्नुहोस् र कम्तीमा १४ अक्षरको पासवर्ड राख्नुहोस्।', counts:'गणना हाल उपलब्ध छैन।', signedout:'साइन आउट भएको छ।'},
  };
  function render() {
    const ne = document.documentElement.lang === 'ne';
    status.textContent = copy[ne ? 'ne' : 'en'][message];
    gate.hidden = !!account;
    panel.hidden = !account;
    app.querySelector('[data-account-identity]').textContent = account ? account.email : '';
    for (const key of ['activations','controls','pages']) {
      const value = summary ? new Intl.NumberFormat('en-US').format(summary.totals[key]) : '—';
      app.querySelector(`[data-private-metric="${key}"]`).textContent = ne ? value.replace(/[0-9]/g, d => '०१२३४५६७८९'[Number(d)]) : value;
    }
    const rows = app.querySelector('[data-private-rows]'); rows.replaceChildren();
    for (const item of summary?.controls || []) {
      const row = document.createElement('tr');
      for (const key of ['page_path','control_id','control_kind','activations']) {
        const cell = document.createElement('td'); const value=String(item[key]);
        cell.textContent = ne && key === 'control_kind' ? ({button:'बटन',link:'लिङ्क'}[value] || value) : ne && key === 'activations' ? value.replace(/[0-9]/g,d=>'०१२३४५६७८९'[Number(d)]) : value; row.append(cell);
      }
      rows.append(row);
    }
  }
  async function request(path, data, {csrfProtected=false}={}) {
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const headers = {};
      if (data !== undefined) headers['Content-Type'] = 'application/json';
      if (csrfProtected) headers['X-CSRF-Token'] = csrf;
      const response = await fetch(base + path, {method:data === undefined ? 'GET' : 'POST', credentials:'include', mode:'cors', cache:'no-store',
        headers, body:data === undefined ? undefined : JSON.stringify(data), signal:controller.signal});
      const payload = await response.json();
      return {ok:response.ok, status:response.status, payload};
    } finally { clearTimeout(timer); }
  }
  function signedOut(state='signin') { account=null; csrf=''; summary=null; message=state; render(); }
  async function refresh() {
    if (!account) return;
    try {
      const result = await request('/v1/summary');
      if (result.status === 401) return signedOut();
      if (!result.ok || result.payload.schema_version !== 'netly.analytics.summary.v1') throw new Error('Unavailable');
      summary=result.payload; message='ready'; render();
    } catch (_) { summary=null; message='counts'; render(); }
  }
  function authenticated(payload) {
    if (payload.authenticated !== true || !payload.user || !payload.csrf_token) throw new Error('Invalid session response');
    account=payload.user; csrf=payload.csrf_token; message='ready'; render(); refresh();
  }
  for (const tab of app.querySelectorAll('[data-auth-tab]')) tab.addEventListener('click', () => {
    for (const other of app.querySelectorAll('[data-auth-tab]')) other.setAttribute('aria-pressed', String(other === tab));
    for (const form of app.querySelectorAll('[data-auth-form]')) form.hidden = form.dataset.authForm !== tab.dataset.authTab;
  });
  for (const form of app.querySelectorAll('[data-auth-form]')) form.addEventListener('submit', async event => {
    event.preventDefault();
    const action = form.dataset.authForm; const button = form.querySelector('button[type=submit]'); button.disabled=true;
    const data=Object.fromEntries(new FormData(form));
    try {
      const result=await request('/v1/auth/' + action, data);
      if (!result.ok) { message=action === 'signup' ? 'invitation' : 'invalid'; render(); }
      else { form.reset(); authenticated(result.payload); }
    } catch (_) { message='offline'; render(); }
    finally { button.disabled=false; form.querySelector('input[name=password]').value=''; }
  });
  app.querySelector('[data-auth-logout]').addEventListener('click', async () => {
    try { const result=await request('/v1/auth/logout', {}, {csrfProtected:true}); if (!result.ok) throw new Error('Logout failed'); signedOut('signedout'); }
    catch (_) { message='offline'; render(); }
  });
  app.querySelector('[data-private-refresh]').addEventListener('click', refresh);
  app.querySelector('[data-private-schema]').addEventListener('click', async () => {
    try {
      const result=await request('/v1/schema'); if (result.status === 401) return signedOut();
      if (!result.ok) throw new Error('Unavailable');
      const url=URL.createObjectURL(new Blob([JSON.stringify(result.payload,null,2)],{type:'application/json'}));
      const a=document.createElement('a'); a.href=url; a.download='netly-analytics-schema.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (_) { message='offline'; render(); }
  });
  addEventListener('netly:language', render);
  render();
  const fragment = new URLSearchParams(location.hash.slice(1));
  const invite = fragment.get('invite');
  if (invite) {
    const form=app.querySelector('[data-auth-form="signup"]');
    form.elements.invite_token.value=invite;
    app.querySelector('[data-auth-tab="signup"]').click();
    history.replaceState(null,'',location.pathname+location.search);
  }
  request('/v1/auth/me').then(result => result.ok ? authenticated(result.payload) : signedOut()).catch(() => signedOut('offline'));
})();
