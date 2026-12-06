(() => {
  'use strict';
  const payload = JSON.parse(document.getElementById('digest-i18n')?.textContent || '{}');
  const translations = payload.translations || {};
  const originalText = new WeakMap();
  const originalAttributes = new WeakMap();
  const filters = [...document.querySelectorAll('[data-filter]')];
  const images = [...document.querySelectorAll('img[data-ne-src]')].map(image => ({image, original: image.getAttribute('src')}));
  for (const link of document.querySelectorAll('a[href="/digest/feed.xml"]')) {
    link.dataset.neHref = '/digest/feed-ne.xml';
    link.dataset.enHref = '/digest/feed.xml';
  }
  let activeLanguage = 'en';
  let activeFilter = 'all';

  function preference() {
    const explicit = new URLSearchParams(location.search).get('lang');
    if (explicit === 'np' || explicit === 'ne') return 'np';
    if (explicit === 'en') return 'en';
    try {
      const saved = localStorage.getItem('netly-language');
      if (saved === 'np' || saved === 'en') return saved;
    } catch (_) {}
    const locale = (navigator.language || '').toLowerCase();
    let zone = '';
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (_) {}
    return ['Asia/Kathmandu', 'Asia/Katmandu'].includes(zone) || locale === 'ne' || locale.startsWith('ne-') || locale === 'en-np' ? 'np' : 'en';
  }
  const translate = (text) => activeLanguage === 'np' ? (translations[text] || text) : text;
  function updateCount() {
    let count = 0;
    for (const item of document.querySelectorAll('[data-archive-topic]')) {
      item.hidden = activeFilter !== 'all' && item.dataset.archiveTopic !== activeFilter;
      if (!item.hidden) count += 1;
    }
    const result = document.querySelector('[data-result-count]');
    if (result) result.textContent = activeLanguage === 'np'
      ? `${String(count).replace(/[0-9]/g, digit => '०१२३४५६७८९'[Number(digit)])} सारांश`
      : `${count} ${count === 1 ? 'brief' : 'briefs'}`;
  }
  function updateLanguage(language) {
    activeLanguage = language === 'np' || language === 'ne' ? 'np' : 'en';
    document.documentElement.lang = activeLanguage === 'np' ? 'ne' : 'en';
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (!node.textContent.trim() || node.parentElement.closest('script,style,.language-switch,[data-result-count],[data-original-language],[data-i18n-dynamic]')) continue;
      if (!originalText.has(node)) originalText.set(node, node.nodeValue);
      const original = originalText.get(node);
      const trimmed = original.trim();
      node.nodeValue = original.replace(trimmed, translate(trimmed));
    }
    for (const element of document.querySelectorAll('[aria-label],[alt],[title]')) {
      if (element.closest('.language-switch')) continue;
      if (!originalAttributes.has(element)) originalAttributes.set(element, {});
      const attributes = originalAttributes.get(element);
      for (const attribute of ['aria-label', 'alt', 'title']) {
        if (!element.hasAttribute(attribute)) continue;
        if (!(attribute in attributes)) attributes[attribute] = element.getAttribute(attribute);
        element.setAttribute(attribute, translate(attributes[attribute]));
      }
    }
    for (const button of document.querySelectorAll('.language-switch button')) {
      button.setAttribute('aria-pressed', String(button.dataset.language === activeLanguage));
      button.setAttribute('aria-label', button.dataset.language === 'en' ? (activeLanguage === 'np' ? 'अङ्ग्रेजी' : 'English') : 'नेपाली');
    }
    document.querySelector('.language-switch')?.setAttribute('aria-label', activeLanguage === 'np' ? 'भाषा' : 'Language');
    const metadata = payload.metadata?.[activeLanguage];
    if (metadata) {
      document.title = metadata.title;
      document.querySelector('meta[name="description"]').content = metadata.description;
      document.querySelector('meta[property="og:title"]').content = metadata.title;
      document.querySelector('meta[property="og:description"]').content = metadata.description;
    }
    document.querySelector('meta[property="og:locale"]').content = activeLanguage === 'np' ? 'ne_NP' : 'en_US';
    for (const link of document.querySelectorAll('a[href]')) {
      if (link.dataset.neHref) {
        link.setAttribute('href', activeLanguage === 'np' ? link.dataset.neHref : link.dataset.enHref);
        continue;
      }
      const href = link.getAttribute('href');
      if (!href.startsWith('/') || href.startsWith('//')) continue;
      const url = new URL(href, location.origin);
      if (/\.[a-z0-9]+$/i.test(url.pathname) && !url.pathname.endsWith('.html')) continue;
      url.searchParams.set('lang', activeLanguage);
      link.setAttribute('href', url.pathname + url.search + url.hash);
    }
    for (const {image, original} of images) image.setAttribute('src', activeLanguage === 'np' ? image.dataset.neSrc : original);
    const current = new URL(location.href);
    current.searchParams.set('lang', activeLanguage);
    try { history.replaceState(null, '', current.pathname + current.search + current.hash); } catch (_) {}
    const canonical = payload.canonical + (activeLanguage === 'np' ? '?lang=np' : '');
    document.querySelector('link[rel="canonical"]').href = canonical;
    document.querySelector('meta[property="og:url"]').content = canonical;
    try { localStorage.setItem('netly-language', activeLanguage); } catch (_) {}
    updateCount();
    window.dispatchEvent(new CustomEvent('netly:language', {detail: {language: document.documentElement.lang}}));
  }
  for (const button of filters) {
    button.addEventListener('click', () => {
      activeFilter = button.dataset.filter;
      for (const other of filters) other.setAttribute('aria-pressed', String(other === button));
      updateCount();
    });
  }
  for (const button of document.querySelectorAll('.language-switch button')) {
    button.addEventListener('click', () => updateLanguage(button.dataset.language));
  }
  window.netlySetLanguage = updateLanguage;
  updateLanguage(preference());
})();
