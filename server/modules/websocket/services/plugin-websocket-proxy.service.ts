import { WebSocket, type RawData } from 'ws';

// Frames a client sends before the plugin's upstream finishes its handshake are held, not dropped. The caps keep a
// client that floods a slow or stuck plugin from growing server memory without bound.
const MAX_PENDING_FRAMES = 256;
const MAX_PENDING_BYTES = 1024 * 1024;
const CLOSE_CODE_PENDING_OVERFLOW = 4413;

interface PendingFrame {
  data: RawData;
  isBinary: boolean;
}

/**
 * Proxies an authenticated client websocket to a plugin websocket endpoint.
 */
export function handlePluginWsProxy(
  clientWs: WebSocket,
  pathname: string,
  getPluginPort: (pluginName: string) => number | null
): void {
  const pluginName = pathname.replace('/plugin-ws/', '');
  if (!pluginName || /[^a-zA-Z0-9_-]/.test(pluginName)) {
    clientWs.close(4400, 'Invalid plugin name');
    return;
  }

  const port = getPluginPort(pluginName);
  if (!port) {
    clientWs.close(4404, 'Plugin not running');
    return;
  }

  const upstream = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  let pendingFrames: PendingFrame[] = [];
  let pendingBytes = 0;
  let isClientGone = false;

  upstream.on('open', () => {
    console.log(`[Plugins] WS proxy connected to "${pluginName}" on port ${port}`);
    for (const frame of pendingFrames) {
      upstream.send(frame.data, { binary: frame.isBinary });
    }
    pendingFrames = [];
    pendingBytes = 0;
  });

  upstream.on('message', (data, isBinary) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(data, { binary: isBinary });
    }
  });

  clientWs.on('message', (data, isBinary) => {
    if (isClientGone) {
      return;
    }
    if (upstream.readyState === WebSocket.OPEN) {
      upstream.send(data, { binary: isBinary });
      return;
    }
    // ws keeps emitting 'message' while the client socket is CLOSING; nothing from a closing client is held.
    if (upstream.readyState !== WebSocket.CONNECTING || clientWs.readyState !== WebSocket.OPEN) {
      return;
    }
    pendingFrames.push({ data, isBinary });
    pendingBytes += rawDataByteLength(data);
    if (pendingFrames.length > MAX_PENDING_FRAMES || pendingBytes > MAX_PENDING_BYTES) {
      console.warn(
        `[Plugins] WS proxy for "${pluginName}" closed the client: ${pendingFrames.length} frames / ${pendingBytes} bytes held before the plugin answered`
      );
      clientWs.close(CLOSE_CODE_PENDING_OVERFLOW, 'Plugin not ready: too many pending frames');
      // The client is done for: drop what was held and abort the handshake, so no frame past the cap reaches the plugin.
      releaseUpstream();
    }
  });

  upstream.on('close', () => {
    pendingFrames = [];
    pendingBytes = 0;
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.close();
    }
  });

  upstream.on('error', (error) => {
    // Terminating a CONNECTING upstream because its client left raises an abort error here; that one is expected.
    if (!isClientGone) {
      console.error(`[Plugins] WS proxy error for "${pluginName}":`, error.message);
    }
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.close(4502, 'Upstream error');
    }
  });

  const releaseUpstream = () => {
    isClientGone = true;
    pendingFrames = [];
    pendingBytes = 0;
    if (upstream.readyState === WebSocket.OPEN) {
      upstream.close();
    } else if (upstream.readyState === WebSocket.CONNECTING) {
      // A close() mid-handshake would still let the plugin accept; terminate aborts the handshake outright.
      upstream.terminate();
    }
  };

  clientWs.on('close', releaseUpstream);
  clientWs.on('error', releaseUpstream);
}

function rawDataByteLength(data: RawData): number {
  if (Array.isArray(data)) {
    return data.reduce((total, chunk) => total + chunk.byteLength, 0);
  }
  return data.byteLength;
}
