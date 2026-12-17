/**
 * 수영모 앞 로고(보상 아이템). 이미지 파일 없이 캔버스로 그린 텍스처를 수영모 앞쪽 구면 조각에 입힌다.
 * 구면 조각은 수영모보다 아주 조금 크게(1.012배) 만들어 겹침 깜박임이 없게 한다.
 */
import { CanvasTexture, SphereGeometry, SRGBColorSpace } from 'three';
import type { CapLogo } from './appearance';

/** 로고 중심 고도(머리 중심 기준 앞쪽 위, 도)와 크기(도). 수영모 앞 테두리가 약 21° */
export const LOGO_PATCH = { elev: 38, height: 32, width: 52 } as const;

const RAD = Math.PI / 180;

/**
 * 테슬라 "T" 모양(위쪽 둥근 띠 + 아래로 좁아지는 기둥). 빨강 + 흰 테두리라 어떤 수영모 색에서도 보인다.
 * 좌표는 256×256 캔버스 기준.
 */
export function drawTeslaLogo(g: CanvasRenderingContext2D, size = 256): void {
  const k = size / 256;
  g.save();
  g.scale(k, k);
  g.clearRect(0, 0, 256, 256);
  const shape = () => {
    g.beginPath();
    // 위 띠(살짝 아래로 휜 활 모양)
    g.moveTo(16, 56);
    g.quadraticCurveTo(128, 10, 240, 56);
    g.lineTo(228, 84);
    g.quadraticCurveTo(190, 62, 150, 60);
    // 기둥 오른쪽 → 아래 끝 → 왼쪽
    g.lineTo(150, 74);
    g.lineTo(142, 236);
    g.lineTo(114, 236);
    g.lineTo(106, 74);
    g.lineTo(106, 60);
    g.quadraticCurveTo(66, 62, 28, 84);
    g.closePath();
  };
  // 기둥 위의 작은 날개(어깨)
  const shoulders = () => {
    g.beginPath();
    g.moveTo(92, 86);
    g.quadraticCurveTo(128, 74, 164, 86);
    g.lineTo(150, 100);
    g.quadraticCurveTo(128, 94, 106, 100);
    g.closePath();
  };
  g.lineJoin = 'round';
  g.strokeStyle = '#ffffff';
  g.lineWidth = 16;
  shape();
  g.stroke();
  shoulders();
  g.stroke();
  g.fillStyle = '#E31937';
  shape();
  g.fill();
  shoulders();
  g.fill();
  g.restore();
}

const texCache = new Map<CapLogo, CanvasTexture>();

/** 로고 텍스처(종류별 1장 공유). DOM이 없으면(테스트) null */
export function capLogoTexture(kind: CapLogo): CanvasTexture | null {
  const hit = texCache.get(kind);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (!g) return null;
  if (kind === 'tesla') drawTeslaLogo(g);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(kind, t);
  return t;
}

/**
 * 머리 중심 기준 앞(−Z) 위쪽 구면 조각. 텍스처 u는 보는 사람 기준 왼쪽 → 오른쪽, v는 아래 → 위.
 * three의 SphereGeometry: x = −r·cos φ·sin θ, z = r·sin φ·sin θ → φ = 3π/2 가 −Z(정면).
 */
export function logoPatchGeometry(radius: number): SphereGeometry {
  const w = LOGO_PATCH.width * RAD;
  const h = LOGO_PATCH.height * RAD;
  const theta = (90 - LOGO_PATCH.elev) * RAD;
  return new SphereGeometry(radius, 12, 10, Math.PI * 1.5 - w / 2, w, theta - h / 2, h);
}
