import { importSkins, normalizeSkin, draftKey, readSortMode, writeSortMode, readCoverMode, writeCoverMode } from './storage.js';
import { ComputerStore } from './computer-store.js';
import { collectionsForSkin, groupSkinsByPackage, groupSkinsByHero, groupSkinsByLane, normalizeLanes } from './grouping.js';
import { levelCandidates, availableLevels, matchesLevelAndTier } from './levels.js';
import { artworkForSkin } from './cover-art.js';
import { renderGroupShortcuts } from './group-shortcuts.js';
import { renderStatistics } from './statistics.js';
import { createWishlistImage, selectImageCandidates, selectedImageCandidates } from './image-export.js';
import { getFilterValues, setFilterOptions, setupMultiFilter } from './multi-filter.js';

const $ = (selector) => document.querySelector(selector);
const coverMode = () => $('#cover-mode').checked ? 'portrait' : 'background';
const computerStore = new ComputerStore();
let skins = [];
let ready = false;
let filter = 'all';
let editingId = null;
let fetchedCover = '';
let fetchedCoverPortrait = '';
let fetchedCoverBackground = '';
let initialForm = null;
let dialogVersion = 0;
let draftTimer;
let toastTimer;
let groupedSkinsRendered = null;
let visibleSkins = [];
let imageExportScopes = new Map();
const selectedSkinIds = new Set();

const dialog = $('#skin-dialog');
const form = $('#skin-form');
$('#sort').value = readSortMode();
$('#cover-mode').checked = readCoverMode() === 'portrait';
const tierOptions = $('#tier-options');
for (let tier = 0; tier <= 5; tier++) {
  const label = document.createElement('label');
  const radio = document.createElement('input');
  radio.type = 'radio'; radio.name = 'tier'; radio.value = String(tier); radio.required = true;
  if (tier === 0) radio.checked = true;
  const span = document.createElement('span'); span.textContent = `T${tier}`;
  label.append(radio, span); tierOptions.append(label);
}

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('visible'), 3000);
}

async function persist() {
  computerStore.state.skins = skins;
  try { await computerStore.commit(); render(); return true; }
  catch (reason) { toast(`保存失败：${reason.message}`); return false; }
}

function captureForm() {
  return {
    url: $('#skin-url').value, hero: $('#hero-name').value, skin: $('#skin-name').value,
    level: $('#skin-level').value, collections: captureCollections(), notes: $('#skin-notes').value,
    lanes: [...document.querySelectorAll('#lane-options input:checked')].map(input => input.value),
    tier: form.elements.tier.value, status: form.elements.status.value, cover: fetchedCover,
    coverPortrait: fetchedCoverPortrait, coverBackground: fetchedCoverBackground
  };
}

function captureCollections() {
  return [...document.querySelectorAll('.collection-entry')].map(entry => ({
    package: entry.querySelector('.collection-name').value,
    subgroup: entry.querySelector('.collection-subgroup').value
  }));
}

function renderCollectionInputs(collections = []) {
  const container = $('#collection-fields');
  container.replaceChildren();
  for (const collection of collections.length ? collections : [{ package: '', subgroup: '' }]) {
    const row = element('div', 'collection-entry');
    const nameLabel = element('label', 'field');
    nameLabel.append(element('span', '', '系列名称'));
    const name = element('input', 'collection-name');
    name.maxLength = 60; name.placeholder = '例如：周年限定'; name.autocomplete = 'off'; name.value = collection.package || '';
    nameLabel.append(name);
    const subgroupLabel = element('label', 'field');
    subgroupLabel.append(element('span', '', '子分组（可选）'));
    const subgroup = element('input', 'collection-subgroup');
    subgroup.maxLength = 40; subgroup.placeholder = '例如：十周年限定、S43'; subgroup.autocomplete = 'off'; subgroup.value = collection.subgroup || '';
    subgroupLabel.append(subgroup);
    const remove = element('button', 'collection-remove', '×');
    remove.type = 'button'; remove.setAttribute('aria-label', '移除这个系列');
    remove.addEventListener('click', () => {
      row.remove();
      if (!container.children.length) renderCollectionInputs();
      saveDraft();
    });
    row.append(nameLabel, subgroupLabel, remove);
    container.append(row);
  }
}

