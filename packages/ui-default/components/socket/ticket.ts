// This file is also used in SharedWorker, do not access window / document here.

export async function getTicket(): Promise<string | null> {
  const res = await fetch(new URL('/ws-ticket', location.origin), {
    method: 'POST',
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(`Failed to get websocket ticket: ${res.status}`);
  return (await res.json()).ticket || null;
}

export async function waitForTicket(isActive: () => boolean): Promise<string | null> {
  for (let wait = 1000; isActive(); wait = Math.min(wait * 2, 30000)) {
    try {
      return await getTicket();
    } catch (e) {
      console.warn(e);
      await new Promise((resolve) => { setTimeout(resolve, wait); });
    }
  }
  return null;
}

interface SocketLike {
  readonly readyState?: number;
  send(data: string): void;
}

export async function subscribeChannels(sock: SocketLike, channels: string[], allowGuest = false) {
  const isOpen = () => !('readyState' in sock) || sock.readyState === WebSocket.OPEN;
  const credential = await waitForTicket(isOpen);
  // Connection lost, will be called again after reconnected
  if (!isOpen()) return true;
  if (!credential && !allowGuest) return false;
  sock.send(JSON.stringify({
    operation: 'subscribe',
    request_id: Math.random().toString(16).substring(2),
    ...(credential ? { credential } : {}),
    channels,
  }));
  return true;
}
