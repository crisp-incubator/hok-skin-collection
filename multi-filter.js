export function getFilterValues(details) {
  return [...details.querySelectorAll('.multi-filter-menu input:checked')].map(input => input.value);
}

function refreshMultiFilterSummary(details) {
  const selected = [...details.querySelectorAll('.multi-filter-menu input:checked')];
  const fallback = details.dataset.defaultLabel;
  details.querySelector('summary').textContent = selected.length === 0 ? fallback
    : selected.length === 1 ? selected[0].dataset.label
    : `${fallback.replace('全部', '')} · ${selected.length} 项`;
  details.classList.toggle('has-selection', selected.length > 0);
}

export function setFilterOptions(details, options) {
  const selected = new Set(getFilterValues(details));
  const menu = details.querySelector('.multi-filter-menu');
  const labels = options.map(([value, text]) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = value;
    input.dataset.label = text;
    input.checked = selected.has(value);
    label.append(input, document.createTextNode(text));
    return label;
  });
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'multi-filter-clear';
  clear.textContent = '清除筛选';
  menu.replaceChildren(...labels, clear);
  refreshMultiFilterSummary(details);
}

export function setupMultiFilter(details, onChange) {
  details.dataset.defaultLabel = details.querySelector('summary').textContent;
  details.addEventListener('change', event => {
    if (!event.target.matches('input[type="checkbox"]')) return;
    refreshMultiFilterSummary(details);
    onChange();
  });
  details.addEventListener('click', event => {
    if (!event.target.matches('.multi-filter-clear')) return;
    details.querySelectorAll('input:checked').forEach(input => { input.checked = false; });
    refreshMultiFilterSummary(details);
    onChange();
  });
  details.addEventListener('toggle', () => {
    if (details.open) document.querySelectorAll('.multi-filter[open]').forEach(other => {
      if (other !== details) other.open = false;
    });
  });
  document.addEventListener('click', event => {
    if (!details.contains(event.target)) details.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') details.open = false;
  });
}