function applyForm(values) {
  $('#skin-url').value = values.url || '';
  $('#hero-name').value = values.hero || '';
  $('#skin-name').value = values.skin || '';
  const lanes = normalizeLanes(values.lanes);
  document.querySelectorAll('#lane-options input').forEach(input => { input.checked = lanes.includes(input.value); });
  $('#skin-level').value = values.level || '';
  renderLevelCandidates();
  renderCollectionInputs(Array.isArray(values.collections) && values.collections.length ? values.collections : collectionsForSkin(values));
  $('#skin-notes').value = values.notes || '';
  form.elements.tier.value = String(values.tier ?? 0);
  form.elements.status.value = values.status === 'owned' ? 'owned' : 'wishlist';
  fetchedCover = values.cover || '';
  fetchedCoverPortrait = values.coverPortrait || '';
  fetchedCoverBackground = values.coverBackground || '';
  updatePreview();
}

function renderLevelCandidates() {
  const empty = !$('#skin-level').value.trim();
  $('#level-candidates').hidden = !empty;
  if (!empty) return;
  const buttons = levelCandidates(skins).map(level => {
    const button = element('button', 'level-choice', level);
    button.type = 'button';
    button.addEventListener('click', () => {
      $('#skin-level').value = level;
      $('#skin-level').dispatchEvent(new Event('input', { bubbles: true }));
    });
    return button;
  });
  $('#level-choice-list').replaceChildren(...buttons);
}

function isDirty() {
  return initialForm && JSON.stringify(captureForm()) !== JSON.stringify(initialForm);
}

function saveDraft() {
  const dirty = isDirty();
  $('#discard-draft').hidden = !dirty;
  $('#draft-note').textContent = dirty ? '草稿正在自动保存到本机文件。' : '未提交的内容会自动保存在本机文件中。';
  const key = draftKey(editingId);
  const previous = JSON.stringify(computerStore.state.drafts[key] ?? null);
  if (dirty) computerStore.state.drafts[key] = captureForm();
  else delete computerStore.state.drafts[key];
  if (previous === JSON.stringify(computerStore.state.drafts[key] ?? null)) return;
  clearTimeout(draftTimer);
  draftTimer = setTimeout(flushDraft, 180);
}

async function flushDraft() {
  clearTimeout(draftTimer);
  draftTimer = null;
  try {
    await computerStore.commit();
    if (dialog.open) $('#draft-note').textContent = isDirty() ? '草稿已保存在本机文件中。' : '未提交的内容会自动保存在本机文件中。';
    return true;
  } catch (reason) {
    if (dialog.open) $('#draft-note').textContent = `草稿保存失败：${reason.message}`;
    toast(`草稿保存失败：${reason.message}`);
    return false;
  }
}

async function requestClose() {
  if (isDirty() && !confirm('未提交的内容会保存在本机文件中。确定关闭表单吗？')) return;
  if ((isDirty() || draftTimer) && !(await flushDraft())) return;
  dialog.close();
}

function openDialog(skin = null) {
  if (!ready) { toast('正在读取本机文件，请稍候'); return; }
  dialogVersion++;
  form.reset();
  editingId = skin?.id || null;
  $('#form-error').hidden = true;
  $('#dialog-title').textContent = skin ? '编辑心动皮肤' : '添加心动皮肤';
  $('#submit-button').textContent = skin ? '保存修改 ↗' : '加入心愿单 ↗';
  applyForm(skin || {});
  initialForm = captureForm();
  const draft = computerStore.state.drafts[draftKey(editingId)];
  if (draft) applyForm(draft);
  saveDraft();
  if (draft) $('#draft-note').textContent = '已恢复上次未提交的草稿，修改会继续保存到本机文件。';
  dialog.showModal();
  (skin ? $('#skin-name') : $('#skin-url')).focus();
}

