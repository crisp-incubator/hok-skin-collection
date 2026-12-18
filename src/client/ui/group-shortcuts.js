export function renderGroupShortcuts(container, groups, page, onJump, includeSubgroups = false, titleText = '快速跳转') {
  const previousSearch = container.querySelector('input')?.value || '';
  const entries = [];
  for (const group of groups) {
    entries.push({ name: group.name, label: group.name, parts: [group.name], count: group.skins.length });
    if (includeSubgroups) {
      for (const subgroup of group.subgroups || []) {
        entries.push({ name: `${group.name} ${subgroup.name}`, label: `${group.name} · ${subgroup.name}`,
          parts: [group.name, subgroup.name], count: subgroup.skins.length, nested: true });
      }
    }
  }
  container.hidden = entries.length === 0;
  if (!entries.length) { container.replaceChildren(); return; }

  const nav = document.createElement('nav');
  nav.className = 'group-shortcuts';
  nav.setAttribute('aria-label', `快速跳转${page === 'packages' ? '系列' : page === 'heroes' ? '英雄' : '分路'}`);
  const heading = document.createElement('div');
  heading.className = 'shortcut-heading';
  const title = document.createElement('strong');
  title.textContent = titleText;
  const count = document.createElement('span');
  count.textContent = `${entries.length} 项`;
  heading.append(title, count);
  nav.append(heading);

  const list = document.createElement('div');
  list.className = 'shortcut-links';
  const links = entries.map(entry => {
    const link = document.createElement('a');
    link.className = entry.nested ? 'shortcut-link shortcut-subgroup' : 'shortcut-link';
    link.href = `#${page}/${entry.parts.map(encodeURIComponent).join('/')}`;
    link.textContent = entry.label;
    link.title = `${entry.count} 款皮肤`;
    link.dataset.search = entry.name.toLocaleLowerCase();
    link.addEventListener('click', () => {
      if (location.hash === link.getAttribute('href')) requestAnimationFrame(() => onJump(page));
    });
    return link;
  });
  list.append(...links);
  if (entries.length > 12) {
    const search = document.createElement('input');
    search.className = 'shortcut-search';
    search.type = 'search';
    search.placeholder = `查找${page === 'packages' ? '系列' : page === 'lanes' ? '分路或英雄' : '英雄'}…`;
    search.setAttribute('aria-label', search.placeholder);
    search.value = previousSearch;
    search.addEventListener('input', () => {
      const query = search.value.trim().toLocaleLowerCase();
      links.forEach(link => { link.hidden = !link.dataset.search.includes(query); });
    });
    heading.append(search);
    if (previousSearch) search.dispatchEvent(new Event('input'));
  }
  nav.append(list);
  container.replaceChildren(nav);
}
