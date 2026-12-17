'use client';
/**
 * 리듬 행성: 보랏빛 네온 행성(박자에 맞춰 무대에서 퍼지는 빛 고리), 지구 쪽 면 가운데 무대·스피커·리듬 머신,
 * 종합 1등(세 버전 최고점 합)이 있으면 행성 전체가 그 사람 사진으로 덮인다(지구 쪽 반구에 한 장 크게, 나머지는 바둑판).
 * 전광판 탑: 위 = 종합 1등, 아래 = 버전별(보통·어려움·매우 어려움) 1등 세 장.
 * 그 뒤에 아주 큰 전광판(1등 이름·점수 + 금메달 사진). 사진은 portrait.ts 장면을 렌더 타깃으로 찍어 띄운다
 * (외형 키·색·포즈만 있으면 누구 화면에서나 같은 사진).
 */
import { useEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  type Sprite,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
  type Texture,
  LinearMipmapLinearFilter,
} from 'three';
import { useFrame } from '@react-three/fiber';
import { engine } from '@/src/game/engine';
import { ORDER, registerSystem } from '@/src/game/systems';
import { useGame } from '@/src/store/game';
import { lookKey } from '@/src/game/player/appearance';
import { spaceFlight } from '../flightState';
import { SPACE, unitsToKm } from '../spaceMath';
import { bodySpot } from '../moonRabbits/rabbitState';
import { noise3Glsl } from '../shaders';
import { DIFFS, beatOf, type Difficulty } from './song';

const BEAT = beatOf(DIFFS[0].bpm);
import { createPortraitScene, type PortraitScene } from './portrait';
import { useRhythm, type Champion } from './rhythmStore';
import { STAGE, rhythmRt, startRhythm, useRhythmUi } from './rhythmUi';

/** 전광판: 자리 로컬(오른쪽 x, 위 y, 앞 z), 크기(u) */
/** 전광판 탑: 자리 로컬 z, 큰 판 크기, 기둥 높이, 아래 줄(버전별 세 장) 높이·중심·간격(u) */
const BOARD = { z: -16, w: 48, h: 25, pillar: 14, rowH: 8.5, rowY: 8.6, gap: 1.2 } as const;