function updatePreview() {
  const preview = $('#cover-preview');
  const artwork = artworkForSkin({ cover: fetchedCover, coverPortrait: fetchedCoverPortrait, coverBackground: fetchedCoverBackground }, coverMode());
  preview.hidden = !artwork.src;
  preview.classList.toggle('portrait-art', artwork.portraitStyle);
  if (artwork.src) {
    $('#preview-image').src = artwork.src;
    $('#preview-label').textContent = coverMode() === 'portrait' ? '头像封面预览' : '背景封面预览';
  }
}

function element(tag, className, textValue) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (textValue !== undefined) node.textContent = textValue;
  return node;
}

function sourceUrl(item) {
  try {
    const url = new URL(item.url);
    return url.protocol === 'https:' ? url.href : '';
  } catch { return ''; }
}

function updateSelectionUI() {
  for (const card of document.querySelectorAll('.skin-card[data-skin-id]')) {
    const selected = selectedSkinIds.has(card.dataset.skinId);
    card.classList.toggle('selected', selected);
    card.querySelector('.skin-select-checkbox').checked = selected;
  }
  const count = selectedSkinIds.size;
  $('#selection-count').textContent = `已选 ${count} 款`;
  $('#selection-bar').hidden = count === 0;
}

function setSelectedSkin(id, selected) {
  if (selected) selectedSkinIds.add(id);
  else selectedSkinIds.delete(id);
  updateSelectionUI();
}

