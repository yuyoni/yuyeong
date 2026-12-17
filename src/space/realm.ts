/**
 * 바다 ↔ 우주 전환(모듈 싱글톤 + zustand).
 * - launchToSpace: 지금 헤엄치던 바다 위(고도 launchAlt)로 올라가고, 태양 방향도 그 지점의 시각에 맞춘다.
 * - returnToEarth: 우주선 바로 아래 지점에서 가장 가까운 바다로 내려온다(상공이 육지면 가장 가까운 바다).
 * 전환은 페이드(RealmFade)로 가린다. 네트워크는 바다 장면이 언마운트될 때 끊기고, 돌아오면 다시 붙는다.
 */
import { net } from '@/src/net/NetClient';
import { spaceFlight, useRealm } from './flightState';
import { closeRabbitPhoto } from './moonRabbits/actions';
import { endRace } from './mars/actions';
import { closeBooth, endRhythm } from './rhythm/rhythmUi';
import { resolveLandingSpot } from '@/src/game/spawn';
import { engine, teleportOrigin } from '@/src/game/engine';
import { cameraState, requestCameraSnap } from '@/src/game/player/CameraRig';
import { player } from '@/src/game/player/playerState';
import { input } from '@/src/input/state';
import { debugState } from '@/src/lib/debug';
import { useGame } from '@/src/store/game';
import { useSettings } from '@/src/store/settings';
import type { Geo } from '@/src/world/geo';
import { createSample } from '@/src/world/WorldData';
import { SPACE, dirToGeo, geoToDir, marsCenter, moonCenter, positionAbove, rhythmCenter, sunDirectionAt, wakppuCenter } from './spaceMath';

export { useRealm, spaceFlight, type Realm } from './flightState';

const FADE_MS = 520;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const LAT_CLAMP = 77;

/** 바다로 돌아올 때 되돌릴 카메라 */
const saved = { yaw: 0, pitch: 0.18, dist: 7 };

/** 발사 직후 카메라: 우주선 뒤쪽 위에서 동쪽으로 휘어진 지평선을 내려다본다 */
function launchView(g: Geo): { yaw: number; pitch: number } {
  const lon = (g.lon * Math.PI) / 180;
  const d = geoToDir(g, { x: 0, y: 0, z: 0 });
  const ex = Math.cos(lon);
  const ez = -Math.sin(lon);
  // 카메라는 위(0.5) + 서쪽(0.8)에 둔다 → 시선은 동쪽 아래로
  const ox = d.x * 0.5 - ex * 0.8;
  const oy = d.y * 0.5;
  const oz = d.z * 0.5 - ez * 0.8;
  const len = Math.hypot(ox, oy, oz);
  return { yaw: Math.atan2(ox, oz), pitch: Math.asin(oy / len) };
}

/** 카메라를 우주선 뒤(달 반대편)에 두어 달을 정면으로 본다 */
function moonView(p: { x: number; y: number; z: number }, m: { x: number; y: number; z: number }): { yaw: number; pitch: number } {
  const dx = p.x - m.x;
  const dy = p.y - m.y;
  const dz = p.z - m.z;
  const l = Math.hypot(dx, dy, dz) || 1;
  // 살짝 위에서 내려다보게(지구 쪽이 아래로 깔린다)
  const pitch = Math.asin(Math.max(-1, Math.min(1, dy / l))) + 0.12;
  return { yaw: Math.atan2(dx, dz), pitch };
}

export function canLaunch(): boolean {
  return useGame.getState().screen === 'playing' && useRealm.getState().realm === 'ocean' && !spaceFlight.busy;
}

