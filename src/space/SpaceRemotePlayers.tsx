'use client';
/**
 * 우주의 다른 사람들: 바다(RemotePlayers)와 같은 아바타·이름표·말풍선·이모트.
 * 180ms 지연 보간(spaceInterp), 가까운 24명, 3000u 밖은 숨김, 400u 밖은 이름표 숨김.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import type { Group } from 'three';
import { NET } from '@/src/lib/constants';
import { damp, dampAngle } from '@/src/lib/math';
import { ORDER, registerSystem } from '@/src/game/systems';
import { createSwimmer } from '@/src/game/player/Swimmer';
import { appearanceFromAp } from '@/src/game/player/appearance';
import { SwimAnimator, type EmoteKind } from '@/src/game/player/swimAnimation';
import { Stroke } from '@/src/game/player/PlayerController';
import { pitchAdd } from '@/src/game/player/posture';
import { EmoteFx } from '@/src/game/fx/EmoteFx';
import { ChatBubbles } from '@/src/game/fx/ChatBubbles';
import { net } from '@/src/net/NetClient';
import { INTERP } from '@/src/net/interpolation';
import { createSpaceSample } from '@/src/net/spaceInterp';
import { pickVisible } from '@/src/net/pickVisible';
import { spaceFlight } from './flightState';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { GROUNDS, SPACE, createFrame, groundRadius, localFrame } from './spaceMath';
import { walkPose } from './walkPose';
import { useMedal } from './rhythm/useMedal';
import { useRhythm } from './rhythm/rhythmStore';
import { engine } from '@/src/game/engine';

const wBasis = new Matrix4();
const wQuat = new Quaternion();
const wYaw = new Quaternion();
const wAx = [new Vector3(), new Vector3(), new Vector3()] as const;
const Y_AXIS = new Vector3(0, 1, 0);

const TAG_PX = 22;
export const SPACE_VIEW = { cullDist: 3000, tagHideDist: 400 } as const;

const dist3 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function SpaceRemotePlayers() {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    let acc = 0.5;
    let key = '';
    return registerSystem(ORDER.peers - 0.1, (dt) => {
      acc += dt;
      if (acc < 0.5) return;
      acc = 0;
      const me = spaceFlight.ctrl.pos;
      const cands: { id: string; dist: number }[] = [];
      for (const p of net.store.peers.values()) {
        const s = p.space.last;
        if (s) cands.push({ id: p.id, dist: dist3(me, s) });
      }
      const next = pickVisible(cands, NET.maxVisible, SPACE_VIEW.cullDist);
      const k = next.join(',');
      if (k !== key) {
        key = k;
        setIds(next);
      }
    });
  }, []);
  return (
    <>
      {ids.map((id) => (
        <SpaceRemoteAvatar key={id} id={id} />
      ))}
    </>
  );
}

function SpaceRemoteAvatar({ id }: { id: string }) {
  const peer = net.store.peers.get(id);
  const [look, setLook] = useState(() => ({ ap: peer?.ap ?? 0, color: peer?.color ?? '#5FD4D6', name: peer?.name ?? '…' }));
  const rig = useMemo(() => createSwimmer(appearanceFromAp(look.ap), look.color), [look.ap]); // eslint-disable-line react-hooks/exhaustive-deps
  const anim = useMemo(() => new SwimAnimator(Stroke.Float), []);
  const tagGroup = useRef<Group>(null);
  const tagEl = useRef<HTMLDivElement>(null);
  useEffect(() => rig.setColor(look.color), [rig, look.color]);
  // 리듬 행성 1등이면 금메달
  useMedal(rig, useRhythm((s) => s.champ?.who === id));
  // rig.dispose()를 cleanup에서 부르지 않는다(StrictMode 가짜 언마운트에 씬에서 빠짐). <primitive>가 떼어 낸다
  const subscribe = useMemo(
    () => (cb: (k: EmoteKind) => void) =>
      net.onRemoteEmote((pid, k) => {
        if (pid !== id) return;
        if (k !== 'jump') anim.playEmote(k);
        cb(k);
      }),
    [id, anim],
  );
  useEffect(() => {
    const sample = createSpaceSample();
    const face = { speed: 0, breathing: false, happy: false };
    let yaw = 0;
    let pitch = 0;
    let first = true;
    let lookAcc = 0;
    const frame = createFrame();
    let stride = 0;
    const wSmooth = new Quaternion();
    let wasWalk = false;
    return registerSystem(ORDER.peers, (dt) => {
      const p = net.store.peers.get(id);
      if (!p || !p.space.sample(performance.now() - INTERP.delayMs, sample)) {
        rig.root.visible = false;
        return;
      }
      lookAcc += dt;
      if (lookAcc > 0.25) {
        lookAcc = 0;
        setLook((l) => (l.ap === p.ap && l.color === p.color && l.name === p.name ? l : { ap: p.ap, color: p.color, name: p.name }));
      }
      const dist = dist3(sample, spaceFlight.ctrl.pos);
      rig.root.visible = dist <= SPACE_VIEW.cullDist;
      const speed = Math.hypot(sample.vx, sample.vy, sample.vz);
      // 달·화성 표면에 서서 입영(Tread) 상태면 걷는 중: 표면 법선으로 세우고 걷기 포즈
      const ctrl = spaceFlight.ctrl;
      let m = ctrl.moon;
      let gap = Infinity;
      for (const g of GROUNDS) {
        const c = ctrl.groundCenter(g);
        const d = Math.hypot(sample.x - c.x, sample.y - c.y, sample.z - c.z) - groundRadius(g);
        if (d < gap) {
          gap = d;
          m = c;
        }
      }
      const walking = gap < SPACE.walk.stand + 3 && sample.stroke === Stroke.Tread;
      if (walking) {
        stride += speed * dt * 0.75;
        walkPose(stride, speed, Math.min(1, Math.max(0, gap - SPACE.walk.stand) / 0.6), engine.time, anim.pose);
        rig.applyPose(anim.pose);
        face.speed = speed;
        rig.update(dt, face);
        rig.setBody(sample.x, sample.y, sample.z, 0, 0, dt);
        localFrame(sample.x - m.x, sample.y - m.y, sample.z - m.z, frame);
        wBasis.makeBasis(wAx[0].set(frame.r.x, frame.r.y, frame.r.z), wAx[1].set(frame.n.x, frame.n.y, frame.n.z), wAx[2].set(frame.b.x, frame.b.y, frame.b.z));
        wQuat.setFromRotationMatrix(wBasis).multiply(wYaw.setFromAxisAngle(Y_AXIS, sample.yaw));
        if (!wasWalk) wSmooth.copy(wQuat);
        wSmooth.slerp(wQuat, 1 - Math.exp(-10 * dt));
        rig.root.quaternion.copy(wSmooth);
        wasWalk = true;
        first = false;
      } else wasWalk = false;
      const st = sample.stroke === Stroke.Cruise ? Stroke.Cruise : sample.stroke === Stroke.Dive ? Stroke.Dive : sample.stroke === Stroke.Tread ? Stroke.Tread : Stroke.Float;
      if (!walking) {
        anim.update(dt, st, st === Stroke.Cruise ? 9 : speed * 0.18);
        rig.applyPose(anim.pose);
        face.speed = speed * 0.2;
        face.happy = anim.emote === 'heart';
        rig.update(dt, face);
        yaw = first ? sample.yaw : dampAngle(yaw, sample.yaw, 12, dt);
        pitch = first ? sample.pitch : damp(pitch, sample.pitch, 8, dt);
        first = false;
        rig.setBody(sample.x, sample.y, sample.z, yaw, pitchAdd(anim.weights, pitch, false), dt);
      }
      const tg = tagGroup.current;
      if (tg) {
        rig.headTop.getWorldPosition(tg.position);
        tg.position.y += 0.23;
      }
      const el = tagEl.current;
      if (el) {
        const want = dist <= SPACE_VIEW.tagHideDist ? '' : 'none';
        if (el.style.display !== want) el.style.display = want;
      }
    });
  }, [id, rig, anim]);
  return (
    <>
      <primitive object={rig.root} />
      <group ref={tagGroup}>
        <Html zIndexRange={[18, 0]} style={{ pointerEvents: 'none' }}>
          <div ref={tagEl} className="name-tag">
            <span className="name-tag-dot" style={{ background: look.color }} />
            {look.name}
          </div>
        </Html>
      </group>
      <EmoteFx anchor={rig.headTop} subscribe={subscribe} />
      <ChatBubbles anchor={rig.headTop} id={id} tagPx={TAG_PX} />
    </>
  );
}
