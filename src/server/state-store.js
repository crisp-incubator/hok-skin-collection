import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const STATE_FILE = fileURLToPath(new URL('../../data/wishlist.json', import.meta.url));
let saveQueue = Promise.resolve();

export async function readState(filePath = STATE_FILE) {
  try { return JSON.parse(await fs.readFile(filePath, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return { revision: 0, skins: [], drafts: {} };
    throw error;
  }
}

function validateState(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)
      || !Number.isInteger(payload.revision) || !Array.isArray(payload.skins)
      || !payload.drafts || typeof payload.drafts !== 'object' || Array.isArray(payload.drafts)
      || payload.skins.length > 5000 || Object.keys(payload.drafts).length > 5000) {
    throw new Error('保存的数据格式不正确');
  }
}

async function writeState(payload, filePath) {
  validateState(payload);
  const current = await readState(filePath);
  if (payload.revision <= current.revision) throw new Error('数据版本已更新，请刷新页面后再试');
  const previous = new Map(current.skins.filter(skin => skin && typeof skin.id === 'string').map(skin => [skin.id, skin]));
  const next = structuredClone(payload);
  for (const skin of next.skins) {
    if (!skin || typeof skin !== 'object' || typeof skin.id !== 'string') continue;
    const old = previous.get(skin.id) || {};
    for (const field of ['coverPortrait', 'coverBackground', 'lanes']) {
      if (!(field in skin) && field in old) skin[field] = old[field];
    }
  }
  const directory = path.dirname(filePath);
  await fs.mkdir(directory, { recursive: true });
  const temporary = path.join(directory, `.wishlist-${randomUUID()}.tmp`);
  let handle;
  try {
    handle = await fs.open(temporary, 'wx', 0o600);
    await handle.writeFile(JSON.stringify(next, null, 2), 'utf8');
    await handle.sync();
    await handle.close();
    handle = null;
    await fs.rename(temporary, filePath);
  } finally {
    if (handle) await handle.close();
    await fs.rm(temporary, { force: true });
  }
  return { revision: next.revision };
}

export function saveState(payload, filePath = STATE_FILE) {
  const job = saveQueue.catch(() => {}).then(() => writeState(payload, filePath));
  saveQueue = job;
  return job;
}