function renderCard(item) {
  const card = element('article', 'skin-card');
  card.dataset.skinId = item.id;
  card.classList.toggle('selected', selectedSkinIds.has(item.id));
  card.title = '单击选择皮肤';
  card.addEventListener('click', event => {
    if (event.target.closest('a, button, input, label') || event.detail > 1) return;
    setSelectedSkin(item.id, !selectedSkinIds.has(item.id));
  });
  const url = sourceUrl(item);
  if (url) {
    card.classList.add('has-source');
    card.title = '单击选择，双击打开皮肤官网页面';
    card.addEventListener('dblclick', event => {
      if (event.target.closest('button, a, input, label')) return;
      setSelectedSkin(item.id, !selectedSkinIds.has(item.id));
      window.open(url, '_blank', 'noopener,noreferrer');
    });
  }
  const cover = element('div', 'skin-cover');
  const artwork = artworkForSkin(item, coverMode());
  if (artwork.portraitStyle) cover.classList.add('portrait-art');
  if (artwork.src) {
    const image = element('img'); image.src = artwork.src; image.alt = `${item.hero} · ${item.skin} 封面`; image.loading = 'lazy';
    image.onerror = () => { image.remove(); cover.classList.add('cover-fallback'); };
    cover.append(image);
  } else cover.classList.add('cover-fallback');
  cover.append(element('span', 'cover-monogram', '✦'));
  const tag = element('span', `tier-tag tier-${item.tier}`, `TIER ${item.tier}`);
  cover.append(tag);
  if (item.level) cover.append(element('span', 'level-tag', item.level));
  const select = element('input', 'skin-select-checkbox');
  select.type = 'checkbox';
  select.checked = selectedSkinIds.has(item.id);
  select.setAttribute('aria-label', `选择 ${item.hero} · ${item.skin}`);
  select.addEventListener('change', () => setSelectedSkin(item.id, select.checked));
  cover.append(select);
  const body = element('div', 'skin-card-body');
  const eyebrow = element('div', 'card-eyebrow');
  const heroName = item.hero.trim().replace(/\s+/g, ' ');
  const heroLink = element('a', 'hero-tag', item.hero);
  heroLink.href = `#heroes/${encodeURIComponent(heroName)}`;
  heroLink.setAttribute('aria-label', `查看 ${heroName} 的皮肤`);
  heroLink.addEventListener('click', () => {
    if (location.hash === heroLink.getAttribute('href')) requestAnimationFrame(() => scrollToGroupTarget('heroes'));
  });
  eyebrow.append(heroLink);
  for (const collection of collectionsForSkin(item)) {
    const packageName = collection.package;
    const packageLink = element('a', 'package-tag', packageName);
    packageLink.href = `#packages/${encodeURIComponent(packageName)}`;
    packageLink.setAttribute('aria-label', `查看 ${packageName} 系列`);
    packageLink.addEventListener('click', () => {
      if (location.hash === packageLink.getAttribute('href')) requestAnimationFrame(() => scrollToGroupTarget('packages'));
    });
    eyebrow.append(packageLink);
    if (collection.subgroup) {
      const subgroupLink = element('a', 'subgroup-tag', collection.subgroup);
      subgroupLink.href = `#packages/${encodeURIComponent(packageName)}/${encodeURIComponent(collection.subgroup)}`;
      subgroupLink.setAttribute('aria-label', `查看 ${packageName} · ${collection.subgroup}`);
      subgroupLink.addEventListener('click', () => {
        if (location.hash === subgroupLink.getAttribute('href')) requestAnimationFrame(() => scrollToGroupTarget('packages'));
      });
      eyebrow.append(subgroupLink);
    }
  }
  body.append(eyebrow, element('h3', '', item.skin));
  if (item.notes) body.append(element('p', 'card-notes', item.notes));
  const foot = element('div', 'card-footer');
  const status = element('span', item.status === 'owned' ? 'status owned' : 'status', item.status === 'owned' ? '✓ 已拥有' : '♡ 想要');
  const actions = element('div', 'card-actions');
  if (url) {
    const source = element('a', 'card-action', '官网 ↗');
    source.href = url;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    source.setAttribute('aria-label', `打开 ${item.skin} 官网页面`);
    actions.append(source);
  }
  const edit = element('button', 'card-action', '编辑'); edit.type = 'button'; edit.setAttribute('aria-label', `编辑 ${item.skin}`); edit.addEventListener('click', () => openDialog(item));
  const remove = element('button', 'card-action delete', '删除'); remove.type = 'button'; remove.setAttribute('aria-label', `删除 ${item.skin}`);
  remove.addEventListener('click', async () => {
    if (!confirm(`确定删除「${item.hero} · ${item.skin}」吗？`)) return;
    const previous = skins;
    skins = skins.filter(skin => skin.id !== item.id);
    if (await persist()) toast('已从心愿单删除');
    else { skins = previous; computerStore.state.skins = skins; }
  });
  actions.append(edit, remove); foot.append(status, actions); body.append(foot); card.append(cover, body);
  return card;
}

function render() {
  const savedIds = new Set(skins.map(skin => skin.id));
  for (const id of selectedSkinIds) if (!savedIds.has(id)) selectedSkinIds.delete(id);
  if (groupedSkinsRendered !== skins) {
    setFilterOptions($('#level-filter'), [['__missing__', '未填写'], ...availableLevels(skins).map(level => [level, level])]);
  }
  const query = $('#search').value.trim().toLocaleLowerCase();
  const level = getFilterValues($('#level-filter'));
  const tier = getFilterValues($('#tier-filter'));
  const visible = skins.filter(s =>
    (filter === 'all' || s.status === filter) &&
    matchesLevelAndTier(s, level, tier) &&
    `${s.hero} ${s.skin} ${s.level} ${collectionsForSkin(s).map(c => `${c.package} ${c.subgroup}`).join(' ')}`.toLocaleLowerCase().includes(query)
  );
  $('#list-count').textContent = String(visible.length).padStart(2, '0');
  const sort = $('#sort').value;
  visible.sort((a, b) => sort === 'newest' ? b.createdAt - a.createdAt : sort === 'name' ? `${a.hero}${a.skin}`.localeCompare(`${b.hero}${b.skin}`, 'zh-CN') : a.tier - b.tier || b.createdAt - a.createdAt);
  visibleSkins = visible;
  if ($('#image-export-dialog').open) updateImageExportCount();
  const list = $('#list'); list.replaceChildren(...visible.map(renderCard));
  const empty = $('#empty-state'); empty.hidden = visible.length > 0;
  if (!visible.length) {
    const noItems = skins.length === 0;
    $('#empty-title').textContent = noItems ? '心动清单，等待第一笔。' : '没有找到符合条件的皮肤。';
    $('#empty-description').textContent = noItems ? '从那款一直念念不忘的皮肤开始，建立你的专属心愿单。' : '换个关键词或筛选条件试试。';
    $('#empty-add').hidden = !noItems;
  }
  if (groupedSkinsRendered !== skins) {
    renderPackages();
    renderHeroes();
    renderStatistics($('#statistics-content'), skins);
    groupedSkinsRendered = skins;
  }
  updateSelectionUI();
}

