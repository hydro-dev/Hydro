/// <reference no-default-lib="true" />
/// <reference lib="webworker" />
import ReconnectingWebsocket from 'reconnecting-websocket';
import { FLAG_I18N, FLAG_INFO } from 'vj/constant/message';
import { subscribeChannels } from '../socket/ticket';

declare const self: SharedWorkerGlobalScope;

console.log('SharedWorker init');

let conn: ReconnectingWebsocket | null = null;
const ports: Set<MessagePort> = new Set();
interface RequestInitSharedConnPayload {
  type: 'conn';
  path: string;
}
interface RequestAckPayload {
  type: 'ack';
  id: string;
  payload?: any;
}
interface RequestUnloadPayload {
  type: 'unload';
}
type RequestPayload = RequestInitSharedConnPayload | RequestAckPayload | RequestUnloadPayload;
const ack = {};

function broadcastMsg(message: any) {
  for (const p of ports) p.postMessage(message);
}

function onMessage(message: any) {
  broadcastMsg({ type: 'message', payload: message });
  let acked = false;
  let payload = message;
  ack[message.mdoc._id] = () => { acked = true; };
  ack[`${message.mdoc._id}-i18n`] = (v) => { payload = v; };
  if (message.mdoc.flag & FLAG_I18N) broadcastMsg({ type: 'i18n', payload: message });
  setTimeout(() => {
    delete ack[message.mdoc._id];
    delete ack[`${message.mdoc._id}-i18n`];
    if (acked) return;
    if (message.mdoc.flag & FLAG_INFO) return;
    if (Notification?.permission !== 'granted') {
      console.log('Notification permission denied');
      return;
    }
    console.log('Sending as system notification');
    // eslint-disable-next-line no-new
    new Notification(
      payload.udoc._id === 1 ? payload.mdoc.content.split('\n')[0] : payload.udoc.uname || 'Hydro Notification',
      payload.udoc._id === 1 ? {
        tag: `notification-${payload.mdoc._id}`,
        icon: payload.mdoc.avatar || '/android-chrome-192x192.png',
        body: payload.mdoc.content.split('\n').slice(1).join('\n'),
      } : {
        tag: `message-${payload.mdoc._id}`,
        icon: payload.udoc.avatarUrl || '/android-chrome-192x192.png',
        body: payload.mdoc.content,
      },
    );
  }, 3000);
}

function initConn(path: string, port: MessagePort) {
  ports.add(port);
  console.log('Init connection');
  if (conn) return;
  const url = new URL(path, location.origin);
  const sock = new ReconnectingWebsocket(url.toString().replace('http', 'ws'));
  conn = sock;
  sock.onopen = async () => {
    console.log('Connected');
    broadcastMsg({ type: 'open' });
    if (await subscribeChannels(sock, ['message'])) return;
    // Not logged in, let the next page open a new connection
    sock.close();
    if (conn === sock) conn = null;
  };
  sock.onerror = () => broadcastMsg({ type: 'error' });
  sock.onclose = (ev) => broadcastMsg({ type: 'close', error: ev.reason });
  sock.onmessage = (message) => {
    if (process.env.NODE_ENV !== 'production') console.log('SharedWorker.port.onmessage: ', message);
    if (message.data === 'ping') {
      sock.send('pong');
      return;
    }
    const payload = JSON.parse(message.data);
    if (['PermissionError', 'PrivilegeError'].includes(payload.error)) {
      broadcastMsg({ type: 'close', error: payload.error });
      sock.close();
    } else if (payload.operation === 'event') {
      onMessage(payload.payload);
    }
  };
}

self.onconnect = function (e) {
  const port = e.ports[0];

  port.addEventListener('message', (msg: { data: RequestPayload }) => {
    if (msg.data.type === 'conn') initConn(msg.data.path, port);
    if (msg.data.type === 'ack') ack[msg.data.id]?.(msg.data.payload);
    if (msg.data.type === 'unload') ports.delete(port);
  });

  port.start();
};