const vert = /* glsl */ `
varying vec3 vN;
varying vec3 vW;
void main() {
  vN = normalize(position);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const planetFrag = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uFace;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uBeat;
uniform float uRadius;
uniform vec3 uCenter;
uniform sampler2D uPhoto;
uniform float uHasPhoto;
varying vec3 vN;
varying vec3 vW;
${noise3Glsl}
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uCamPos - vW);
  float m = fbm3d(n * 3.0);
  vec3 base = mix(vec3(0.05, 0.02, 0.12), vec3(0.16, 0.05, 0.28), m);
  // ── 1등 사진으로 덮기 ──
  // 지구에서 바라본 화면 축: 오른쪽 = Y × 면 방향, 위 = 면 방향 × 오른쪽(사진이 똑바로 선다)
  vec3 fc = normalize(uFace);
  vec3 sr = normalize(vec3(fc.z, 0.0, -fc.x));
  vec3 su = cross(fc, sr);
  float cosA = dot(n, fc);
  if (uHasPhoto > 0.5) {
    vec3 photo;
    // 지구 쪽(약 70° 안): 한 장을 크게(정사영, 사각형이 원 안에 꽉 차게)
    vec2 q = vec2(dot(n, sr), dot(n, su)) / (0.94 * 0.70710678);
    vec2 uvBig = q * 0.5 + 0.5;
    float big = step(0.34, cosA) * step(0.0, uvBig.x) * step(uvBig.x, 1.0) * step(0.0, uvBig.y) * step(uvBig.y, 1.0);
    // 나머지: 위경도 칸마다 한 장씩(바둑판)
    float angB = acos(clamp(cosA, -1.0, 1.0));
    float azB = atan(dot(n, su), dot(n, sr));
    vec2 cellUv = fract(vec2(azB * 12.0 / 6.2832, -angB * 9.0 / 3.1416));
    photo = big > 0.5 ? texture2D(uPhoto, uvBig).rgb : texture2D(uPhoto, cellUv).rgb;
    // 사진 테두리(바둑판 칸 사이 어두운 선)
    vec2 e = min(cellUv, 1.0 - cellUv);
    float frameLine = big > 0.5 ? 0.0 : 1.0 - smoothstep(0.0, 0.04, min(e.x, e.y));
    photo *= 1.0 - frameLine * 0.8;
    base = photo * 0.8;
  }
  // 위경도 네온 격자(무대 쪽이 기준)
  vec3 f = normalize(uFace);
  vec3 t1 = normalize(cross(f, abs(f.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 t2 = cross(f, t1);
  float ang = acos(clamp(dot(n, f), -1.0, 1.0));
  float az = atan(dot(n, t2), dot(n, t1));
  // 칸 경계(fract가 0·1 근처)만 선으로
  float gridA = smoothstep(0.94, 0.985, abs(fract(ang * 18.0 / 3.1416) - 0.5) * 2.0);
  float gridB = smoothstep(0.94, 0.985, abs(fract(az * 24.0 / 6.2832) - 0.5) * 2.0);
  float grid = max(gridA, gridB) * 0.5;
  // 박자마다 무대에서 퍼지는 빛 고리
  float d = ang * uRadius;
  float ring = 0.0;
  for (int k = 0; k < 3; k++) {
    float age = fract(uBeat) + float(k);
    float r = age * 70.0;
    ring += exp(-pow((d - r) / 2.2, 2.0)) * (1.0 - age / 3.0);
  }
  vec3 neon = mix(vec3(0.6, 0.25, 1.0), vec3(0.2, 0.9, 1.0), 0.5 + 0.5 * sin(az * 3.0 + uTime * 0.4));
  float ndl = max(dot(n, uSunDir), 0.0);
  // 사진은 그늘에서도 보이게(전광판처럼 스스로 빛난다), 네온 격자는 사진 위에선 옅게
  float lit = uHasPhoto > 0.5 ? 0.75 + ndl * 0.35 : 0.35 + ndl * 0.9;
  float gk = uHasPhoto > 0.5 ? 0.25 : 1.0;
  vec3 col = base * lit + neon * grid * gk * (0.35 + 0.65 * exp(-d / 120.0)) + neon * ring * (uHasPhoto > 0.5 ? 0.45 : 0.9);
  // 무대 둘레 은은한 빛
  col += vec3(0.5, 0.2, 0.8) * exp(-d / 25.0) * 0.12;
  // 가장자리 빛: 멀리서만(표면 가까이선 시선이 늘 비스듬해서 하얗게 뜬다)
  float far = smoothstep(1.3, 2.5, length(uCamPos - uCenter) / uRadius);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  col += vec3(0.55, 0.3, 1.0) * rim * 0.6 * far;
  gl_FragColor = vec4(col, 1.0);
}`;

const floorVert = /* glsl */ `
varying vec3 vP;
void main() {
  vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const floorFrag = /* glsl */ `
