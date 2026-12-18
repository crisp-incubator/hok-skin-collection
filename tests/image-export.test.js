import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { createWishlistImage, imageExportPlan, selectImageCandidates, selectedImageCandidates } from '../image-export.js';

test('image export keeps every filtered skin and adds rows as needed', () => {
  const visible = Array.from({ length: 30 }, (_, index) => ({ id: String(index) }));
  const members = new Set(visible.filter((_, index) => index % 2 === 0).map(item => item.id));
  const selected = selectImageCandidates(visible, members);
  assert.deepEqual(selected.map(item => item.id), visible.filter((_, index) => index % 2 === 0).map(item => item.id));
  assert.equal(imageExportPlan(selected).total, 15);
  const plan = imageExportPlan(visible);
  assert.deepEqual(plan.items.map(item => item.id), visible.map(item => item.id));
  assert.equal(plan.total, 30);
  assert.equal(plan.rows, 7);
  assert.equal(plan.countIndex, 34);
  assert.equal(imageExportPlan(visible.slice(0, 7)).rows, 2);
  assert.equal(imageExportPlan(visible.slice(0, 7)).countIndex, 9);
});

test('selected image export keeps selection order, including skins hidden by filters', () => {
  const skins = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const selectedIds = new Set(['c', 'a', 'removed']);
  assert.deepEqual(selectedImageCandidates(skins, selectedIds), [skins[2], skins[0]]);
});

test('PNG export renders at triple resolution with only the total as text', async () => {
  const previousDocument = globalThis.document;
  const scales = [], labels = [];
  const context = {
    scale: (...args) => scales.push(args),
    fillRect: () => {},
    fillText: text => labels.push(text)
  };
  const canvas = { width: 0, height: 0, getContext: () => context, toBlob: callback => callback(new Blob(['png'])) };
  globalThis.document = { createElement: () => canvas };
  try {
    await createWishlistImage([{ id: 'a', cover: '' }], 'background');
    assert.equal(canvas.width, 3720);
    assert.equal(canvas.height, 420);
    assert.deepEqual(scales, [[3, 3]]);
    assert.deepEqual(labels, ['1']);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test('large PNG export streams every row into one valid image', async () => {
  const previousDocument = globalThis.document;
  const progress = [];
  globalThis.document = { createElement: () => {
    const canvas = { width: 0, height: 0 };
    const context = {
      scale: () => {}, fillRect: () => {}, fillText: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(canvas.width * canvas.height * 4) })
    };
    canvas.getContext = () => context;
    return canvas;
  } };
  try {
    const skins = Array.from({ length: 20 }, (_, index) => ({ id: String(index), cover: '' }));
    const { blob } = await createWishlistImage(skins, 'background', (done, total) => progress.push([done, total]));
    const bytes = Buffer.from(await blob.arrayBuffer());
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16), 3720);
    assert.equal(bytes.readUInt32BE(20), 2100);
    const idat = [];
    for (let offset = 8; offset < bytes.length;) {
      const length = bytes.readUInt32BE(offset);
      const type = bytes.subarray(offset + 4, offset + 8).toString();
      if (type === 'IDAT') idat.push(bytes.subarray(offset + 8, offset + 8 + length));
      offset += length + 12;
      if (type === 'IEND') break;
    }
    assert.equal(inflateSync(Buffer.concat(idat)).length, (3720 * 4 + 1) * 2100);
    assert.deepEqual(progress.at(-1), [20, 20]);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

