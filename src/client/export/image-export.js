import { artworkForSkin } from '../domain/cover-art.js';

export function imageExportPlan(candidates, mode = 'background') {
  const items = candidates;
  const total = items.length;
  const tileWidth = 248, tileHeight = mode === 'background' ? 140 : 248;
  if (!total) return { items, total, columns: 0, rows: 0, scale: 3 };

  // Balance the finished image around 4:3 while avoiding a mostly empty last row.
  let columns = 1, bestScore = Infinity;
  const maxColumns = Math.min(total, Math.floor(12_000 / tileWidth));
  for (let candidate = 1; candidate <= maxColumns; candidate++) {
    const rows = Math.ceil(total / candidate);
    const aspect = candidate * tileWidth / (rows * tileHeight);
    const emptyFraction = (candidate * rows - total) / (candidate * rows);
    const score = Math.abs(Math.log(aspect / (4 / 3))) + emptyFraction * 0.35;
    if (score < bestScore) { bestScore = score; columns = candidate; }
  }
  const rows = Math.ceil(total / columns);
  const pixels = columns * rows * tileWidth * tileHeight;
  const scale = [3, 2, 1].find(value =>
    columns * tileWidth * value <= 12_000 && pixels * value * value <= 100_000_000
  ) ?? 1;
  return { items, total, columns, rows, scale };
}

export function selectImageCandidates(visibleSkins, memberIds) {
  return memberIds ? visibleSkins.filter(skin => memberIds.has(skin.id)) : visibleSkins;
}

export function selectedImageCandidates(skins, selectedIds) {
  const byId = new Map(skins.map(skin => [skin.id, skin]));
  return [...selectedIds].map(id => byId.get(id)).filter(Boolean);
}

function loadArtwork(url) {
  if (!url) return Promise.resolve(null);
  return new Promise(resolve => {
    const image = new Image();
    const timer = setTimeout(() => finish(null), 18_000);
    let done = false;
    function finish(result) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      image.onload = image.onerror = null;
      if (!result) image.src = '';
      resolve(result);
    }
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = `/api/artwork?url=${encodeURIComponent(url)}`;
  });
}

async function loadArtworks(items, mode) {
  const sources = items.map(item => artworkForSkin(item, mode).src);
  const images = new Array(items.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      images[index] = await loadArtwork(sources[index]);
    }
  }));
  return images;
}

function drawSkin(ctx, image, x, y, width, height) {
  ctx.fillStyle = '#202334';
  ctx.fillRect(x, y, width, height);
  if (image && image.naturalWidth && image.naturalHeight) ctx.drawImage(image, x, y, width, height);
}

const pngCrcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value >>> 0;
});

function pngChunk(type, data) {
  const bytes = new Uint8Array(data.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  for (let index = 0; index < 4; index++) bytes[index + 4] = type.charCodeAt(index);
  bytes.set(data, 8);
  let crc = 0xffffffff;
  for (let index = 4; index < bytes.length - 4; index++) {
    crc = pngCrcTable[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  }
  view.setUint32(bytes.length - 4, (crc ^ 0xffffffff) >>> 0);
  return bytes;
}

function pngHeader(width, height) {
  const info = new Uint8Array(13);
  const view = new DataView(info.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  info[8] = 8;
  info[9] = 6;
  return [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', info)];
}

async function createLargeWishlistImage(plan, mode, tileWidth, tileHeight, outputScale, onProgress) {
  if (typeof CompressionStream !== 'function') throw new Error('当前浏览器不支持大图导出');
  const width = plan.columns * tileWidth * outputScale;
  const rowHeight = tileHeight * outputScale;
  const compressor = new CompressionStream('deflate');
  const writer = compressor.writable.getWriter();
  const reader = compressor.readable.getReader();
  const chunks = pngHeader(width, plan.rows * rowHeight);
  const readTask = (async () => {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(pngChunk('IDAT', value));
    }
  })();
  let missingArtwork = 0;
  try {
    for (let row = 0; row < plan.rows; row++) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = rowHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('浏览器无法创建图片画布');
      ctx.scale(outputScale, outputScale);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const first = row * plan.columns;
      const rowItems = plan.items.slice(first, first + plan.columns);
      const images = await loadArtworks(rowItems, mode);
      missingArtwork += images.filter(image => !image).length;
      for (let column = 0; column < plan.columns; column++) {
        const index = first + column;
        const x = column * tileWidth;
        if (index < plan.items.length) drawSkin(ctx, images[column], x, 0, tileWidth, tileHeight);
      }
      const pixels = ctx.getImageData(0, 0, width, rowHeight).data;
      const stride = width * 4 + 1;
      const scanlines = new Uint8Array(stride * rowHeight);
      for (let line = 0; line < rowHeight; line++) {
        scanlines.set(pixels.subarray(line * width * 4, (line + 1) * width * 4), line * stride + 1);
      }
      await writer.write(scanlines);
      onProgress?.(Math.min(first + plan.columns, plan.total), plan.total);
    }
    await writer.close();
    await readTask;
  } catch (error) {
    await writer.abort(error).catch(() => {});
    await readTask.catch(() => {});
    throw error;
  }
  chunks.push(pngChunk('IEND', new Uint8Array()));
  return { blob: new Blob(chunks, { type: 'image/png' }), missingArtwork, plan };
}

export async function createWishlistImage(candidates, mode, onProgress) {
  const plan = imageExportPlan(candidates, mode);
  if (!plan.total) throw new Error('当前条件下没有可导出的皮肤');
  const tileWidth = 248, tileHeight = mode === 'background' ? 140 : 248;
  const columns = plan.columns, rows = plan.rows;
  const outputScale = plan.scale;
  if (plan.total > 19) return createLargeWishlistImage(plan, mode, tileWidth, tileHeight, outputScale, onProgress);
  const images = await loadArtworks(plan.items, mode);
  const canvas = document.createElement('canvas');
  canvas.width = columns * tileWidth * outputScale;
  canvas.height = rows * tileHeight * outputScale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('浏览器无法创建图片画布');
  ctx.scale(outputScale, outputScale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  plan.items.forEach((_, index) => {
    const x = index % columns * tileWidth;
    const y = Math.floor(index / columns) * tileHeight;
    drawSkin(ctx, images[index], x, y, tileWidth, tileHeight);
  });
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('图片生成失败');
  onProgress?.(plan.total, plan.total);
  return { blob, missingArtwork: images.filter(image => !image).length, plan };
}
