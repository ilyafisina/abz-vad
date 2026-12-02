/**
 * Генерация иконок приложения из assets/logo_phone.png (iOS, Android adaptive, монохром, заставка, favicon).
 * Запуск (sharp ставится временно, в зависимости проекта не входит):
 *   npm i --no-save sharp
 *   node scripts/generate-icons.cjs assets/logo_phone.png assets .
 * Третий аргумент — папка для preview.png (превью иконки на масках iOS/Android).
 * Геометрия B — границы скруглённого квадрата в исходнике; при новом логотипе её нужно перемерить.
 */
const sharp = require('sharp');
const path = require('path');
const [, , SRC, OUT, PREVIEW] = process.argv;

// Геометрия скруглённого квадрата в исходнике (измерено): x 47..1206, y 36..1216, r ≈ 285.
const B = { left: 47, right: 1206, top: 36, bottom: 1216, r: 285 };
const SIDE = B.right - B.left + 1; // 1160
const OY = B.top + Math.floor((B.bottom - B.top + 1 - SIDE) / 2); // квадратная обрезка по центру

const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];

/** Квадрат на весь холст: чёрные углы заполняются продолжением цвета края. */
async function fullBleed() {
  const { data, info } = await sharp(SRC).extract({ left: B.left, top: OY, width: SIDE, height: SIDE }).raw().toBuffer({ resolveWithObject: true });
  const W = info.width, C = info.channels;
  const out = Buffer.from(data);
  const r = B.r;
  const centers = [
    [r, B.top - OY + r],
    [W - 1 - r, B.top - OY + r],
    [r, B.bottom - OY - r],
    [W - 1 - r, B.bottom - OY - r],
  ];
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const cx = x < W / 2 ? 0 : 1;
      const cy = y < W / 2 ? 0 : 1;
      const [ccx, ccy] = centers[cy * 2 + cx];
      const inCorner = (cx === 0 ? x < ccx : x > ccx) && (cy === 0 ? y < ccy : y > ccy);
      const edgeBand = y < 3 || y > W - 4 || x < 2 || x > W - 3;
      if (!inCorner && !edgeBand) continue;
      const i = (y * W + x) * C;
      let sx = x;
      let sy = y;
      if (inCorner) {
        const dist = Math.hypot(x - ccx, y - ccy);
        if (dist < r - 18) continue;
        if (lum(data, i) > 70 && dist < r - 4) continue;
        const k = (r - 24) / dist;
        sx = Math.round(ccx + (x - ccx) * k);
        sy = Math.round(ccy + (y - ccy) * k);
      } else {
        sx = Math.min(Math.max(x, 2), W - 3);
        sy = Math.min(Math.max(y, 3), W - 4);
      }
      const j = (sy * W + sx) * C;
      out[i] = data[j];
      out[i + 1] = data[j + 1];
      out[i + 2] = data[j + 2];
    }
  }
  return sharp(out, { raw: { width: W, height: W, channels: C } }).png().toBuffer();
}