function renderGroupedSections(groups, container, nested = false) {
  const sections = groups.map((group, index) => {
    const section = element('section', 'package-section');
    section.dataset.groupName = group.name;
    const header = element('div', 'package-section-header');
    const titleWrap = element('div', 'package-heading');
    titleWrap.append(element('span', 'package-index', String(index + 1).padStart(2, '0')), element('h2', '', group.name));
    header.append(titleWrap, element('span', 'package-item-count', `${group.skins.length} 款皮肤`));
    section.append(header);
    if (nested && group.subgroups?.length) {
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
  });
  container.replaceChildren(...sections);
}

function renderPackages() {
  const groups = groupSkinsByPackage(skins);
  $('#package-count').textContent = String(groups.filter(group => !group.uncategorized).length).padStart(2, '0');
  renderGroupShortcuts($('#package-shortcuts'), groups, 'packages', scrollToGroupTarget, true);
  renderGroupedSections(groups, $('#package-list'), true);
  $('#packages-empty').hidden = groups.length > 0;
}

function renderHeroes() {
  const heroes = groupSkinsByHero(skins);
  const lanes = groupSkinsByLane(skins);
  $('#hero-count').textContent = String(heroes.length).padStart(2, '0');
  renderGroupShortcuts($('#lane-shortcuts'), lanes, 'lanes', scrollToGroupTarget, false, '按分路跳转');
  renderGroupShortcuts($('#hero-shortcuts'), heroes, 'heroes', scrollToGroupTarget, false, '按英雄跳转');
  renderGroupedSections(lanes, $('#hero-list'), true);
  $('#heroes-empty').hidden = lanes.length > 0;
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
  document.title = `${page === 'packages' ? '按系列浏览' : page === 'heroes' ? '按分路与英雄浏览' : page === 'statistics' ? '心愿单统计' : '我的心愿单'} · 心愿皮肤册`;
  window.scrollTo(0, 0);
  if (page !== 'wishlist') requestAnimationFrame(() => scrollToGroupTarget(location.hash.startsWith('#lanes/') ? 'lanes' : page));
}

function scrollToGroupTarget(page) {
  const prefix = `#${page}/`;
  if (!location.hash.startsWith(prefix)) return;
  let target, subgroup;
  try {
    const parts = location.hash.slice(prefix.length).split('/');
    target = decodeURIComponent(parts[0]);
    subgroup = (page === 'packages' || page === 'lanes') && parts[1] ? decodeURIComponent(parts[1]) : '';
  }
  catch { return; }
  const container = page === 'packages' ? $('#package-list') : $('#hero-list');
  const sections = [...container.children];
  const section = page === 'heroes' ? sections.find(child => [...child.querySelectorAll('.subgroup-section')].some(hero => hero.dataset.groupName === target)) : sections.find(child => child.dataset.groupName === target);
  const destination = page === 'heroes' ? [...(section?.querySelectorAll('.subgroup-section') || [])].find(hero => hero.dataset.groupName === target) : subgroup && section ? [...section.querySelectorAll('.subgroup-section')].find(child => child.dataset.groupName === subgroup) || section : section;
  destination?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

document.querySelectorAll('[data-action="add"]').forEach(button => button.addEventListener('click', () => openDialog()));
$('#add-collection').addEventListener('click', () => {
  const current = captureCollections();
  if (current.length >= 12) { toast('最多添加 12 个所属系列'); return; }
  renderCollectionInputs([...current, { package: '', subgroup: '' }]);
  saveDraft();
  $('#collection-fields .collection-entry:last-child .collection-name').focus();
});
$('#close-dialog').addEventListener('click', requestClose);
$('#cancel-dialog').addEventListener('click', requestClose);
$('#discard-draft').addEventListener('click', async () => { applyForm(initialForm); saveDraft(); if (await flushDraft()) toast('草稿已清空'); });
dialog.addEventListener('click', event => { if (event.target === dialog) requestClose(); });
dialog.addEventListener('cancel', event => { event.preventDefault(); requestClose(); });
form.addEventListener('input', saveDraft);
form.addEventListener('change', saveDraft);
$('#skin-level').addEventListener('input', renderLevelCandidates);
$('#hero-name').addEventListener('change', () => {
  if (editingId || document.querySelector('#lane-options input:checked')) return;
  const lanes = normalizeLanes(skins.find(skin => skin.hero === $('#hero-name').value.trim())?.lanes);
  document.querySelectorAll('#lane-options input').forEach(input => { input.checked = lanes.includes(input.value); });
  if (lanes.length) saveDraft();
});
$('#search').addEventListener('input', render);
setupMultiFilter($('#level-filter'), render);
setupMultiFilter($('#tier-filter'), render);
setFilterOptions($('#tier-filter'), Array.from({ length: 6 }, (_, tier) => [String(tier), `Tier ${tier}`]));
$('#cover-mode').addEventListener('change', () => {
  try { writeCoverMode(coverMode()); }
  catch { toast('无法在此浏览器保存封面显示方式'); }
  groupedSkinsRendered = null;
  render();
  updatePreview();
});
$('#sort').addEventListener('change', () => {
  try { writeSortMode($('#sort').value); }
  catch { toast('无法在此浏览器保存排序设置'); }
  render();
});
window.addEventListener('hashchange', showPage);
document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
  filter = button.dataset.filter;
  document.querySelectorAll('[data-filter]').forEach(other => { other.classList.toggle('active', other === button); other.setAttribute('aria-pressed', String(other === button)); });
  render();
}));

