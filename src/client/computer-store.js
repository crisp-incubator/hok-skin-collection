import { DRAFT_PREFIX, STORAGE_KEY, readSkins } from './domain/storage.js';

export class ComputerStore {
  constructor(fetcher = (...args) => globalThis.fetch(...args), legacyStorage = null) {
    this.fetcher = fetcher;
    try { this.legacyStorage = legacyStorage || localStorage; }
    catch { this.legacyStorage = null; }
    this.state = { revision: 0, skins: [], drafts: {} };
    this.pending = Promise.resolve();
  }

  async load() {
    const response = await this.fetcher('/api/state');
    if (!response.ok) throw new Error('无法读取本机心愿单文件');
    const data = await response.json();
    if (!Array.isArray(data.skins) || !data.drafts || typeof data.drafts !== 'object') throw new Error('本机心愿单文件格式不正确');
    this.state = data;

    if (!this.legacyStorage) return this.state;
    const legacySkins = readSkins(this.legacyStorage);
    const legacyDrafts = {};
    for (let i = 0; i < this.legacyStorage.length; i++) {
      const key = this.legacyStorage.key(i);
      if (!key?.startsWith(DRAFT_PREFIX)) continue;
      try { legacyDrafts[key] = JSON.parse(this.legacyStorage.getItem(key)); } catch { /* Ignore damaged browser drafts. */ }
    }
    if (legacySkins.length || Object.keys(legacyDrafts).length) {
      this.state.skins = [...new Map([...legacySkins, ...data.skins].map(skin => [skin.id, skin])).values()];
      this.state.drafts = { ...legacyDrafts, ...data.drafts };
      await this.commit();
      this.legacyStorage.removeItem(STORAGE_KEY);
      for (const key of Object.keys(legacyDrafts)) this.legacyStorage.removeItem(key);
    }
    return this.state;
  }

  commit() {
    const payload = JSON.stringify({ ...this.state, revision: ++this.state.revision });
    const job = this.pending.catch(() => {}).then(async () => {
      const response = await this.fetcher('/api/state', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: payload });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || '无法保存到本机文件');
      }
    });
    this.pending = job;
    return job;
  }

  sendOnPageHide(navigatorObject = navigator) {
    const payload = JSON.stringify({ ...this.state, revision: ++this.state.revision });
    navigatorObject.sendBeacon('/api/state', new Blob([payload], { type: 'application/json' }));
  }
}
