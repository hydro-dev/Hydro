import ReconnectingWebSocket from 'reconnecting-websocket';
import { Shorty } from 'shorty.js';
import { waitForTicket } from './ticket';

export default class Sock {
  sock: ReconnectingWebSocket;
  interval: NodeJS.Timeout;
  private closed = false;

  constructor(public url: string, nocookie = false, shorty = false) {
    const i = new URL(url, window.location.href);
    if (shorty) {
      i.searchParams.append('shorty', 'on');
    }
    i.protocol = i.protocol.replace('http', 'ws');
    this.url = i.toString();
    const needTicket = i.host !== window.location.host && !nocookie && UserContext._id;
    const getUrl = async () => {
      const target = new URL(this.url);
      const ticket = await waitForTicket(() => !this.closed);
      if (ticket) target.searchParams.set('ticket', ticket);
      else if (!this.closed) {
        this.close();
        this.onclose?.(4000, 'Not logged in');
      }
      return target.toString();
    };
    this.sock = new ReconnectingWebSocket(needTicket ? getUrl : this.url, [], {
      maxReconnectionDelay: 10000,
      maxRetries: 100,
    });
    this.sock.onopen = () => {
      console.log('Connected');
      this.onopen?.(this.sock);
      this.interval = setInterval(() => this.sock.send('ping'), 30000);
    };
    this.sock.onclose = ({ code, reason }) => {
      console.warn('Connection closed, ', code, reason);
      // Ticket may expire before being used (e.g. device suspended), reconnect with a new one
      const ticketExpired = needTicket && reason?.startsWith('InvalidTokenError');
      if (code >= 4000 && !ticketExpired) this.close();
      if (this.interval) clearInterval(this.interval);
      this.onclose?.(code, reason);
    };
    let decompress: Shorty = null;
    this.sock.onmessage = (message) => {
      if (message.data === 'pong') return;
      if (message.data === 'ping') {
        this.sock.send('pong');
        return;
      }
      if (message.data === 'shorty') {
        decompress = new Shorty();
        return;
      }
      if (process.env.NODE_ENV !== 'production') console.log('Sock.onmessage: ', message);
      let data = message.data;
      if (decompress) data = decompress.inflate(data);
      const msg = JSON.parse(data);
      if (msg.error) {
        if (['PermissionError', 'PrivilegeError'].includes(msg.error.name || msg.error)) this.close();
      } else this.onmessage?.(message, data);
    };
  }

  onmessage: (message: MessageEvent<any>, data: string) => void;
  onclose: (code: number, reason: string) => void;
  onopen: (sock: ReconnectingWebSocket) => void;

  on(event: 'message' | 'close' | 'open', callback: (...args: any[]) => void) {
    this[`on${event}`] = callback;
  }

  send(data) {
    this.sock.send(data);
  }

  close() {
    this.closed = true;
    this.sock?.close?.();
  }
}
