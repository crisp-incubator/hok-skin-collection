import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CLIENT_ROOT = fileURLToPath(new URL('../client/', import.meta.url));

export async function buildSite(skins, clientRoot = CLIENT_ROOT) {
  const read = name => fs.readFile(path.join(clientRoot, name), 'utf8');
  const [template, style, grouping, levels, artwork, shortcuts, multiFilter, statistics, viewer] = await Promise.all([
    read('static-viewer.html'), read('styles.css'), read('domain/grouping.js'), read('domain/levels.js'),
    read('domain/cover-art.js'), read('ui/group-shortcuts.js'), read('ui/multi-filter.js'),
    read('domain/statistics.js'), read('static-viewer.js')
  ]);
  const standaloneStatistics = statistics.replace(/^import .* from '\.\/grouping\.js';\r?\n/m, '');
  const script = [grouping, levels, artwork, shortcuts, multiFilter, standaloneStatistics, viewer]
    .join('\n').replace(/\bexport (?=(?:function|const)\b)/g, '');
  const data = JSON.stringify({ skins }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return Buffer.from(template.replace('__INLINE_STYLE__', style).replace('__INLINE_SCRIPT__', script).replace('__INLINE_DATA__', data));
}