const roundedMask = (size, ratio = 0.2237) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * ratio}" ry="${size * ratio}" fill="#fff"/></svg>`);
const circleMask = (size) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`);
const transparent = (size) => sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } });

(async () => {
  const full = await fullBleed();

  // iOS и общая иконка: 1024×1024, без прозрачности, без скруглений.
  const icon1024 = await sharp(full).resize(1024, 1024, { kernel: 'lanczos3' }).removeAlpha().png().toBuffer();
  await sharp(icon1024).toFile(path.join(OUT, 'icon.png'));
  // iOS 18 tinted: монохром на тёмном — система окрашивает сама.
  await sharp(icon1024).grayscale().normalise().png().toFile(path.join(OUT, 'ios-icon-tinted.png'));

  // Цвет фона Android — доминирующий цвет тёмной области логотипа.
  const { dominant } = await sharp(full).extract({ left: 40, top: 450, width: 60, height: 300 }).stats();
  const hex = '#' + [dominant.r, dominant.g, dominant.b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();

  // Android foreground: рисунок чуть больше видимой зоны (72/108 ≈ 66.7% холста), по центру, прозрачный фон.
  const fgSize = 704;
  const fgArt = await sharp(full).resize(fgSize, fgSize, { kernel: 'lanczos3' }).png().toBuffer();
  await transparent(1024).composite([{ input: fgArt, gravity: 'centre' }]).png().toFile(path.join(OUT, 'android-icon-foreground.png'));
  await sharp({ create: { width: 1024, height: 1024, channels: 3, background: hex } }).png().toFile(path.join(OUT, 'android-icon-background.png'));

  // Android monochrome (тематические иконки 13+): светлые элементы → белый силуэт в безопасной зоне (66dp ≈ 61%).
  const monoSize = 620;
  const { data: md, info: mi } = await sharp(full).resize(monoSize, monoSize).raw().toBuffer({ resolveWithObject: true });
  const rgba = Buffer.alloc(monoSize * monoSize * 4);
  for (let p = 0; p < monoSize * monoSize; p++) {
    const L = lum(md, p * mi.channels);
    rgba[p * 4] = rgba[p * 4 + 1] = rgba[p * 4 + 2] = 255;
    rgba[p * 4 + 3] = Math.max(0, Math.min(255, Math.round(((L - 150) / 60) * 255)));
  }
  const mono = await sharp(rgba, { raw: { width: monoSize, height: monoSize, channels: 4 } }).png().toBuffer();
  await transparent(1024).composite([{ input: mono, gravity: 'centre' }]).png().toFile(path.join(OUT, 'android-icon-monochrome.png'));

  // Скруглённый логотип на прозрачном фоне — заставка и favicon.
  const rounded = await sharp(icon1024).ensureAlpha().composite([{ input: roundedMask(1024), blend: 'dest-in' }]).png().toBuffer();
  await sharp(rounded).toFile(path.join(OUT, 'splash-icon.png'));
  await sharp(rounded).resize(48, 48, { kernel: 'lanczos3' }).png().toFile(path.join(OUT, 'favicon.png'));

  // ── Превью для проверки: iOS / Android круг / Android скруглённый квадрат / тематическая ──
  const fg = await sharp(path.join(OUT, 'android-icon-foreground.png')).toBuffer();
  const adaptive = await sharp(path.join(OUT, 'android-icon-background.png')).composite([{ input: fg }]).png().toBuffer();
  const vis = Math.round((1024 * 72) / 108);
  const off = Math.round((1024 - vis) / 2);
  const visible = await sharp(adaptive).extract({ left: off, top: off, width: vis, height: vis }).resize(300, 300).png().toBuffer();
  const tiles = [
    await sharp(icon1024).resize(300, 300).ensureAlpha().composite([{ input: roundedMask(300), blend: 'dest-in' }]).png().toBuffer(),
    await sharp(visible).ensureAlpha().composite([{ input: circleMask(300), blend: 'dest-in' }]).png().toBuffer(),
    await sharp(visible).ensureAlpha().composite([{ input: roundedMask(300, 0.3), blend: 'dest-in' }]).png().toBuffer(),
    await sharp(
      await sharp({ create: { width: 1024, height: 1024, channels: 4, background: '#2F4370' } })
        .composite([{ input: await sharp(path.join(OUT, 'android-icon-monochrome.png')).toBuffer() }])
        .png()
        .toBuffer(),
    )
      .extract({ left: off, top: off, width: vis, height: vis })
      .resize(300, 300)
      .ensureAlpha()
      .composite([{ input: circleMask(300), blend: 'dest-in' }])
      .png()
      .toBuffer(),
  ];
  await sharp({ create: { width: 1300, height: 360, channels: 4, background: '#E5E7EB' } })
    .composite(tiles.map((input, k) => ({ input, left: 20 + k * 320, top: 30 })))
    .png()
    .toFile(path.join(PREVIEW, 'preview.png'));
  console.log('android background', hex);
})();
