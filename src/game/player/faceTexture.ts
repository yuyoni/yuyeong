/**
 * 얼굴 데칼: 256px CanvasTexture를 (얼굴 조합 × 피부색 × 표정)마다 한 번만 그려 캐시한다.
 * 굵은 선의 귀여운 로우폴리 스타일. 표정: normal / blink(깜박임) / breath(수면 숨쉬기 "o") / happy(하트 이모트 웃는 눈).
 */
import { CanvasTexture, MeshStandardMaterial, SRGBColorSpace } from 'three';
import { faceKey, type EyeType, type Face, type MouthType } from './appearance';

export type Expression = 'normal' | 'blink' | 'breath' | 'happy';

const SIZE = 256;
const INK = '#2A1A14';

const cache = new Map<string, MeshStandardMaterial>();

function line(g: CanvasRenderingContext2D, w: number) {
  g.lineWidth = w;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = INK;
}

function drawEye(g: CanvasRenderingContext2D, x: number, y: number, kind: EyeType | 'closed' | 'happy') {
  g.save();
  g.translate(x, y);
  g.fillStyle = INK;
  switch (kind) {
    case 'round':
      g.beginPath();
      g.ellipse(0, 0, 12, 15, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#FFFFFF';
      g.beginPath();
      g.arc(-4, -6, 4.5, 0, Math.PI * 2);
      g.fill();
      break;
    case 'sparkle':
      g.beginPath();
      g.ellipse(0, 0, 14, 17, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#FFFFFF';
      g.beginPath();
      g.arc(-5, -7, 5.5, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.arc(5, 6, 2.8, 0, Math.PI * 2);
      g.fill();
      break;
    case 'sleepy':
      line(g, 7);
      g.beginPath();
      g.moveTo(-13, -2);
      g.quadraticCurveTo(0, 8, 13, -2);
      g.stroke();
      g.beginPath();
      g.ellipse(0, 3, 9, 5, 0, 0, Math.PI);
      g.fill();
      break;
    case 'smile':
    case 'happy':
      // ^ 모양 웃는 눈
      line(g, 8);
      g.beginPath();
      g.moveTo(-13, 6);
      g.quadraticCurveTo(0, -14, 13, 6);
      g.stroke();
      break;
    case 'closed':
      line(g, 7);
      g.beginPath();
      g.moveTo(-13, 2);
      g.quadraticCurveTo(0, 9, 13, 2);
      g.stroke();
      break;
  }
  g.restore();
}

function drawBrow(g: CanvasRenderingContext2D, x: number, y: number, kind: Face['brows'], side: -1 | 1) {
  line(g, 6);
  g.beginPath();
  if (kind === 'soft') {
    g.moveTo(x - 13, y + 2);
    g.quadraticCurveTo(x, y - 5, x + 13, y + 2);
  } else if (kind === 'arched') {
    g.moveTo(x - 13 * side, y + 4);
    g.quadraticCurveTo(x - 2 * side, y - 9, x + 13 * side, y - 1);
  } else {
    g.moveTo(x - 12, y);
    g.lineTo(x + 12, y);
  }
  g.stroke();
}

function drawMouth(g: CanvasRenderingContext2D, x: number, y: number, kind: MouthType) {
  switch (kind) {
    case 'smile':
      line(g, 7);
      g.beginPath();
      g.moveTo(x - 16, y - 3);
      g.quadraticCurveTo(x, y + 14, x + 16, y - 3);
      g.stroke();
      break;
    case 'grin':
      g.fillStyle = INK;
      g.beginPath();
      g.moveTo(x - 20, y - 6);
      g.quadraticCurveTo(x, y + 26, x + 20, y - 6);
      g.closePath();
      g.fill();
      g.fillStyle = '#E86A6A';
      g.beginPath();
      g.ellipse(x, y + 8, 8, 4.5, 0, 0, Math.PI * 2);
      g.fill();
      break;
    case 'o':
      g.fillStyle = INK;
      g.beginPath();
      g.ellipse(x, y + 2, 8, 10, 0, 0, Math.PI * 2);
      g.fill();
      break;
    case 'flat':
      line(g, 7);
      g.beginPath();
      g.moveTo(x - 12, y + 2);
      g.lineTo(x + 12, y + 2);
      g.stroke();
      break;
  }
}

/** 순수 결정: 표정이 바꾸는 눈/입 */
export function resolveExpression(f: Face, expr: Expression): { eyes: EyeType | 'closed' | 'happy'; mouth: MouthType } {
  if (expr === 'blink') return { eyes: 'closed', mouth: f.mouth };
  if (expr === 'breath') return { eyes: f.eyes, mouth: 'o' };
  if (expr === 'happy') return { eyes: 'happy', mouth: f.mouth === 'flat' ? 'smile' : f.mouth };
  return { eyes: f.eyes, mouth: f.mouth };
}

function drawFace(face: Face, skin: string, expr: Expression): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = SIZE;
  c.height = SIZE;
  const g = c.getContext('2d');
  if (!g) return c;
  // 바탕은 피부색(가장자리는 투명하게 페이드해서 머리 구와 자연스럽게)
  const grad = g.createRadialGradient(SIZE / 2, SIZE / 2, SIZE * 0.36, SIZE / 2, SIZE / 2, SIZE * 0.5);
  grad.addColorStop(0, skin);
  grad.addColorStop(1, `${skin}00`);
  g.fillStyle = grad;
  g.fillRect(0, 0, SIZE, SIZE);

  const { eyes, mouth } = resolveExpression(face, expr);
  const ey = 118;
  const ex = 52;
  drawEye(g, SIZE / 2 - ex, ey, eyes);
  drawEye(g, SIZE / 2 + ex, ey, eyes);
  drawBrow(g, SIZE / 2 - ex, ey - 32, face.brows, -1);
  drawBrow(g, SIZE / 2 + ex, ey - 32, face.brows, 1);
  // 작은 코
  line(g, 5);
  g.beginPath();
  g.moveTo(SIZE / 2 - 3, 140);
  g.quadraticCurveTo(SIZE / 2 + 5, 150, SIZE / 2 - 3, 155);
  g.stroke();
  if (face.blush) {
    g.fillStyle = 'rgba(255, 120, 120, 0.35)';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(SIZE / 2 + s * 72, 152, 17, 10, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  drawMouth(g, SIZE / 2, 180, mouth);
  return c;
}

/** (얼굴 조합, 피부, 표정)별 공유 머티리얼 */
export function faceMaterial(face: Face, skin: string, expr: Expression, patch: (m: MeshStandardMaterial) => MeshStandardMaterial): MeshStandardMaterial {
  const key = faceKey(face, skin, expr);
  let m = cache.get(key);
  if (!m) {
    const tex = new CanvasTexture(drawFace(face, skin, expr));
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 4;
    m = patch(new MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.02, roughness: 0.7, depthWrite: false }));
    cache.set(key, m);
  }
  return m;
}