$('#fetch-skin').addEventListener('click', async () => {
  const version = dialogVersion;
  const url = $('#skin-url').value.trim();
  const error = $('#form-error'); error.hidden = true;
  const button = $('#fetch-skin'); button.disabled = true; button.textContent = '获取中…';
  try {
    const response = await fetch(`/api/skin?url=${encodeURIComponent(url)}`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '获取失败');
    if (!dialog.open || version !== dialogVersion) return;
    $('#hero-name').value = result.hero || '';
    $('#skin-name').value = result.skin || '';
    const lanes = normalizeLanes(result.lanes || skins.find(skin => skin.hero === result.hero)?.lanes);
    document.querySelectorAll('#lane-options input').forEach(input => { input.checked = lanes.includes(input.value); });
    $('#skin-level').value = result.level || '';
    renderLevelCandidates();
    const foundCollections = collectionsForSkin(result);
    if (foundCollections.length) renderCollectionInputs(collectionsForSkin({ collections: [...captureCollections(), ...foundCollections] }));
    fetchedCover = result.cover || '';
    fetchedCoverPortrait = result.coverPortrait || '';
    fetchedCoverBackground = result.coverBackground || '';
    updatePreview();
    saveDraft();
    toast('已获取皮肤资料，请核对后保存');
  } catch (reason) { if (dialog.open && version === dialogVersion) { error.textContent = reason.message || '获取失败'; error.hidden = false; } }
  finally { button.disabled = false; button.textContent = '获取资料'; }
});
$('#skin-url').addEventListener('input', () => { fetchedCover = ''; fetchedCoverPortrait = ''; fetchedCoverBackground = ''; updatePreview(); saveDraft(); });