uniform float uBeat;
varying vec3 vP;
void main() {
  // 원형 댄스 무대: 1.5u 바둑판 타일이 박자마다 번갈아 빛난다
  vec2 q = vP.xz / 1.5;
  vec2 cell = floor(q);
  float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
  float on = step(0.5, fract(h + floor(uBeat) * 0.37));
  vec3 a = vec3(1.0, 0.35, 0.75);
  vec3 b = vec3(0.3, 0.85, 1.0);
  vec3 c = mix(a, b, h);
  float edge = step(0.92, max(abs(fract(q.x) - 0.5), abs(fract(q.y) - 0.5)) * 2.0);
  float pulse = 1.0 - fract(uBeat);
  vec3 col = mix(vec3(0.04, 0.02, 0.08), c * (0.5 + pulse * 0.9), on) + vec3(edge * 0.15);
  gl_FragColor = vec4(col, 1.0);
}`;


const FONT = 'Pretendard, "Apple SD Gothic Neo", sans-serif';

function ledBackground(g: CanvasRenderingContext2D, w: number, h: number, top: string, bottom: string): void {
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.04)';
  for (let y = 8; y < h; y += 16) for (let x = 8; x < w; x += 16) g.fillRect(x, y, 4, 4);
}

/** 글자를 주어진 폭 안에 맞춰 쓴다(넘치면 글자 크기를 줄인다) */
function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, size: number, weight = 900): void {
  let fs = size;
  g.font = `${weight} ${fs}px ${FONT}`;
  while (g.measureText(text).width > maxW && fs > size * 0.4) {
    fs -= 4;
    g.font = `${weight} ${fs}px ${FONT}`;
  }
  g.fillText(text, x, y);
}

/** 큰 전광판 오른쪽 글자: 종합 1등(세 버전 최고점 합) */
function drawMainText(c: HTMLCanvasElement, champ: Champion | null, myTotal: number): void {
  const g = c.getContext('2d');
  if (!g) return;
  ledBackground(g, 1024, 1024, '#1a0b3a', '#2b0f55');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffd27a';
  fitText(g, '🏆 리듬 행성 종합 1등', 512, 140, 940, 88);
  g.fillStyle = 'rgba(230,247,249,0.6)';
  fitText(g, '보통 + 어려움 + 매우 어려움 최고점 합', 512, 230, 940, 46, 700);
  if (champ) {
    g.shadowColor = '#ff5fa2';
    g.shadowBlur = 40;
    g.fillStyle = '#ffffff';
    fitText(g, champ.name, 512, 440, 920, 180);
    g.shadowBlur = 0;
    g.fillStyle = '#7fe0ff';
    fitText(g, `${champ.score.toLocaleString('ko-KR')}점`, 512, 650, 920, 140);
  } else {
    g.fillStyle = '#ffffff';
    fitText(g, '1등에 도전하세요!', 512, 470, 920, 110);
  }
  g.fillStyle = 'rgba(230,247,249,0.8)';
  fitText(g, '무대에서 F · D F J K 리듬 게임', 512, 840, 940, 58, 700);
  g.fillStyle = 'rgba(230,247,249,0.55)';
  fitText(g, `내 합계 ${myTotal.toLocaleString('ko-KR')}점`, 512, 930, 940, 48, 600);
}

/** 버전별 작은 전광판 글자 */
function drawDiffText(c: HTMLCanvasElement, d: Difficulty, champ: Champion | null, myBest: number): void {
  const g = c.getContext('2d');
  if (!g) return;
  const W = c.width;
  const H = c.height;
  ledBackground(g, W, H, '#140a2e', '#22104a');
  g.fillStyle = d.color;
  g.fillRect(0, 0, W, 14);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = d.color;
  fitText(g, `${d.emoji} ${d.name} 1등`, W / 2, 110, W - 40, 76);
  if (champ) {
    g.fillStyle = '#ffffff';
    g.shadowColor = d.color;
    g.shadowBlur = 24;
    fitText(g, champ.name, W / 2, 330, W - 40, 110);
    g.shadowBlur = 0;
    g.fillStyle = '#7fe0ff';
    fitText(g, `${champ.score.toLocaleString('ko-KR')}점`, W / 2, 500, W - 40, 92);
  } else {
    g.fillStyle = 'rgba(255,255,255,0.85)';
    fitText(g, '도전자 대기 중', W / 2, 400, W - 40, 70);
  }
  g.fillStyle = 'rgba(230,247,249,0.55)';
  fitText(g, `내 최고 ${myBest.toLocaleString('ko-KR')}`, W / 2, 700, W - 40, 48, 600);
}

function beaconCanvas(name: string | null): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 160;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.roundRect(16, 12, 608, 100, 50);
    g.fill();
    g.beginPath();
    g.moveTo(300, 110);
    g.lineTo(320, 150);
    g.lineTo(340, 110);
    g.fill();
    g.fillStyle = '#7a3cc8';
    g.font = `800 42px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(name ? `🎵 리듬 행성 · 종합 1등 ${name}` : '🎵 리듬 행성 · 1등에 도전!', 320, 64);
  }
  return c;
}

