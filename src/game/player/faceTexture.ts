/**
 * 얼굴 텍스처: 머리 SphereGeometry의 UV(1024×512 전개)에 피부색 바탕 + 얼굴 요소를 그린 CanvasTexture.
 * (얼굴 조합 × 피부색 × 표정)마다 한 번만 그려 캐시한다(깜박임·표정 변경은 캐시된 머티리얼 교체).
 * 굵은 선의 귀여운 로우폴리 스타일. 표정: normal / blink(깜박임) / breath(수면 숨쉬기 "o") / happy(하트 이모트 웃는 눈).
 */
import { CanvasTexture, MeshStandardMaterial, SRGBColorSpace } from 'three';
import { faceKey, type EyeType, type Face, type MouthType } from './appearance';

export type Expression = 'normal' | 'blink' | 'breath' | 'happy';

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

/** 캔버스(1024×512, 구 UV 전개) 좌표: 정면(−Z)은 u = 0.75 → x = 768 */
export const FACE_TEX = { w: 1024, h: 512, cx: 768 } as const;
/** 구면 각도(라디안) → 캔버스 좌표. dPhi: 정면에서 좌우(+ = 캐릭터의 왼쪽→화면 오른쪽), theta: 정수리에서 아래로 */
export const faceUv = (dPhi: number, theta: number): [number, number] => [
  FACE_TEX.cx + (dPhi / (Math.PI * 2)) * FACE_TEX.w,
  (theta / Math.PI) * FACE_TEX.h,
];
/** 얼굴 요소 위치(라디안). 눈은 머리 높이의 가운데보다 살짝 위, 간격 넓게 */
export const FACE_LAYOUT = { eyeTheta: 1.5, eyePhi: 0.4, browTheta: 1.27, noseTheta: 1.74, mouthTheta: 1.93, blushTheta: 1.76, blushPhi: 0.62 } as const;

function drawFace(face: Face, skin: string, expr: Expression): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = FACE_TEX.w;
  c.height = FACE_TEX.h;
  const g = c.getContext('2d');
  if (!g) return c;
  // 머리 구 전체가 피부색(얼굴은 머리 표면 자체에 그린다)
  g.fillStyle = skin;
  g.fillRect(0, 0, FACE_TEX.w, FACE_TEX.h);
  // 구면 1라디안 = 163px. 예전 256px 데칼(150px/rad) 기준으로 그린 요소를 1.25배로
  const k = 1.25;
  const L = FACE_LAYOUT;
  const { eyes, mouth } = resolveExpression(face, expr);
  const at = (dPhi: number, theta: number, draw: () => void) => {
    const [x, y] = faceUv(dPhi, theta);
    g.save();
    g.translate(x, y);
    g.scale(k, k);
    draw();
    g.restore();
  };
  if (face.blush) {
    g.fillStyle = 'rgba(255, 140, 150, 0.45)';
    for (const s of [-1, 1]) at(s * L.blushPhi, L.blushTheta, () => {
      g.beginPath();
      g.ellipse(0, 0, 17, 11, 0, 0, Math.PI * 2);
      g.fill();
    });
  }
  for (const s of [-1, 1] as const) {
    at(s * L.eyePhi, L.eyeTheta, () => drawEye(g, 0, 0, eyes));
    at(s * L.eyePhi, L.browTheta, () => drawBrow(g, 0, 0, face.brows, s));
  }
  at(0, L.noseTheta, () => {
    line(g, 5);
    g.beginPath();
    g.moveTo(-3, -7);
    g.quadraticCurveTo(5, 3, -3, 8);
    g.stroke();
  });
  at(0, L.mouthTheta, () => drawMouth(g, 0, 0, mouth));
  return c;
}

/** (얼굴 조합, 피부, 표정)별 공유 머리 머티리얼(머리 구 자체에 입힌다) */
export function faceMaterial(face: Face, skin: string, expr: Expression, patch: (m: MeshStandardMaterial) => MeshStandardMaterial): MeshStandardMaterial {
  const key = faceKey(face, skin, expr);
  let m = cache.get(key);
  if (!m) {
    const tex = new CanvasTexture(drawFace(face, skin, expr));
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 8;
    m = patch(new MeshStandardMaterial({ map: tex, roughness: 0.6 }));
    cache.set(key, m);
  }
  return m;
}