form.addEventListener('submit', async event => {
  event.preventDefault();
  const error = $('#form-error'); error.hidden = true;
  try {
    const previous = skins.find(skin => skin.id === editingId);
    const item = normalizeSkin({
      id: editingId || crypto.randomUUID(), hero: $('#hero-name').value, skin: $('#skin-name').value,
      lanes: captureForm().lanes,
      tier: form.elements.tier.value, status: form.elements.status.value, level: $('#skin-level').value, collections: captureCollections(),
      notes: $('#skin-notes').value, url: $('#skin-url').value, cover: fetchedCover,
      coverPortrait: fetchedCoverPortrait, coverBackground: fetchedCoverBackground,
      createdAt: previous?.createdAt || Date.now()
    });
    if (!editingId && skins.some(s => s.hero === item.hero && s.skin === item.skin)) throw new Error('这款皮肤已经在心愿单中');
    if (!item.lanes.length && !editingId) item.lanes = [...(skins.find(s => s.hero === item.hero)?.lanes || [])];
    const previousSkins = skins;
    const key = draftKey(editingId);
    const previousDraft = computerStore.state.drafts[key];
    skins = editingId ? skins.map(s => s.id === editingId ? item : s.hero === item.hero ? { ...s, lanes: item.lanes } : s)
      : [item, ...skins.map(s => s.hero === item.hero ? { ...s, lanes: item.lanes } : s)];
    delete computerStore.state.drafts[key];
    clearTimeout(draftTimer); draftTimer = null;
    if (await persist()) {
      dialog.close();
      toast(editingId ? '修改已保存' : '已加入心愿单');
    } else {
      skins = previousSkins;
      computerStore.state.skins = skins;
      if (previousDraft) computerStore.state.drafts[key] = previousDraft;
    }
  } catch (reason) { error.textContent = reason.message; error.hidden = false; }
});

$('#export-button').addEventListener('click', () => {
  if (!ready) { toast('正在读取本机文件，请稍候'); return; }
  const blob = new Blob([JSON.stringify({ version: 1, skins }, null, 2)], { type: 'application/json' });
  const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `心愿皮肤册-${new Date().toISOString().slice(0, 10)}.json`; link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});
$('#export-site-button').addEventListener('click', async () => {
  if (!ready) { toast('正在读取本机文件，请稍候'); return; }
  const button = $('#export-site-button');
  button.disabled = true;
  button.textContent = '正在生成分享页面…';
  try {
    const response = await fetch('/api/export-site');
    if (!response.ok) {
      const result = await response.json();
      throw new Error(result.error || '导出失败');
    }
    const blob = await response.blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `心愿皮肤册-分享版-${new Date().toISOString().slice(0, 10)}.html`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    toast('已导出分享页面，封面图片需联网加载');
  } catch (reason) { toast(`导出失败：${reason.message}`); }
  finally { button.disabled = false; button.textContent = '导出分享页面 ↗'; }
});
function imageExportCandidates() {
  if ($('#image-export-scope').value === 'selected') return selectedImageCandidates(skins, selectedSkinIds);
  const members = imageExportScopes.get($('#image-export-scope').value);
  return selectImageCandidates(visibleSkins, members);
}

function updateImageExportCount() {
  const count = imageExportCandidates().length;
  $('#image-export-count').textContent = `当前范围有 ${count} 款皮肤，图片会包含全部皮肤。`;
  $('#image-export-download').disabled = count === 0;
}