const neonMat = (c: string) => new MeshBasicMaterial({ color: c, toneMapped: false });

/** 전광판 한 장: 사진(렌더 타깃) + 글자(캔버스) */
interface Panel {
  photo: Mesh;
  rt: WebGLRenderTarget;
  txtC: HTMLCanvasElement;
  txtTex: CanvasTexture;
  P: PortraitRt;
}
type Shown = Champion | null;

interface PortraitRt {
  key: string;
  ps: PortraitScene | null;
  frames: number;
}

/**
 * 전광판 한 장 만들기(그룹 로컬): w×h, 왼쪽 정사각형 사진 + 오른쪽 글자. 틀·네온 테두리 포함.
 * mip: 멀리서도 보이는 사진(행성 얼굴)이면 밉맵
 */
function makePanel(parent: Group, x: number, y: number, z: number, w: number, h: number, glowColor: string, txtW: number, txtH: number, metal: MeshStandardMaterial, mip: boolean): Panel {
  const frame = new Mesh(new BoxGeometry(w + 1.2, h + 1.2, 0.8), metal);
  frame.position.set(x, y, z - 0.5);
  parent.add(frame);
  const glow = new Mesh(new PlaneGeometry(w + 0.8, h + 0.8), neonMat(glowColor));
  glow.position.set(x, y, z - 0.08);
  parent.add(glow);
  const rt = mip ? new WebGLRenderTarget(512, 512, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter }) : new WebGLRenderTarget(384, 384);
  const ph = h - 0.6;
  const photo = new Mesh(new PlaneGeometry(ph, ph), new MeshBasicMaterial({ map: rt.texture, toneMapped: false }));
  photo.position.set(x - w / 2 + ph / 2 + 0.3, y, z);
  parent.add(photo);
  const txtC = document.createElement('canvas');
  txtC.width = txtW;
  txtC.height = txtH;
  const txtTex = new CanvasTexture(txtC);
  txtTex.colorSpace = SRGBColorSpace;
  const tw = w - ph - 0.9;
  const txt = new Mesh(new PlaneGeometry(tw, ph), new MeshBasicMaterial({ map: txtTex, toneMapped: false }));
  txt.position.set(x + w / 2 - tw / 2 - 0.3, y, z);
  parent.add(txt);
  return { photo, rt, txtC, txtTex, P: { key: '', ps: null, frames: 0 } };
}

/** 1등·포즈가 바뀌면 사진 장면을 다시 만들어 몇 프레임 렌더 타깃에 찍는다. 바뀌었으면 true */
function renderPortrait(gl: WebGLRenderer, b: Panel, shown: Shown): boolean {
  const P = b.P;
  const key = shown ? `${shown.ap}|${shown.color}|${shown.pose}` : 'none';
  let changed = false;
  if (key !== P.key) {
    P.key = key;
    P.ps?.dispose();
    P.ps = shown ? createPortraitScene(shown.ap, shown.color) : null;
    P.frames = 3;
    b.photo.visible = !!shown;
    changed = true;
  }
  if (P.frames <= 0 || !P.ps) return changed;
  P.frames--;
  P.ps.pose(shown?.pose ?? 0, 1.2);
  const prev = gl.getRenderTarget();
  gl.setRenderTarget(b.rt);
  gl.clear();
  gl.render(P.ps.scene, P.ps.camera);
  gl.setRenderTarget(prev);
  return changed;
}

