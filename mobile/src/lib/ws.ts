import type { RealtimeEvent } from '@/src/types/api';

type EventHandler = (event: RealtimeEvent) => void;
type StatusHandler = (connected: boolean) => void;

export function buildWebSocketUrl(apiBaseUrl: string, token: string): string {
  const normalized = apiBaseUrl.replace(/\/+$/, '');
  const wsBase = normalized.startsWith('https://')
    ? normalized.replace(/^https:\/\//, 'wss://')
    : normalized.replace(/^http:\/\//, 'ws://');
  return `${wsBase}/ws?token=${encodeURIComponent(token)}`;
}

export class ReconPayWebSocketClient {
  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private closedManually = false;
  private attempt = 0;

  private readonly apiBaseUrl: string;
  private readonly token: string;
  private readonly onEvent: EventHandler;
  private readonly onStatus: StatusHandler;

  constructor(
    apiBaseUrl: string,
    token: string,
    onEvent: EventHandler,
    onStatus: StatusHandler
  ) {
    this.apiBaseUrl = apiBaseUrl;
    this.token = token;
    this.onEvent = onEvent;
    this.onStatus = onStatus;
  }

  connect(): void {
    this.closedManually = false;
    this.openSocket();
  }

  disconnect(): void {
    this.closedManually = true;
    this.clearTimers();
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.onStatus(false);
  }

  private openSocket(): void {
    this.clearTimers();
    const url = buildWebSocketUrl(this.apiBaseUrl, this.token);
    const ws = new WebSocket(url);
    this.socket = ws;

    ws.onopen = () => {
      this.attempt = 0;
      this.onStatus(true);
      this.heartbeatTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ event: 'ping' }));
        }
      }, 25000);
    };

    ws.onmessage = (message) => {
      if (typeof message.data !== 'string') return;
      try {
        const parsed = JSON.parse(message.data) as {
          event: string;
          payload?: Record<string, unknown>;
        };
        if (parsed.event === 'pong' || parsed.event === 'connected') return;
        this.onEvent({
          event: parsed.event as RealtimeEvent['event'],
          payload: parsed.payload ?? {},
        });
      } catch {
        // Ignore malformed non-JSON frames
      }
    };

    ws.onerror = () => {
      this.onStatus(false);
    };

    ws.onclose = () => {
      this.clearTimers();
      this.onStatus(false);
      if (!this.closedManually) {
        const delayMs = Math.min(10000, 1000 * 2 ** this.attempt);
        this.attempt += 1;
        this.reconnectTimer = setTimeout(() => this.openSocket(), delayMs);
      }
    };
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}
