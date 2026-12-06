const filters = document.querySelectorAll('[data-filter]');
for (const button of filters) {
  button.addEventListener('click', () => {
    const topic = button.dataset.filter;
    for (const other of filters) other.setAttribute('aria-pressed', String(other === button));
    let count = 0;
    for (const item of document.querySelectorAll('[data-archive-topic]')) {
      item.hidden = topic !== 'all' && item.dataset.archiveTopic !== topic;
      if (!item.hidden) count += 1;
    }
    document.querySelector('[data-result-count]').textContent = `${count} ${count === 1 ? 'brief' : 'briefs'}`;
  });
}
