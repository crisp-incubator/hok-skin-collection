import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractSkin, validateArtworkUrl, validatePageUrl } from './skin-parser.js';
import { readState, saveState, STATE_FILE } from './state-store.js';
import { buildSite, CLIENT_ROOT } from './site-export.js';

const MAX_STATE_BYTES = 5_000_000;
const MAX_PAGE_BYTES = 2_000_000;
const MAX_ARTWORK_BYTES = 8_000_000;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

function send(res, status, body, headers = {}) {
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body);
  res.writeHead(status, { 'Content-Length': bytes.length, ...headers });
  res.end(bytes);
}

function sendJson(res, status, value) {
  send(res, status, JSON.stringify(value), { 'Content-Type': 'application/json; charset=utf-8' });
}

async function readRequest(req, limit) {
  if (Number(req.headers['content-length']) > limit) throw new Error('数据大小超出限制');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('数据大小超出限制');
    chunks.push(chunk);
  }
  if (!size) throw new Error('数据大小超出限制');
  return Buffer.concat(chunks);
}

async function readResponse(response, limit) {
  if (Number(response.headers.get('content-length')) > limit) throw new Error('远端内容过大');
  const chunks = [];
  let size = 0;
  if (response.body) {
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > limit) throw new Error('远端内容过大');
      chunks.push(Buffer.from(chunk));
    }
  } else {
    const chunk = Buffer.from(await response.arrayBuffer());
    size = chunk.length;
    chunks.push(chunk);
  }
  if (size > limit) throw new Error('远端内容过大');
  return Buffer.concat(chunks);
}

function decodePage(bytes, contentType) {
  const declared = /charset\s*=\s*['"]?([a-zA-Z0-9_-]+)/i.exec(contentType)?.[1]
    || /charset\s*=\s*['"]?([a-zA-Z0-9_-]+)/i.exec(bytes.subarray(0, 4096).toString('latin1'))?.[1];
  for (const encoding of [declared, 'utf-8', 'gb18030'].filter(Boolean)) {
    try { return new TextDecoder(encoding, { fatal: true }).decode(bytes); }
    catch { /* Try the next supported encoding. */ }
  }
  return new TextDecoder('utf-8').decode(bytes);
}

async function fetchOfficial(fetcher, url, headers, timeout, limit) {
  const response = await fetcher(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(timeout) });
  if (!response.ok || (response.status >= 300 && response.status < 400)) {
    throw new Error(`官网请求失败 (${response.status})`);
  }
  return { response, bytes: await readResponse(response, limit) };
}

async function serveStatic(res, pathname, clientRoot) {
  const decoded = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const filePath = path.resolve(clientRoot, `.${decoded}`);
  if (!filePath.startsWith(`${path.resolve(clientRoot)}${path.sep}`)) {
    send(res, 404, 'Not found');
    return;
  }
  try {
    const bytes = await fs.readFile(filePath);
    send(res, 200, bytes, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') send(res, 404, 'Not found');
    else throw error;
  }
}

export function createRequestHandler({ clientRoot = CLIENT_ROOT, stateFile = STATE_FILE,
  fetcher = (...args) => globalThis.fetch(...args), logger = line => console.log(line) } = {}) {
  return async (req, res) => {
    const started = performance.now();
    res.once?.('finish', () => {
      const pathname = req.url?.split('?')[0] || '/';
      logger(`[${new Date().toISOString()}] ${req.method} ${pathname} ${res.statusCode} ${Math.round(performance.now() - started)}ms`);
    });
    let url;
    try { url = new URL(req.url, 'http://127.0.0.1'); }
    catch { return sendJson(res, 400, { error: '请求地址无效' }); }
    const pathname = url.pathname;
    try {
      if (req.method === 'GET' && pathname === '/api/state') return sendJson(res, 200, await readState(stateFile));
      if (req.method === 'GET' && pathname === '/api/export-site') {
        const html = await buildSite((await readState(stateFile)).skins, clientRoot);
        return send(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Disposition': 'attachment; filename="hok-skin-wishlist.html"' });
      }
      if (req.method === 'GET' && pathname === '/api/skin') {
        try {
          const pageUrl = validatePageUrl(url.searchParams.get('url') || '');
          const { response, bytes } = await fetchOfficial(fetcher, pageUrl,
            { 'User-Agent': 'Mozilla/5.0 (compatible; SkinWishlist/1.0)', Accept: 'text/html' }, 12_000, MAX_PAGE_BYTES);
          return sendJson(res, 200, extractSkin(decodePage(bytes, response.headers.get('content-type') || ''), pageUrl));
        } catch (error) { return sendJson(res, 400, { error: error.message }); }
      }
      if (req.method === 'GET' && pathname === '/api/artwork') {
        try {
          const artworkUrl = validateArtworkUrl(url.searchParams.get('url') || '');
          const { response, bytes } = await fetchOfficial(fetcher, artworkUrl,
            { 'User-Agent': 'Mozilla/5.0', Referer: 'https://pvp.qq.com/' }, 15_000, MAX_ARTWORK_BYTES);
          const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
          if (!IMAGE_TYPES.has(type)) throw new Error('封面地址没有返回图片');
          return send(res, 200, bytes, { 'Content-Type': type, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
        } catch (error) { return sendJson(res, 400, { error: error.message }); }
      }
      if ((req.method === 'PUT' || req.method === 'POST') && pathname === '/api/state') {
        const origin = req.headers.origin;
        if (origin) {
          let hostname;
          try { hostname = new URL(origin).hostname; } catch { hostname = ''; }
          if (hostname !== '127.0.0.1' && hostname !== 'localhost') {
            return sendJson(res, 403, { error: '只接受本机页面的保存请求' });
          }
        }
        try {
          const payload = JSON.parse((await readRequest(req, MAX_STATE_BYTES)).toString('utf8'));
          return sendJson(res, 200, await saveState(payload, stateFile));
        } catch (error) { return sendJson(res, 400, { error: error.message }); }
      }
      if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: '未知的 API 路径' });
      if (req.method === 'GET') return await serveStatic(res, pathname, clientRoot);
      return sendJson(res, 404, { error: '未知的 API 路径' });
    } catch (error) {
      if (!res.headersSent) sendJson(res, 500, { error: error.message });
      else res.destroy(error);
    }
  };
}

export function createServer(options = {}) {
  return http.createServer(createRequestHandler(options));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] || 5173);
  createServer().listen(port, '127.0.0.1', () => {
    process.stdout.write(`心愿皮肤册运行在 http://127.0.0.1:${port}\n`);
  });
}
