import React, { useState } from 'react';
import {
  defaultMultiplayerEndpoint,
  WebSocketMultiplayerTransport,
} from '@/network/MultiplayerAdapter';
import { useGameStore } from '@/store/gameStore';
import { ArrowLeft, Info, ServerOff, ShieldCheck, Wifi } from 'lucide-react';

export const MultiplayerPage: React.FC = () => {
  const { navigate } = useGameStore();
  const [endpoint, setEndpoint] = useState(defaultMultiplayerEndpoint ?? '');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const handleTestConnect = async () => {
    if (!endpoint.trim()) {
      setStatusMsg('请先填写您自建的 WebSocket 权威房间服务地址（例如 wss://your-server.example/ws）。');
      return;
    }
    setConnecting(true);
    setStatusMsg(null);
    const transport = new WebSocketMultiplayerTransport();
    try {
      await transport.connect(
        endpoint,
        () => {},
        () => {}
      );
      setStatusMsg('已成功握手连接到指定的 WebSocket 服务！');
      transport.disconnect();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '连接失败');
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg-canvas)', paddingBottom: 32 }}>
      <header
        className="glass-bar safe-top hairline-b"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 10,
          paddingLeft: 16,
          paddingRight: 16,
          paddingBottom: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <button type="button" className="btn-ghost pressable" onClick={() => navigate('home')}>
          <ArrowLeft size={18} />
        </button>
        <h1 className="serif" style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>
          多人联机房间
        </h1>
        <span
          style={{
            marginLeft: 'auto',
            fontSize: 11,
            padding: '2px 8px',
            borderRadius: 6,
            background: 'rgba(185, 59, 50, 0.2)',
            border: '1px solid rgba(185, 59, 50, 0.5)',
            color: '#F2B8B3',
            fontWeight: 700,
          }}
        >
          待接入权威服务
        </span>
      </header>

      <main style={{ maxWidth: 720, margin: '0 auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--hairline-strong)',
            borderRadius: 16,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#E2BC76', fontWeight: 700 }}>
            <ServerOff size={18} />
            <span>当前为纯前端离线版：真实多人联机模块已预留接口，尚未接入房间服务器</span>
          </div>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
            GitHub Pages 仅提供静态网页与离线 PWA 托管，不具备实时 WebSocket 房间服务能力。本项目拒绝生成虚假房间号或假联机体验；待您部署轻量级 Node.js / Cloudflare Workers / WebRTC 信令权威主机后，即可直接通过下方接口接入。
          </p>
        </section>

        {/* Architecture Guarantees */}
        <section
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--hairline)',
            borderRadius: 16,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <ShieldCheck size={17} color="#5CA37E" />
            <span>已就绪的权威联机协议设计（src/network/MultiplayerAdapter.ts）</span>
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
            <li>服务端复用同一套 <code>GameEngine.ts</code> 校验所有出牌、技能与结算，客户端仅提交操作意图（<code>PlayerAction</code>）。</li>
            <li>服务端通过 <code>getVisibleGameState(state, playerId)</code> 按座位裁剪手牌与隐藏身份后下发，杜绝客户端窥牌与改血作弊。</li>
            <li>支持创建/加入房间、准备、房主开局、空位 AI 补齐、断线重连状态快照恢复。</li>
          </ul>
        </section>

        {/* Optional Custom Server Endpoint Tester */}
        <section
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--hairline)',
            borderRadius: 16,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <Wifi size={16} color="#C89D54" />
            <span>接入自建权威 WebSocket 房间服务</span>
          </div>
          <input
            type="url"
            placeholder="例如 wss://your-tk-server.example/ws"
            value={endpoint}
            onChange={(e) => setEndpoint(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="btn-bronze pressable"
              disabled={connecting}
              onClick={handleTestConnect}
            >
              {connecting ? '连接中…' : '测试连接'}
            </button>
            <button
              type="button"
              className="btn-secondary pressable"
              onClick={() => navigate('setup')}
            >
              立即畅玩单机 AI 身份场
            </button>
          </div>
          {statusMsg && (
            <div style={{ fontSize: 12, color: '#E2BC76', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Info size={14} />
              <span>{statusMsg}</span>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
