export function artworkForSkin(skin, mode) {
  const portrait = skin.coverPortrait || '';
  const background = skin.coverBackground || '';
  const legacy = skin.cover || '';
  const src = mode === 'portrait'
    ? portrait || legacy || background
    : background || legacy || portrait;
  return { src, portraitStyle: Boolean(mode === 'portrait' && portrait && src === portrait) };
}