$('#export-image-button').addEventListener('click', () => {
  if (!ready) { toast('正在读取本机文件，请稍候'); return; }
  const select = $('#image-export-scope');
  select.replaceChildren(new Option('当前筛选的心愿单', 'all'));
  imageExportScopes = new Map([['all', null]]);
  if (selectedSkinIds.size) {
    select.add(new Option(`已选皮肤（${selectedSkinIds.size} 款）`, 'selected'));
    select.value = 'selected';
  }
  groupSkinsByPackage(skins).forEach((group, index) => {
    const groupKey = `group-${index}`;
    select.add(new Option(`系列：${group.name}`, groupKey));
    imageExportScopes.set(groupKey, new Set(group.skins.map(skin => skin.id)));
    group.subgroups.forEach((subgroup, subgroupIndex) => {
      const subgroupKey = `${groupKey}-${subgroupIndex}`;
      select.add(new Option(`　${group.name} · ${subgroup.name}`, subgroupKey));
      imageExportScopes.set(subgroupKey, new Set(subgroup.skins.map(skin => skin.id)));
    });
  });
  updateImageExportCount();
  $('#image-export-dialog').showModal();
});
$('#image-export-scope').addEventListener('change', updateImageExportCount);
$('#image-export-close').addEventListener('click', () => $('#image-export-dialog').close());
$('#image-export-cancel').addEventListener('click', () => $('#image-export-dialog').close());
$('#image-export-download').addEventListener('click', async () => {
  const candidates = imageExportCandidates();
  if (!candidates.length) return;
  const select = $('#image-export-scope');
  const title = select.value === 'all' ? '我的心愿单' : select.value === 'selected' ? '已选皮肤' : select.selectedOptions[0].textContent.trim().replace(/^系列：/, '');
  const button = $('#image-export-download');
  button.disabled = true;
  button.textContent = '正在生成图片…';
  try {
    const result = await createWishlistImage(candidates, coverMode(), (done, total) => {
      button.textContent = `正在生成图片 ${done}/${total}…`;
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(result.blob);
    link.download = `心愿皮肤册-${title.replace(/[\\/:*?"<>|]/g, '_')}-${new Date().toISOString().slice(0, 10)}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    $('#image-export-dialog').close();
    toast(result.missingArtwork ? `图片已导出，${result.missingArtwork} 款封面无法加载` : '图片已导出');
  } catch (reason) { toast(`导出失败：${reason.message}`); }
  finally { button.textContent = '下载 PNG'; button.disabled = imageExportCandidates().length === 0; }
});
$('#clear-selection').addEventListener('click', () => {
  selectedSkinIds.clear();
  updateSelectionUI();
});
$('#import-button').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', async event => {
  const file = event.target.files[0]; if (!file) return;
  if (!ready) { toast('正在读取本机文件，请稍候'); return; }
  const previous = skins;
  try { skins = importSkins(await file.text(), skins); if (await persist()) toast(`导入完成，共 ${skins.length} 款皮肤`); else { skins = previous; computerStore.state.skins = skins; } }
  catch (reason) { toast(`导入失败：${reason.message}`); }
  event.target.value = '';
});

async function initialize() {
  try {
    await computerStore.load();
    skins = computerStore.state.skins;
    ready = true;
    render();
    showPage();
  } catch (reason) {
    $('#empty-title').textContent = '无法读取本机心愿单文件';
    $('#empty-description').textContent = `${reason.message}。请确认通过 python3 server.py 启动应用，并刷新页面。`;
    $('#empty-add').hidden = true;
    $('#empty-state').hidden = false;
    $('#packages-empty h2').textContent = '无法读取本机心愿单文件';
    $('#packages-empty p:not(.empty-kicker)').textContent = `${reason.message}。请确认通过 python3 server.py 启动应用，并刷新页面。`;
    $('#packages-empty button').hidden = true;
    $('#packages-empty').hidden = false;
    $('#heroes-empty h2').textContent = '无法读取本机心愿单文件';
    $('#heroes-empty p:not(.empty-kicker)').textContent = `${reason.message}。请确认通过 python3 server.py 启动应用，并刷新页面。`;
    $('#heroes-empty button').hidden = true;
    $('#heroes-empty').hidden = false;
    toast(`读取失败：${reason.message}`);
  }
}
window.addEventListener('pagehide', () => { if (ready) computerStore.sendOnPageHide(); });
showPage();
initialize();
