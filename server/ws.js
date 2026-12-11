import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD_BYTES = 64 * 1024;

function encodeFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

let nextSocketSeq = 1;

export class WSClient extends EventEmitter {
  constructor(socket, req) {
    super();
    this.id = `ws_${nextSocketSeq++}`;
    this.socket = socket;
    const fwd = req.headers['x-forwarded-for'];
    this.ip = typeof fwd === 'string' && fwd.trim()
      ? fwd.split(',')[0].trim()
      : (req.socket?.remoteAddress || 'unknown');
    this.isOpen = true;
    this.alive = true;
    this.buffer = Buffer.alloc(0);

    socket.on('data', (chunk) => this.onData(chunk));
    socket.on('close', () => this.handleClose());
    socket.on('error', () => this.handleClose());
  }

  onData(chunk) {
    this.alive = true;
    this.buffer = Buffer.concat([this.buffer, chunk]);

    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buffer.length < 4) return;
        payloadLen = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buffer.length < 10) return;
        const bigLen = this.buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_PAYLOAD_BYTES)) {
          this.close(1009, 'Message too large');
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > MAX_PAYLOAD_BYTES) {
        this.close(1009, 'Message too large');
        return;
      }

      const maskBytes = masked ? 4 : 0;
      const frameLen = offset + maskBytes + payloadLen;
      if (this.buffer.length < frameLen) return;

      let payload = this.buffer.subarray(offset + maskBytes, frameLen);
      if (masked) {
        const mask = this.buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          unmasked[i] = payload[i] ^ mask[i & 3];
        }
        payload = unmasked;
      }

      this.buffer = this.buffer.subarray(frameLen);

      if (opcode === 0x8) {
        // Close frame
        this.close();
        return;
      }
      if (opcode === 0x9) {
        // Ping -> reply with Pong
        this.sendRaw(encodeFrame(0xA, payload));
        continue;
      }
      if (opcode === 0xA) {
        // Pong
        this.alive = true;
        continue;
      }
      if (opcode === 0x1) {
        // Text message
        this.emit('message', payload.toString('utf8'));
      }
    }
  }

  sendRaw(buf) {
    if (!this.isOpen || this.socket.destroyed) return;
    try {
      this.socket.write(buf);
    } catch {
      this.handleClose();
    }
  }

  sendJSON(obj) {
    if (!this.isOpen) return;
    const text = JSON.stringify(obj);
    this.sendRaw(encodeFrame(0x1, Buffer.from(text, 'utf8')));
  }

  ping() {
    if (!this.isOpen) return;
    this.sendRaw(encodeFrame(0x9, Buffer.alloc(0)));
  }

  close(code = 1000, reason = '') {
    if (!this.isOpen) return;
    this.isOpen = false;
    try {
      const reasonBuf = Buffer.from(reason, 'utf8');
      const payload = Buffer.alloc(2 + reasonBuf.length);
      payload.writeUInt16BE(code, 0);
      reasonBuf.copy(payload, 2);
      this.socket.write(encodeFrame(0x8, payload));
      this.socket.end();
    } catch {
      // Ignore write-after-close
    }
    this.emit('close');
  }

  handleClose() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.emit('close');
  }
}

export function attachWebSocketServer(httpServer, path, onConnection) {
  const clients = new Set();

  httpServer.on('upgrade', (req, socket) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath !== path) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const key = req.headers['sec-websocket-key'];
    const upgrade = String(req.headers.upgrade || '').toLowerCase();
    if (!key || upgrade !== 'websocket') {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    socket.setNoDelay(true);

    const client = new WSClient(socket, req);
    clients.add(client);
    client.on('close', () => clients.delete(client));
    onConnection(client);
  });

  // Periodic keepalive ping to reap stale sockets
  const pingInterval = setInterval(() => {
    for (const client of clients) {
      if (!client.alive) {
        client.close(1001, 'Idle timeout');
        clients.delete(client);
        continue;
      }
      client.alive = false;
      client.ping();
    }
  }, 25000);
  pingInterval.unref();

  return {
    clients,
    close() {
      clearInterval(pingInterval);
      for (const client of [...clients]) {
        client.close(1001, 'Server shutting down');
      }
      clients.clear();
    },
  };
}
