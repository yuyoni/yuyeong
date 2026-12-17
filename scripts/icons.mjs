/**
 * 앱 아이콘 만들기: app/icon.svg(원본) → app/favicon.ico(16·32·48 PNG 묶음), app/apple-icon.png(180).
 * 실행: node scripts/icons.mjs (CHROME_PATH 환경변수로 크롬 경로를 바꿀 수 있다)
 * Next.js가 app/icon.svg·favicon.ico·apple-icon.png를 알아서 <link>로 넣는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const svg = fs.readFileSync(path.join(root, 'app/icon.svg'), 'utf8');
const url = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });

async function png(size, background = 'transparent') {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0;background:${background}"><img src="${url}" width="${size}" height="${size}" style="display:block"></body>`);
  await page.waitForTimeout(100);
  const buf = await page.screenshot({ omitBackground: background === 'transparent', clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
  return buf;
}

/** PNG 여러 장을 ICO 하나로(PNG 그대로 담는 형식: 요즘 브라우저·윈도우 모두 지원) */
function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + i * 16;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt8(0, e + 2);
    header.writeUInt8(0, e + 3);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((im) => im.data)]);
}

const sizes = [16, 32, 48];
const images = [];
for (const size of sizes) images.push({ size, data: await png(size) });
fs.writeFileSync(path.join(root, 'app/favicon.ico'), ico(images));
// 홈 화면 아이콘은 iOS가 모서리를 깎으므로 바탕을 채운 정사각형으로
fs.writeFileSync(path.join(root, 'app/apple-icon.png'), await png(180, '#031b2e'));
await browser.close();
console.log('app/favicon.ico (16·32·48), app/apple-icon.png (180)');
