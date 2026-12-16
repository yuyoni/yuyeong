/**
 * 달 앞면의 "떡방아 찧는 토끼" 무늬(2D 캔버스). 우주의 달 셰이더(마스크)와 바다 하늘의 달(그림)이 같이 쓴다.
 * 좌표: 정사각 캔버스, 위 = 북쪽(지구에서 본 모습). 왼쪽 토끼가 절굿공이를 들고, 오른쪽 토끼는 절구를 잡는다.
 * pound(0..1): 0 = 공이를 든 상태, 1 = 내리친 상태.
 */

function rabbit(g: CanvasRenderingContext2D, x: number, y: number, s: number, flip: boolean): void {
  g.save();
  g.translate(x, y);
  g.scale(flip ? -s : s, s);
  g.beginPath();
  // 몸통(앉은 자세)
  g.ellipse(0, 0, 0.28, 0.34, 0, 0, Math.PI * 2);
  // 머리
  g.moveTo(0.34, -0.42);
  g.ellipse(0.12, -0.42, 0.2, 0.18, 0, 0, Math.PI * 2);
  // 귀 두 개(뒤로 젖힘)
  g.moveTo(0.06, -0.55);
  g.ellipse(-0.02, -0.82, 0.055, 0.26, -0.35, 0, Math.PI * 2);
  g.moveTo(0.16, -0.58);
  g.ellipse(0.13, -0.85, 0.055, 0.26, -0.12, 0, Math.PI * 2);
  // 꼬리
  g.moveTo(-0.24, 0.12);
  g.arc(-0.3, 0.12, 0.08, 0, Math.PI * 2);
  // 뒷발
  g.moveTo(0.18, 0.32);
  g.ellipse(0.06, 0.32, 0.18, 0.06, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** 무늬를 그린다(fillStyle은 호출자가 정한다). size: 캔버스 한 변(px) */
export function drawRabbitPattern(g: CanvasRenderingContext2D, size: number, pound: number): void {
  const s = size / 2.4;
  const cy = size * 0.56;
  // 절구
  g.beginPath();
  g.moveTo(size * 0.42, cy - s * 0.02);
  g.lineTo(size * 0.58, cy - s * 0.02);
  g.lineTo(size * 0.555, cy + s * 0.3);
  g.lineTo(size * 0.445, cy + s * 0.3);
  g.closePath();
  g.fill();
  g.fillRect(size * 0.4, cy + s * 0.28, size * 0.2, s * 0.06);
  // 왼쪽 토끼 + 절굿공이(어깨에서 회전)
  rabbit(g, size * 0.3, cy, s, false);
  const a = -1.15 + pound * 0.95;
  g.save();
  g.translate(size * 0.3 + s * 0.2, cy - s * 0.12);
  g.rotate(a);
  g.fillRect(0, -s * 0.025, s * 0.52, s * 0.05);
  g.fillRect(s * 0.46, -s * 0.09, s * 0.12, s * 0.18);
  g.restore();
  // 오른쪽 토끼(마주 봄)
  rabbit(g, size * 0.7, cy, s, true);
}

/** 우주의 달 셰이더용 마스크(흰색 = 무늬). 한 번만 만든다 */
export function rabbitMaskCanvas(size = 512): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, size, size);
    g.filter = `blur(${Math.round(size / 90)}px)`;
    g.fillStyle = '#fff';
    drawRabbitPattern(g, size, 0.35);
  }
  return c;
}
