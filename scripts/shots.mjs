#!/usr/bin/env node
/**
 * 시각 검증 스크린샷: `npm run shots [-- 장면이름...]`
 * 결과: debug-shots/*.png (gitignore)
 *
 * - 대상 URL: SHOTS_URL(기본 http://localhost:3000). 응답이 없으면 `out/`(next build 결과)을
 *   내장 정적 서버로 띄워서 찍는다. 둘 다 없으면 안내 후 종료.
 * - 브라우저: CHROME_PATH → 설치된 Chrome(macOS/Linux/Windows 기본 경로) → playwright 내장 chromium 순.
 *   WebGL을 위해 GPU 플래그(--use-angle, --enable-gpu, --ignore-gpu-blocklist)를 켠다.
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'debug-shots');
const VIEWPORT = { width: 1280, height: 760 };

/** 장면 정의: 쿼리 + (선택) 페이지 준비 스크립트 */
const JEJU = 'lat=33.17&lon=126.25';
const HAEUNDAE = 'lat=35.12&lon=129.22';
const HAWAII = 'lat=21.01&lon=-157.90';
const SCENES = [
  { name: '1a-avatar-front', avatar: true, angle: Math.PI },
  { name: '1b-avatar-side', avatar: true, angle: Math.PI / 2 },
  { name: '1c-avatar-back', avatar: true, angle: 0 },
  { name: '1d-avatar-dive', avatar: true, angle: Math.PI * 0.75, stroke: 2 },
  { name: '1e-avatar-grid', avatar: true, angle: Math.PI * 0.85, grid: true },
  { name: '2-jeju-d8-up60', query: `${JEJU}&depth=8&pitch=60` },
  { name: '3-jeju-d8-level', query: `${JEJU}&depth=8&pitch=0&yaw=150` },
  { name: '4-jeju-bottom-down40', query: `${JEJU}&depth=bottom&pitch=-40` },
  { name: '5-okinawa-d30-level', query: 'lat=27.45&lon=126.47&depth=30&pitch=0' },
  // B-4 수면: 해운대 앞바다 수면 위(잔잔/보통/폭풍), 해를 등진 방향 + 해를 향한 반짝임
  // B-1 바다생물(물속 수평 시점): 제주 연안 / 몰디브 산호초 / 부산 앞바다 밤
  { name: '10-creatures-jeju', query: `${JEJU}&depth=6&pitch=-5&yaw=150`, time: 11 },
  { name: '10-creatures-maldives', query: 'lat=4.17&lon=73.51&depth=8&pitch=-5&yaw=60', time: 11 },
  { name: '10-creatures-busan-night', query: `${HAEUNDAE}&depth=10&pitch=-5&yaw=90`, time: 22 },
  { name: '6a-haeundae-calm', query: `${HAEUNDAE}&depth=0&pitch=-22&yaw=0`, weather: 'clear', time: 10 },
  { name: '6b-haeundae-normal', query: `${HAEUNDAE}&depth=0&pitch=-22&yaw=0`, weather: 'cloudy', time: 10 },
  { name: '6c-haeundae-storm', query: `${HAEUNDAE}&depth=0&pitch=-22&yaw=0`, weather: 'storm', time: 10 },
  { name: '6d-haeundae-glitter', query: `${HAEUNDAE}&depth=0&pitch=-22&yaw=180`, weather: 'clear', time: 10 },
  // 수면 품질: 하와이 오아후 남쪽 먼바다(21.01N 157.90W), 시점 3(수직·45°·수평선) × 날씨 3(맑음·거침·폭풍)
  ...['clear', 'cloudy', 'storm'].flatMap((w) =>
    [85, 45, 15].map((p) => ({
      name: `7-hawaii-${w === 'cloudy' ? 'rough' : w}-p${p}`,
      query: `${HAWAII}&depth=0&pitch=-${p}&yaw=30`,
      weather: w,
      time: 11,
    })),
  ),
  // 수면 진단 뷰(수직으로 내려다봄, 맑음)
  ...['wire', 'normal', 'lod', 'fresnel', 'height', 'foam'].map((v) => ({
    name: `8-water-${v}`,
    query: `${HAWAII}&depth=0&pitch=-85&yaw=30&water=${v}`,
    weather: 'clear',
    time: 11,
  })),
];
const AVATAR_SEED = 20261216;

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cands = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ];
  return cands.find((p) => fs.existsSync(p)); // 없으면 undefined → playwright 내장 chromium
}

async function reachable(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
    return r.ok;
  } catch {
    return false;
  }
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain' };

/** out/ 정적 서버(내장, 의존성 없음) */
function serveOut(port) {
  const dir = path.join(ROOT, 'out');
  if (!fs.existsSync(path.join(dir, 'index.html'))) return null;
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    let f = path.join(dir, u);
    if (!f.startsWith(dir)) return res.writeHead(403).end();
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f) && fs.existsSync(`${f}.html`)) f = `${f}.html`;
    if (!fs.existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] ?? 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

async function main() {
  const only = process.argv.slice(2);
  let base = process.env.SHOTS_URL ?? 'http://localhost:3000';
  let server = null;
  if (!(await reachable(base))) {
    server = await serveOut(4173);
    if (!server) {
      console.error(`${base}에 연결할 수 없고 out/도 없어요. \`npm run dev\` 또는 \`npm run build\` 후 다시 실행하세요.`);
      process.exit(1);
    }
    base = 'http://localhost:4173';
    console.log(`dev 서버가 없어 out/을 ${base}로 띄웠어요`);
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({
    executablePath: chromePath(),
    headless: true,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
  });
  const context = await browser.newContext({ viewport: VIEWPORT });
  // 도움말 자동 표시가 장면을 가리지 않게
  await context.addInitScript(() => localStorage.setItem('yuyeong.hintSeen', '1'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  for (const s of SCENES) {
    if (only.length && !only.some((o) => s.name.includes(o))) continue;
    if (s.avatar) {
      await page.goto(`${base}/?debug=1&scene=avatar&seed=${AVATAR_SEED}`, { waitUntil: 'load' });
      await page.waitForFunction(() => '__avatar' in window, null, { timeout: 30000 });
      await page.evaluate(
        ({ angle, stroke, grid }) => {
          const a = window.__avatar;
          a.setGrid(Boolean(grid));
          a.setStroke(stroke ?? 0);
          a.setAngle(angle);
        },
        { angle: s.angle, stroke: s.stroke, grid: s.grid },
      );
      await page.waitForTimeout(1500);
    } else {
      await page.goto(`${base}/?debug=1&autostart=1&time=${s.time ?? 12}&${s.query}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__yy?.useGame.getState().screen === 'playing', null, { timeout: 60000 });
      await page.evaluate((w) => window.__yy.useSettings.getState().set({ weather: w }), s.weather ?? 'clear');
      // 날씨는 천천히 바뀌므로 1.5초 뒤 목표값으로 바로 맞춘다
      await page.waitForTimeout(1500);
      await page.evaluate(() => Object.assign(window.__yy.weatherState.current, window.__yy.weatherState.target));
      // 타일·안개·카메라가 자리 잡을 시간
      await page.waitForTimeout(4500);
    }
    const file = path.join(OUT_DIR, `${s.name}.png`);
    await page.screenshot({ path: file });
    console.log('저장', path.relative(ROOT, file));
  }
  await browser.close();
  server?.close();
  if (errors.length) {
    console.log(`\n콘솔 오류 ${errors.length}건:`);
    for (const e of errors.slice(0, 20)) console.log(' -', e);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
