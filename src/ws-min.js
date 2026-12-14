'use strict';
/**
 * 极简 WebSocket 客户端（零依赖，约 100 行）
 * 为什么需要：Electron 自带的 node（v20）没有全局 WebSocket，chrome-remote-interface 又是外部依赖。
 * 只做 CDP 需要的那点事：ws 明文、文本帧、掩码发送、分片/ping/pong/close 处理。
 * 用法与浏览器一致：new MiniWebSocket(url) / onopen / onmessage({data}) / onerror / onclose / send / close
 */
const net = require('net');
const crypto = require('crypto');

class MiniWebSocket {
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.onopen = null;
    this.onmessage = null;
    this.onclose = null;
    this.onerror = null;
    this._buf = Buffer.alloc(0);
    this._frags = [];
    this._sock = null;
    this._connect();
  }

  _emit(name, arg) {
    const fn = this['on' + name];
    if (typeof fn === 'function') { try { fn(arg); } catch (e) {} }
  }

  _connect() {
    const m = /^ws:\/\/([^/:]+):(\d+)(\/.*)$/.exec(this.url);
    if (!m) { this._fail(new Error('bad ws url')); return; }
    const host = m[1], port = Number(m[2]), p = m[3];
    const key = crypto.randomBytes(16).toString('base64');
    const sock = net.connect(port, host);
    this._sock = sock;
    sock.setNoDelay(true);
    sock.on('error', (e) => this._fail(e));
    sock.on('close', () => { this.readyState = 3; this._emit('close', {}); });
    sock.on('connect', () => {
      sock.write(
        `GET ${p} HTTP/1.1\r\nHost: ${host}:${port}\r\nUpgrade: websocket\r\n`
        + `Connection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`
      );
    });
    let handshaken = false;
    sock.on('data', (chunk) => {
      this._buf = Buffer.concat([this._buf, chunk]);
      if (!handshaken) {
        const i = this._buf.indexOf('\r\n\r\n');
        if (i < 0) return;
        const head = this._buf.slice(0, i).toString('latin1');
        this._buf = this._buf.slice(i + 4);
        handshaken = true;
        if (!/^HTTP\/1\.1 101/.test(head)) {
          this._fail(new Error('handshake failed: ' + head.split('\r\n')[0]));
          return;
        }
        this.readyState = 1;
        this._emit('open', {});
      }
      this._read();
    });
  }

  _read() {
    for (;;) {
      const b = this._buf;
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0;
      const opcode = b[0] & 0x0f;
      const masked = (b[1] & 0x80) !== 0;
      let len = b[1] & 0x7f;
      let off = 2;
      if (len === 126) {
        if (b.length < 4) return;
        len = b.readUInt16BE(2); off = 4;
      } else if (len === 127) {
        if (b.length < 10) return;
        len = b.readUInt32BE(2) * 4294967296 + b.readUInt32BE(6); off = 10;
      }
      let mask = null;
      if (masked) {
        if (b.length < off + 4) return;
        mask = b.slice(off, off + 4); off += 4;
      }
      if (b.length < off + len) return;
      const payload = Buffer.from(b.slice(off, off + len));
      this._buf = b.slice(off + len);
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      this._frame(fin, opcode, payload);
    }
  }

  _frame(fin, opcode, payload) {
    if (opcode === 0x8) { this.close(); return; }
    if (opcode === 0x9) { this._write(0xA, payload); return; }
    if (opcode === 0xA) return;
    if (opcode === 0x0) this._frags.push(payload);
    else this._frags = [payload];
    if (!fin) return;
    const all = Buffer.concat(this._frags);
    this._frags = [];
    this._emit('message', { data: all.toString('utf8') });
  }

  _write(opcode, payload) {
    const sock = this._sock;
    if (!sock || sock.destroyed) return;
    const len = payload.length;
    let head;
    if (len < 126) {
      head = Buffer.alloc(2);
      head[1] = 0x80 | len;
    } else if (len < 65536) {
      head = Buffer.alloc(4);
      head[1] = 0x80 | 126;
      head.writeUInt16BE(len, 2);
    } else {
      head = Buffer.alloc(10);
      head[1] = 0x80 | 127;
      head.writeUInt32BE(Math.floor(len / 4294967296), 2);
      head.writeUInt32BE(len >>> 0, 6);
    }
    head[0] = 0x80 | opcode;
    const mask = crypto.randomBytes(4);
    const body = Buffer.alloc(len);
    for (let i = 0; i < len; i++) body[i] = payload[i] ^ mask[i & 3];
    try { sock.write(Buffer.concat([head, mask, body])); } catch (e) { this._fail(e); }
  }

  send(data) { this._write(0x1, Buffer.from(String(data), 'utf8')); }

  close() {
    if (this.readyState >= 2) return;
    this.readyState = 2;
    try { this._write(0x8, Buffer.alloc(0)); this._sock.end(); } catch (e) {}
    this.readyState = 3;
    this._emit('close', {});
  }

  _fail(e) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    try { this._sock && this._sock.destroy(); } catch (_) {}
    this._emit('error', e);
    this._emit('close', {});
  }
}

module.exports = MiniWebSocket;
