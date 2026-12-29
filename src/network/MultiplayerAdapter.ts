import { DeckMode, GameMode, PlayerAction } from '@/types/game';
import { VisibleGameState } from '@/engine/GameState';

/**
 * Pluggable Multiplayer Network Layer (Section 20).
 *
 * IMPORTANT ARCHITECTURAL HONESTY:
 * GitHub Pages hosts purely static frontend assets and CANNOT run a real-time
 * authoritative WebSocket / room server by itself.
 * Therefore, multiplayer room service is honestly marked as `unconfigured` until
 * the user points `VITE_MULTIPLAYER_WS_URL` (or configures an external WebSocket
 * server URL in settings) to a real authoritative server implementing this contract.
 * We NEVER fabricate fake room codes or mock online players.
 */

export type RoomStatus = 'waiting' | 'hero_select' | 'playing' | 'finished';

export interface RoomMember {
  id: string;
  name: string;
  isHost: boolean;
  isAI: boolean;
  ready: boolean;
  connected: boolean;
}

export interface RoomConfig {
  mode: GameMode;
  deckMode: DeckMode;
  playerCount: number;
  fillWithAI: boolean;
}

export interface RoomSnapshot {
  roomId: string;
  status: RoomStatus;
  config: RoomConfig;
  members: RoomMember[];
}

export type ServerMessage =
  | { type: 'room_update'; room: RoomSnapshot }
  | { type: 'game_state'; state: VisibleGameState }
  | { type: 'error'; message: string }
  | { type: 'room_closed'; reason: string };

export type ClientMessage =
  | { type: 'create_room'; playerName: string; config: RoomConfig }
  | { type: 'join_room'; roomId: string; playerName: string }
  | { type: 'toggle_ready'; ready: boolean }
  | { type: 'start_game' }
  | { type: 'submit_action'; action: PlayerAction }
  | { type: 'leave_room' };

export interface MultiplayerTransport {
  readonly isConfigured: boolean;
  readonly endpoint: string | null;
  connect(endpoint: string, onMessage: (msg: ServerMessage) => void, onClose: () => void): Promise<void>;
  send(msg: ClientMessage): void;
  disconnect(): void;
}

/**
 * Real WebSocket client transport ready to bind to any authoritative server
 * implementing the ClientMessage / ServerMessage JSON protocol.
 */
export class WebSocketMultiplayerTransport implements MultiplayerTransport {
  private ws: WebSocket | null = null;
  public endpoint: string | null = null;

  constructor(defaultEndpoint?: string) {
    this.endpoint = defaultEndpoint?.trim() || null;
  }

  get isConfigured(): boolean {
    return Boolean(this.endpoint);
  }

  async connect(
    endpoint: string,
    onMessage: (msg: ServerMessage) => void,
    onClose: () => void
  ): Promise<void> {
    const clean = endpoint.trim();
    if (!clean.startsWith('ws://') && !clean.startsWith('wss://')) {
      throw new Error('联机服务地址必须以 ws:// 或 wss:// 开头');
    }
    this.endpoint = clean;
    return new Promise((resolve, reject) => {
      try {
        const ws = new WebSocket(clean);
        this.ws = ws;
        ws.onopen = () => resolve();
        ws.onerror = () => reject(new Error('无法连接到指定的联机 WebSocket 服务器，请检查服务是否启动。'));
        ws.onclose = () => {
          this.ws = null;
          onClose();
        };
        ws.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(String(evt.data)) as ServerMessage;
            onMessage(parsed);
          } catch {
            // Ignore malformed packets
          }
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  send(msg: ClientMessage): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('尚未连接到权威联机服务器');
    }
    this.ws.send(JSON.stringify(msg));
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

export const defaultMultiplayerEndpoint =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_MULTIPLAYER_WS_URL ||
  null;