/** faceMoon: 바다 하늘의 달을 눌러 올라갈 때 카메라가 달을 바라보게 */
export async function launchToSpace(opts: { faceMoon?: boolean } = {}): Promise<void> {
  if (!canLaunch()) return;
  spaceFlight.busy = true;
  useRealm.setState({ fading: true });
  await sleep(FADE_MS);
  const geo: Geo = { lon: player.geo.lon, lat: Math.max(-LAT_CLAMP, Math.min(LAT_CLAMP, player.geo.lat)) };
  saved.yaw = input.yaw;
  saved.pitch = input.pitch;
  saved.dist = input.camDistTarget;
  const pos = positionAbove(geo, SPACE.launchAlt, { x: 0, y: 0, z: 0 });
  const f = spaceFlight;
  f.ctrl.reset(pos);
  sunDirectionAt(useSettings.getState().sky, new Date(), geo, debugState.timeOverride, f.sun);
  moonCenter(f.ctrl.moon);
  marsCenter(f.ctrl.mars);
  wakppuCenter(f.ctrl.wakppu);
  rhythmCenter(f.ctrl.rhythm);
  const view = opts.faceMoon ? moonView(pos, f.ctrl.moon) : launchView(geo);
  input.yaw = view.yaw;
  input.pitch = view.pitch;
  input.camDist = input.camDistTarget = 9;
  useRealm.setState({ realm: 'space' });
  net.setRealm('space');
  useGame.getState().pushToast({ title: '🚀 우주로 나왔어요', sub: '지구로 돌아가려면 R 키', key: 'launch', ttl: 4500 });
  await sleep(120);
  useRealm.setState({ fading: false });
  f.busy = false;
}

function landingLabel(g: Geo): string {
  const sample = createSample();
  engine.world.sample(g.lon, g.lat, sample);
  const info = engine.regions.info(sample.countryIndex, g.lon, g.lat);
  return info.a3 ? info.label : info.sea ? `🌊 ${info.sea}` : info.label;
}

export async function returnToEarth(): Promise<void> {
  const f = spaceFlight;
  if (useRealm.getState().realm !== 'space' || f.busy) return;
  f.busy = true;
  endRace();
  endRhythm();
  closeBooth();
  useRealm.setState({ fading: true });
  await sleep(FADE_MS);
  const p = f.ctrl.pos;
  const sub = dirToGeo(p.x, p.y, p.z, { lon: 0, lat: 0 });
  sub.lat = Math.max(-LAT_CLAMP, Math.min(LAT_CLAMP, sub.lat));
  let sea: Geo = { lon: player.geo.lon, lat: player.geo.lat };
  try {
    sea = (await resolveLandingSpot(sub)) ?? sea;
  } catch {
    /* 발사 지점으로 돌아간다 */
  }
  teleportOrigin(sea, player.pos);
  player.placeAt(sea);
  // SpaceScene and its camera own the render loop until the realm change is
  // committed. Requesting a snap before that commit can be consumed by the
  // space camera, leaving the ocean camera aimed at the old Earth orbit.
  input.yaw = saved.yaw;
  input.pitch = saved.pitch;
  input.camDist = input.camDistTarget = saved.dist;
  useRealm.setState({ realm: 'ocean' });
  // Let React replace SpaceScene with OceanScene before requesting the snap;
  // otherwise the space camera can consume it and leave the swimmer offscreen.
  await sleep(100);
  requestCameraSnap();
  cameraState.snap = true;
  net.setRealm('ocean');
  useGame.getState().pushToast({ title: `🌍 ${landingLabel(sea)}에 내려왔어요`, key: 'landing', ttl: 4500 });
  await sleep(120);
  useRealm.setState({ fading: false });
  f.busy = false;
}

/**
 * 메인 메뉴로 돌아가기(actions.returnToMenu) 등으로 플레이 화면을 벗어나면 우주 상태를 즉시 정리한다.
 * 시작 화면은 바다 장면 위에서 돌기 때문에 realm을 ocean으로 되돌리고, 사진·카메라도 원래대로.
 */
if (typeof window !== 'undefined') {
  useGame.subscribe(
    (g) => g.screen,
    (screen) => {
      if (screen === 'playing' || useRealm.getState().realm !== 'space') return;
      closeRabbitPhoto();
      endRace();
      endRhythm();
      closeBooth();
      input.yaw = saved.yaw;
      input.pitch = saved.pitch;
      input.camDist = input.camDistTarget = saved.dist;
      spaceFlight.busy = false;
      useRealm.setState({ realm: 'ocean', fading: false });
      net.setRealm('ocean');
    },
  );
}

/** 바다에서는 발사, 우주에서는 복귀(R 키/버튼 공용) */
export function toggleRealm(): void {
  if (useRealm.getState().realm === 'ocean') void launchToSpace();
  else void returnToEarth();
}
