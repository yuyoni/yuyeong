'use client';
/**
 * 네트워크 진단(?netdebug=1): 빌드 설정, sessionId, 구독 방과 방별 상태, 릴레이·ICE, 피어,
 * 최근 송수신 20개, 버린 메시지 사유. 초당 2회 갱신. 콘솔에는 [net] 접두어로 이벤트가 찍힌다.
 */
import { useEffect, useState } from 'react';
import { net } from '@/src/net/NetClient';

type Diag = ReturnType<typeof net.diag>;

export function NetDebugPanel() {
  const [d, setD] = useState<Diag | null>(null);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const tick = () => {
      net.refreshIce();
      setD(net.diag());
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, []);

  if (!d) return null;
  return (
    <aside className="pointer-events-auto fixed right-3 top-[210px] z-30 max-h-[70vh] w-[340px] overflow-auto rounded-xl bg-abyss/85 p-3 font-mono text-[11px] leading-[1.45] text-foam shadow-lg">
      <button type="button" className="mb-1 w-full text-left font-sans text-[12px] font-semibold" onClick={() => setOpen((o) => !o)}>
        네트워크 진단 {open ? '▾' : '▸'} · {d.mode} · {d.status}
      </button>
      {open && (
        <>
          <Row k="NET_MODE(빌드)" v={d.requested} />
          {d.note && <Row k="모드 결정" v={d.note} />}
          {d.fallback && <Row k="P2P 전환 사유" v={d.fallback} warn />}
          <Row k="WS_URL" v={d.wsUrl} />
          <Row k="APP_ID" v={d.appId} />
          <Row k="sessionId" v={d.sessionId} />
          <Row k="profileId" v={d.profileId} />
          <h4 className="mt-2 font-sans font-semibold">방</h4>
          {d.rooms.length === 0 && <p className="text-mist">(없음)</p>}
          {d.rooms.map((r) => (
            <Row key={r.room} k={`${r.publish ? '● ' : '○ '}${r.room}`} v={`${r.state}${r.peers >= 0 ? ` · 피어 ${r.peers}` : ''}`} />
          ))}
          <h4 className="mt-2 font-sans font-semibold">전송</h4>
          {Object.entries(d.extra).map(([k, v]) => (
            <Row key={k} k={k} v={v} />
          ))}
          <h4 className="mt-2 font-sans font-semibold">피어 {d.peers.length}명 · 보류 채팅 {d.held}</h4>
          {d.peers.map((p) => (
            <Row key={p.id} k={`${p.id} ${p.name}`} v={`${p.hello ? 'hello' : 'hello 없음'} · 스냅샷 ${p.snaps} · ${p.age}ms 전`} />
          ))}
          <h4 className="mt-2 font-sans font-semibold">버린 메시지</h4>
          <p>{Object.keys(d.drops).length === 0 ? '없음' : Object.entries(d.drops).map(([k, v]) => `${k} ${v}`).join(' · ')}</p>
          <h4 className="mt-2 font-sans font-semibold">최근 송수신</h4>
          {d.traffic
            .slice()
            .reverse()
            .map((t, i) => (
              <p key={i} className={t.dir === 'in' ? 'text-lagoon' : 'text-mist'}>
                {t.dir === 'in' ? '←' : '→'} {t.t} {t.bytes}B {t.peer}
              </p>
            ))}
          <h4 className="mt-2 font-sans font-semibold">이벤트</h4>
          {d.events
            .slice(-12)
            .reverse()
            .map((e, i) => (
              <p key={i} className="break-all text-mist">
                {e}
              </p>
            ))}
        </>
      )}
    </aside>
  );
}

function Row({ k, v, warn }: { k: string; v: string; warn?: boolean }) {
  return (
    <p className="flex justify-between gap-2">
      <span className="shrink-0 text-mist">{k}</span>
      <span className={`break-all text-right ${warn ? 'text-coral' : ''}`}>{v}</span>
    </p>
  );
}
