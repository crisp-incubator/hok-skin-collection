const $ = selector => document.querySelector(selector);
const coverMode = () => $('#cover-mode').checked ? 'portrait' : 'background';
const snapshot = JSON.parse($('#wishlist-data').textContent);
const skins = snapshot.skins;
let statusFilter = 'all';

function element(tag, className = '', content = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== '') node.textContent = String(content);
  return node;
}

function sourceUrl(value) {
  try {
    const url = new URL(value || '');
    return url.protocol === 'https:' ? url.href : '';
  } catch { return ''; }
}

function groupLink(page, name, className, label, subgroup = '') {
  const link = element('a', className, label);
  link.href = `#${page}/${encodeURIComponent(name)}${subgroup ? `/${encodeURIComponent(subgroup)}` : ''}`;
  link.addEventListener('click', () => {
    if (location.hash === link.getAttribute('href')) requestAnimationFrame(() => scrollToGroupTarget(page));
  });
  return link;
}

function renderCard(item) {
  const card = element('article', 'skin-card');
  const url = sourceUrl(item.url);
  if (url) {
    card.classList.add('has-source');
    card.title = '双击打开皮肤官网页面';
    card.addEventListener('dblclick', event => {
      if (!event.target.closest('a, button')) window.open(url, '_blank', 'noopener,noreferrer');
    });
  }
  const cover = element('div', 'skin-cover');
  const artwork = artworkForSkin(item, coverMode());
  if (artwork.portraitStyle) cover.classList.add('portrait-art');
  if (artwork.src) {
    const image = element('img');
    image.src = artwork.src;
    image.alt = `${item.hero} · ${item.skin} 封面`;
    image.loading = 'lazy';
    image.onerror = () => { image.remove(); cover.classList.add('cover-fallback'); };
    cover.append(image);
  } else cover.classList.add('cover-fallback');
  cover.append(element('span', 'cover-monogram', '✦'));
  cover.append(element('span', `tier-tag tier-${item.tier}`, `TIER ${item.tier}`));
  if (item.level) cover.append(element('span', 'level-tag', item.level));

  const body = element('div', 'skin-card-body');
  const eyebrow = element('div', 'card-eyebrow');
  eyebrow.append(groupLink('heroes', item.hero.trim().replace(/\s+/g, ' '), 'hero-tag', item.hero));
  for (const collection of collectionsForSkin(item)) {
    eyebrow.append(groupLink('packages', collection.package, 'package-tag', collection.package));
    if (collection.subgroup) eyebrow.append(groupLink('packages', collection.package, 'subgroup-tag', collection.subgroup, collection.subgroup));
  }
  body.append(eyebrow, element('h3', '', item.skin));
  if (item.notes) body.append(element('p', 'card-notes', item.notes));
  const foot = element('div', 'card-footer');
  foot.append(element('span', item.status === 'owned' ? 'status owned' : 'status', item.status === 'owned' ? '✓ 已拥有' : '♡ 想要'));
  if (url) {
    const actions = element('div', 'card-actions');
    const source = element('a', 'card-action', '官网 ↗');
    source.href = url;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    actions.append(source);
    foot.append(actions);
  }
  body.append(foot);
  card.append(cover, body);
  return card;
}

function renderGroupedSections(groups, container, nested = false) {
  container.replaceChildren(...groups.map((group, index) => {
    const section = element('section', 'package-section');
    section.dataset.groupName = group.name;
    const header = element('div', 'package-section-header');
    const heading = element('div', 'package-heading');
    heading.append(element('span', 'package-index', String(index + 1).padStart(2, '0')), element('h2', '', group.name));
    header.append(heading, element('span', 'package-item-count', `${group.skins.length} 款皮肤`));
    section.append(header);
    if (nested && group.subgroups.length) {
      if (group.ungrouped.length) {
        const grid = element('div', 'skin-grid');
        grid.append(...group.ungrouped.map(renderCard));
        section.append(grid);
      }
      for (const subgroup of group.subgroups) {
        const nestedSection = element('section', 'subgroup-section');
        nestedSection.dataset.groupName = subgroup.name;
        const nestedHeader = element('div', 'subgroup-header');
        nestedHeader.append(element('h3', '', subgroup.name), element('span', '', `${subgroup.skins.length} 款皮肤`));
        const grid = element('div', 'skin-grid');
        grid.append(...subgroup.skins.map(renderCard));
        nestedSection.append(nestedHeader, grid);
        section.append(nestedSection);
      }
    } else {
      const grid = element('div', 'skin-grid');
      grid.append(...group.skins.map(renderCard));
      section.append(grid);
    }
    return section;
  }));
}

