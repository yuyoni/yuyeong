/**
 * 금메달과 1등 사진 장면(프로시저럴). 전광판(렌더 타깃)과 금메달 사진관(별도 캔버스)이 같은 장면을 쓴다.
 * 그래서 내가 찍은 사진과 다른 사람 화면의 전광판이 똑같이 보인다(외형 키 + 색 + 포즈만 알면 된다).
 */
import {
  AmbientLight,
  CanvasTexture,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  SRGBColorSpace,
  TorusGeometry,
  BoxGeometry,
  Vector3,
} from 'three';
import { createSwimmer, type SwimmerRig } from '@/src/game/player/Swimmer';
import { appearanceFromAp } from '@/src/game/player/appearance';
import { createPose } from '@/src/game/player/swimAnimation';
import { PHOTO_POSES, applyPhotoPose } from '../moonRabbits/photoPoses';

// 반사할 환경 맵이 없어서 금속도 1이면 검게 보인다: 금속도를 낮추고 금빛 자체 발광으로
const gold = new MeshStandardMaterial({ color: '#ffd24a', metalness: 0.35, roughness: 0.3, emissive: '#b07800', emissiveIntensity: 0.55 });
const goldDark = new MeshStandardMaterial({ color: '#e0a21c', metalness: 0.35, roughness: 0.4, emissive: '#7a5200', emissiveIntensity: 0.5 });
const ribbonA = new MeshStandardMaterial({ color: '#e0283c', roughness: 0.6 });
const ribbonB = new MeshStandardMaterial({ color: '#2a5bd7', roughness: 0.6 });

/** 금메달(가슴 앞 기준점 로컬: 정면 −Z). 리본은 목 뒤에서 V자로 내려온다 */
export function createGoldMedal(): Group {
  const g = new Group();
  const disc = new Mesh(new CylinderGeometry(0.055, 0.055, 0.014, 32).rotateX(Math.PI / 2), gold);
  disc.position.set(0, -0.03, -0.018);
  g.add(disc);
  const rim = new Mesh(new TorusGeometry(0.055, 0.007, 8, 32), goldDark);
  rim.position.copy(disc.position);
  g.add(rim);
  // 가운데 별(작은 원기둥 5개를 별 모양으로)
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const arm = new Mesh(new BoxGeometry(0.012, 0.05, 0.006), goldDark);
    arm.position.set(Math.sin(a) * 0.012, -0.03 + Math.cos(a) * 0.012, -0.027);
    arm.rotation.z = -a;
    g.add(arm);
  }
  // 리본 두 줄: 목 뒤(위, 조금 뒤) → 메달 고리
  for (const s of [-1, 1]) {
    const top = new Vector3(s * 0.075, 0.2, 0.05);
    const bot = new Vector3(s * 0.014, 0.025, -0.012);
    const mid = top.clone().add(bot).multiplyScalar(0.5);
    const len = top.distanceTo(bot);
    const rib = new Mesh(new BoxGeometry(0.03, len, 0.004), s < 0 ? ribbonA : ribbonB);
    rib.position.copy(mid);
    rib.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), top.clone().sub(bot).normalize());
    g.add(rib);
  }
  return g;
}

/** 사진 배경: 금빛 방사형 + 색종이 + "1st" 글자 */
function backdropTexture(): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  if (!g) return null;
  const grad = g.createRadialGradient(256, 230, 20, 256, 256, 360);
  grad.addColorStop(0, '#fff3b0');
  grad.addColorStop(0.35, '#ffc94a');
  grad.addColorStop(1, '#7a3cc8');
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  // 방사형 빛줄기
  g.save();
  g.translate(256, 230);
  for (let i = 0; i < 24; i++) {
    g.rotate((Math.PI * 2) / 24);
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.04)';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(-30, -400);
    g.lineTo(30, -400);
    g.fill();
  }
  g.restore();
  // 색종이
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647), s / 2147483647);
  const cols = ['#ff5fa2', '#5fd4d6', '#ffffff', '#9b6bff', '#ffd27a', '#5bd68a'];
  for (let i = 0; i < 90; i++) {
    g.save();
    g.translate(r() * 512, r() * 512);
    g.rotate(r() * Math.PI);
    g.fillStyle = cols[i % cols.length];
    g.fillRect(-5, -2.5, 10, 5);
    g.restore();
  }
  g.font = '900 64px Pretendard, "Apple SD Gothic Neo", sans-serif';
  g.textAlign = 'center';
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fillText('🥇 1st', 256, 80);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export interface PortraitScene {
  scene: Scene;
  camera: PerspectiveCamera;
  rig: SwimmerRig;
  /** 포즈 애니메이션(t초): 매 프레임 불러도 되고, 한 번만 불러도 된다 */
  pose: (poseIndex: number, t: number) => void;
  dispose: () => void;
}

/**
 * 1등 사진 장면. apKey: 외형 키(lookKey/apWithLogo), color: 수영복 색, poseIndex: PHOTO_POSES 인덱스.
 * 카메라는 상반신이 꽉 차게(가로세로 1:1).
 */
export function createPortraitScene(apKey: number, color: string): PortraitScene {
  const scene = new Scene();
  const bgTex = backdropTexture();
  const bg = new Mesh(new PlaneGeometry(6, 6), new MeshBasicMaterial({ map: bgTex, toneMapped: false }));
  bg.position.set(0, 1.2, 1.6);
  bg.rotation.y = Math.PI;
  scene.add(bg);
  scene.add(new AmbientLight('#ffffff', 1.2));
  const key = new DirectionalLight('#fff4dd', 2.6);
  key.position.set(-1.2, 2.4, -2.5);
  scene.add(key);
  const fill = new PointLight('#c9b0ff', 6, 8, 1.5);
  fill.position.set(1.4, 1.2, -1.5);
  scene.add(fill);
  const rig = createSwimmer(appearanceFromAp(apKey), color);
  scene.add(rig.root);
  const medal = createGoldMedal();
  rig.chest.add(medal);
  // 카메라: 아바타 정면(−Z 쪽)에서, 머리~허리
  // 골반 y 1.0 → 가슴 약 1.32, 머리 중심 약 1.96(키 배율 1 기준)
  const camera = new PerspectiveCamera(34, 1, 0.05, 20);
  camera.position.set(0, 1.7, -3.1);
  camera.lookAt(0, 1.55, 0);
  const p = createPose();
  const face = { speed: 0, breathing: false, happy: true };
  return {
    scene,
    camera,
    rig,
    pose: (poseIndex, t) => {
      const id = PHOTO_POSES[Math.max(0, Math.min(PHOTO_POSES.length - 1, poseIndex))].id;
      applyPhotoPose(p, id, t);
      rig.applyPose(p);
      rig.update(1 / 60, face);
      // 정면(−Z)을 보도록: 아바타 기본 정면이 −Z
      rig.setBody(0, 1.0, 0, 0, 0);
    },
    dispose: () => {
      bgTex?.dispose();
      rig.dispose();
    },
  };
}