function redraw(main: Panel, diffs: Panel[], bc: { c: HTMLCanvasElement; tex: CanvasTexture }, total: Shown, champs: Shown[], best: number[]): void {
  drawMainText(main.txtC, total, best.reduce((a, x) => a + x, 0));
  main.txtTex.needsUpdate = true;
  diffs.forEach((p, i) => {
    drawDiffText(p.txtC, DIFFS[i], champs[i], best[i]);
    p.txtTex.needsUpdate = true;
  });
  const g = bc.c.getContext('2d');
  if (g) {
    g.clearRect(0, 0, bc.c.width, bc.c.height);
    g.drawImage(beaconCanvas(total?.name ?? null), 0, 0);
    bc.tex.needsUpdate = true;
  }
}

function renderAll(gl: WebGLRenderer, main: Panel, diffs: Panel[], planetMat: ShaderMaterial, total: Shown, champs: Shown[]): void {
  if (renderPortrait(gl, main, total)) planetMat.uniforms.uHasPhoto.value = total ? 1 : 0;
  diffs.forEach((p, i) => renderPortrait(gl, p, champs[i]));
}

export function RhythmPlanet() {
  const group = useRef<Group>(null);
  const beacon = useRef<Sprite>(null);
  const champ = useRhythm((s) => s.champ);
  const totalChamp = useRhythm((s) => s.total);
  const myBest = useRhythm((s) => s.best);
  const myPose = useRhythm((s) => s.pose);
  const profile = useGame((s) => s.profile);

  // 1등 표시값(내가 1등이면 지금 프로필·포즈)
  const live = useMemo(() => {
    const me = (c: Champion | null): Shown => (c && c.who === 'me' ? { ...c, name: profile.name, ap: lookKey(profile.look), color: profile.color, pose: myPose } : c);
    return { total: me(totalChamp), champs: champ.map(me) };
  }, [champ, totalChamp, profile, myPose]);

  const built = useMemo(() => {
    const planetMat = new ShaderMaterial({
      uniforms: {
        uSunDir: { value: new Vector3(0, 0, 1) },
        uFace: { value: new Vector3(0, 1, 0) },
        uCamPos: { value: new Vector3() },
        uTime: { value: 0 },
        uBeat: { value: 0 },
        uRadius: { value: SPACE.rhythmR },
        uCenter: { value: new Vector3() },
        uPhoto: { value: null as Texture | null },
        uHasPhoto: { value: 0 },
      },
      vertexShader: vert,
      fragmentShader: planetFrag,
    });
    const planet = new Mesh(new SphereGeometry(SPACE.rhythmR, 128, 96), planetMat);
    planet.frustumCulled = false;
    // 무대(자리 로컬 그룹)
    const stage = new Group();
    const floorMat = new ShaderMaterial({ uniforms: { uBeat: planetMat.uniforms.uBeat }, vertexShader: floorVert, fragmentShader: floorFrag });
    const floor = new Mesh(new CylinderGeometry(9, 9.4, 0.5, 48), floorMat);
    floor.position.y = 0.1;
    stage.add(floor);
    const rimMat = neonMat('#ff5fa2');
    const rim = new Mesh(new CylinderGeometry(9.45, 9.45, 0.12, 48, 1, true), rimMat);
    rim.position.y = 0.36;
    stage.add(rim);
    // 스피커 두 탑
    const cab = new MeshStandardMaterial({ color: '#16121f', roughness: 0.6 });
    const cone = new MeshStandardMaterial({ color: '#3a3448', roughness: 0.4, metalness: 0.3 });
    const speakers: Group[] = [];
    for (const s of [-1, 1]) {
      const sp = new Group();
      sp.position.set(s * 12, 0, -4);
      const box = new Mesh(new BoxGeometry(3.2, 7, 2.4), cab);
      box.position.y = 3.5;
      sp.add(box);
      for (const [y, r] of [
        [5.2, 0.9],
        [2.2, 1.25],
      ] as const) {
        const c = new Mesh(new CylinderGeometry(r, r * 0.6, 0.3, 24).rotateX(Math.PI / 2), cone);
        c.position.set(0, y, 1.25);
        sp.add(c);
        const ring = new Mesh(new CylinderGeometry(r + 0.08, r + 0.08, 0.08, 24, 1, true).rotateX(Math.PI / 2), neonMat(s < 0 ? '#5fd4d6' : '#9b6bff'));
        ring.position.set(0, y, 1.3);
        sp.add(ring);
      }
      stage.add(sp);
      speakers.push(sp);
    }
    // 리듬 머신(오락기)
    const arcade = new Group();
    arcade.position.set(0, 0, -5);
    const body = new Mesh(new BoxGeometry(2.4, 3.4, 1.6), new MeshStandardMaterial({ color: '#2b1b4a', roughness: 0.5 }));
    body.position.y = 1.7;
    arcade.add(body);
    const scr = new Mesh(new PlaneGeometry(1.9, 1.3), neonMat('#7fe0ff'));
    scr.position.set(0, 2.5, 0.81);
    arcade.add(scr);
    for (let i = 0; i < 4; i++) {
      const b = new Mesh(new CylinderGeometry(0.16, 0.16, 0.1, 16), neonMat(['#ff5fa2', '#ffd27a', '#5fd4d6', '#9b6bff'][i]));
      b.position.set(-0.6 + i * 0.4, 1.45, 0.75);
      arcade.add(b);
    }
    stage.add(arcade);
    // 전광판 탑: 기둥 두 개, 위 = 종합 1등(큰 판), 아래 = 버전별 1등 세 장
    const board = new Group();
    board.position.set(0, 0, BOARD.z);
    const metal = new MeshStandardMaterial({ color: '#2a2633', roughness: 0.4, metalness: 0.6 });
    for (const s of [-1, 1]) {
      const p = new Mesh(new BoxGeometry(1.6, BOARD.pillar, 1.6), metal);
      p.position.set(s * BOARD.w * 0.36, BOARD.pillar / 2, -1.2);
      board.add(p);
    }
    const main = makePanel(board, 0, BOARD.pillar + BOARD.h / 2, 0, BOARD.w, BOARD.h, '#ff5fa2', 1024, 1024, metal, true);
    planetMat.uniforms.uPhoto.value = main.rt.texture;
    const pw = (BOARD.w - 2 * BOARD.gap) / 3;
    const diffs = DIFFS.map((d, i) => makePanel(board, -BOARD.w / 2 + pw / 2 + i * (pw + BOARD.gap), BOARD.rowY, 0.4, pw, BOARD.rowH, d.color, 640, 800, metal, false));
    stage.add(board);
    const bcC = beaconCanvas(null);
    const bcTex = new CanvasTexture(bcC);
    bcTex.colorSpace = SRGBColorSpace;
    return { planet, planetMat, stage, speakers, main, diffs, bc: { c: bcC, tex: bcTex } };
  }, []);

  useEffect(
    () => () => {
      for (const p of [built.main, ...built.diffs]) {
        p.rt.dispose();
        p.txtTex.dispose();
        p.P.ps?.dispose();
      }
      built.bc.tex.dispose();
    },
    [built],
  );

  // 글자·표지 다시 그리기
  useEffect(() => redraw(built.main, built.diffs, built.bc, live.total, live.champs, myBest), [built, live, myBest]);

  // 사진(렌더 타깃): 1등·포즈가 바뀌면 다시 찍는다
  useFrame(({ gl }) => renderAll(gl, built.main, built.diffs, built.planetMat, live.total, live.champs));

  useEffect(() => {
    const { planet, planetMat, speakers } = built;
    const U = planetMat.uniforms;
    const basis = new Matrix4();
    const ax = [new Vector3(), new Vector3(), new Vector3()];
    let acc = 1;
    const offCam = registerSystem(ORDER.camera + 0.4, (_dt, state) => {
      state.camera.getWorldPosition(U.uCamPos.value as Vector3);
    });
    const off = registerSystem(ORDER.player - 0.5, (dt) => {
      const c = spaceFlight.ctrl.rhythm;
      planet.position.set(c.x, c.y, c.z);
      (U.uCenter.value as Vector3).set(c.x, c.y, c.z);
      const s = bodySpot(c, SPACE.rhythmR, rhythmRt.spot);
      const gr = group.current;
      if (gr) {
        gr.position.set(s.p.x, s.p.y, s.p.z);
        basis.makeBasis(ax[0].set(s.right.x, s.right.y, s.right.z), ax[1].set(s.up.x, s.up.y, s.up.z), ax[2].set(s.fwd.x, s.fwd.y, s.fwd.z));
        gr.quaternion.setFromRotationMatrix(basis);
      }
      (U.uFace.value as Vector3).set(s.up.x, s.up.y, s.up.z);
      const sun = spaceFlight.sun;
      (U.uSunDir.value as Vector3).set(sun.x, sun.y, sun.z);
      U.uTime.value = engine.time;
      U.uBeat.value = engine.time / BEAT;
      // 스피커가 박자에 둥둥
      const kick = Math.exp(-((engine.time / BEAT) % 1) * 6);
      for (const sp of speakers) sp.scale.setScalar(1 + kick * 0.04);
      acc += dt;
      if (acc < 0.2) return;
      acc = 0;
      const me = spaceFlight.ctrl.pos;
      const d = Math.hypot(me.x - s.p.x, me.y - s.p.y, me.z - s.p.z);
      const near = d < STAGE.nearDist;
      const b = beacon.current;
      if (b) {
        b.visible = d > 70;
        const k = d > 2500 ? 0.3 : 0.36;
        b.scale.set(k, k * (160 / 640), 1);
      }
      const km = Math.round(unitsToKm(Math.max(0, d - STAGE.nearDist)));
      const st = useRhythmUi.getState();
      if (st.near !== near || st.km !== km) useRhythmUi.setState({ near, km });
      if (d < STAGE.noticeDist && !rhythmRt.noticed) {
        rhythmRt.noticed = true;
        const ch = useRhythm.getState().total;
        useGame.getState().pushToast({ title: '🎵 리듬 행성이에요!', sub: ch ? `종합 1등 ${ch.who === 'me' ? '나' : ch.name} · ${ch.score.toLocaleString('ko-KR')}점 · 무대에서 F로 도전(보통·어려움·매우 어려움)` : '무대에서 F로 리듬 게임 · 1등은 전광판에', key: 'rhythm', ttl: 5500 });
      }
    });
    return () => {
      off();
      offCam();
    };
  }, [built]);

  return (
    <>
      <primitive object={built.planet} />
      <group ref={group}>
        <primitive object={built.stage} />
        <sprite ref={beacon} position={[0, BOARD.pillar + BOARD.h + 6, BOARD.z]} renderOrder={4} frustumCulled={false} center={[0.5, 0]}>
          <spriteMaterial map={built.bc.tex} sizeAttenuation={false} transparent depthWrite={false} depthTest={false} toneMapped={false} />
        </sprite>
        <pointLight position={[0, 8, 4]} intensity={30} distance={40} decay={1.4} color="#d8b8ff" />
        <pointLight position={[0, BOARD.pillar + BOARD.h / 2, BOARD.z + 10]} intensity={40} distance={50} decay={1.4} color="#ffffff" />
        {/* 리듬 머신을 클릭해도 시작 */}
        <mesh
          position={[0, 1.7, -5]}
          onClick={(e) => {
            e.stopPropagation();
            startRhythm();
          }}
        >
          <boxGeometry args={[2.6, 3.6, 1.8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
    </>
  );
}