function render() {
  const query = $('#search').value.trim().toLocaleLowerCase();
  const level = $('#level-filter').value;
  const tier = $('#tier-filter').value;
  const visible = skins.filter(skin =>
    (statusFilter === 'all' || skin.status === statusFilter) &&
    matchesLevelAndTier(skin, level, tier) &&
    `${skin.hero} ${skin.skin} ${skin.level} ${collectionsForSkin(skin).map(collection => `${collection.package} ${collection.subgroup}`).join(' ')}`.toLocaleLowerCase().includes(query)
  );
  const sort = $('#sort').value;
  visible.sort((a, b) => sort === 'newest' ? b.createdAt - a.createdAt : sort === 'name' ? `${a.hero}${a.skin}`.localeCompare(`${b.hero}${b.skin}`, 'zh-CN') : a.tier - b.tier || b.createdAt - a.createdAt);
  $('#list-count').textContent = String(visible.length).padStart(2, '0');
  $('#list').replaceChildren(...visible.map(renderCard));
  $('#empty-state').hidden = visible.length > 0;
}

function scrollToGroupTarget(page) {
  const prefix = `#${page}/`;
  if (!location.hash.startsWith(prefix)) return;
  let name, subgroup;
  try {
    const parts = location.hash.slice(prefix.length).split('/');
    name = decodeURIComponent(parts[0]);
    subgroup = (page === 'packages' || page === 'lanes') && parts[1] ? decodeURIComponent(parts[1]) : '';
  } catch { return; }
  const container = page === 'packages' ? $('#package-list') : $('#hero-list');
  const sections = [...container.children];
  const section = page === 'heroes' ? sections.find(child => [...child.querySelectorAll('.subgroup-section')].some(hero => hero.dataset.groupName === name)) : sections.find(child => child.dataset.groupName === name);
  const destination = page === 'heroes' ? [...(section?.querySelectorAll('.subgroup-section') || [])].find(hero => hero.dataset.groupName === name) : subgroup && section ? [...section.querySelectorAll('.subgroup-section')].find(child => child.dataset.groupName === subgroup) || section : section;
  destination?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

function showPage() {
  const page = location.hash === '#packages' || location.hash.startsWith('#packages/') ? 'packages' : location.hash === '#heroes' || location.hash.startsWith('#heroes/') || location.hash === '#lanes' || location.hash.startsWith('#lanes/') ? 'heroes' : location.hash === '#statistics' ? 'statistics' : 'wishlist';
  $('#wishlist-view').hidden = page !== 'wishlist';
  $('#packages-view').hidden = page !== 'packages';
  $('#heroes-view').hidden = page !== 'heroes';
  $('#statistics-view').hidden = page !== 'statistics';
  document.querySelectorAll('[data-page]').forEach(link => {
    if (link.dataset.page === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  document.title = `${page === 'packages' ? '按系列浏览' : page === 'heroes' ? '按分路与英雄浏览' : page === 'statistics' ? '心愿单统计' : '我的心愿单'} · 心愿皮肤册（只读）`;
  window.scrollTo(0, 0);
  if (page !== 'wishlist') requestAnimationFrame(() => scrollToGroupTarget(location.hash.startsWith('#lanes/') ? 'lanes' : page));
}

const levelSelect = $('#level-filter');
for (const [value, label] of [['__missing__', '未填写'], ...availableLevels(skins).map(level => [level, level])]) {
  const option = element('option', '', label);
  option.value = value;
  levelSelect.append(option);
}
const packages = groupSkinsByPackage(skins);
const heroes = groupSkinsByHero(skins);
const lanes = groupSkinsByLane(skins);
$('#package-count').textContent = String(packages.filter(group => !group.uncategorized).length).padStart(2, '0');
$('#hero-count').textContent = String(heroes.length).padStart(2, '0');
renderGroupedSections(packages, $('#package-list'), true);
renderGroupedSections(lanes, $('#hero-list'), true);
renderGroupShortcuts($('#package-shortcuts'), packages, 'packages', scrollToGroupTarget, true);
renderGroupShortcuts($('#lane-shortcuts'), lanes, 'lanes', scrollToGroupTarget, false, '按分路跳转');
renderGroupShortcuts($('#hero-shortcuts'), heroes, 'heroes', scrollToGroupTarget, false, '按英雄跳转');
renderStatistics($('#statistics-content'), skins);
$('#search').addEventListener('input', render);
$('#level-filter').addEventListener('change', render);
$('#tier-filter').addEventListener('change', render);
$('#sort').addEventListener('change', render);
$('#cover-mode').addEventListener('change', () => {
  render();
  renderGroupedSections(packages, $('#package-list'), true);
  renderGroupedSections(lanes, $('#hero-list'), true);
});
document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
  statusFilter = button.dataset.filter;
  document.querySelectorAll('[data-filter]').forEach(other => {
    other.classList.toggle('active', other === button);
    other.setAttribute('aria-pressed', String(other === button));
  });
  render();
}));
window.addEventListener('hashchange', showPage);
render();
showPage();
