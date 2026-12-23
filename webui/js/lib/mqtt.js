/* ============================================================================
 * mqtt.js — 最小 MQTT 3.1.1 over WebSocket 客户端（浏览器原生，无依赖）
 * ----------------------------------------------------------------------------
 * 支持：CONNECT/CONNACK、SUBSCRIBE(+SUBACK)、PUBLISH(qos0/1)、PINGREQ/PINGRESP、
 *       DISCONNECT、断线自动重连（指数退避）。
 * 说明：发布统一按 QoS0 处理（demo 够用）；重连使用退避；连接状态通过
 *       onStatus 回调上报。
 * ========================================================================== */
(function (global) {
  'use strict';

  var te = new TextEncoder();
  var td = new TextDecoder('utf-8');

  /* ---------- 基础工具 ---------- */
  function encodeUtf8(str) {
    return te.encode(String(str));
  }

  function decodeUtf8(bytes) {
    return td.decode(bytes);
  }

  /** 写入 2 字节大端 */
  function u16(bytes, off, val) {
    bytes[off] = (val >> 8) & 0xff;
    bytes[off + 1] = val & 0xff;
  }

  function readU16(bytes, off) {
    return (bytes[off] << 8) | bytes[off + 1];
  }

  /** MQTT 剩余长度可变字节编码 */
  function encodeRemainingLength(len) {
    var out = [];
    do {
      var digit = len % 128;
      len = Math.floor(len / 128);
      if (len > 0) digit |= 0x80;
      out.push(digit);
    } while (len > 0);
    return out;
  }

  function decodeRemainingLength(bytes, start) {
    var multiplier = 1, value = 0, i = start, digit;
    do {
      digit = bytes[i++];
      value += (digit & 0x7f) * multiplier;
      multiplier *= 128;
    } while ((digit & 0x80) !== 0);
    return { value: value, index: i };
  }

  function encodeString(str) {
    var raw = encodeUtf8(str);
    var out = new Uint8Array(2 + raw.length);
    u16(out, 0, raw.length);
    out.set(raw, 2);
    return out;
  }

  /** 规范化 broker 地址：缺协议补 wss://，缺路径补 /mqtt */
  function normalizeBroker(url) {
    var s = String(url || '').trim();
    if (!s) return '';
    if (!/^wss?:\/\//i.test(s)) {
      s = (window.location.protocol === 'https:' ? 'wss://' : 'ws://') + s;
    }
    try {
      var u = new URL(s);
      if (!u.pathname || u.pathname === '/') u.pathname = '/mqtt';
      return u.href;
    } catch (e) {
      return s;
    }
  }

  /** MQTT 主题通配符匹配：+ 单层，# 多层 */
  function matchTopic(pattern, topic) {
    if (pattern === topic) return true;
    if (pattern === '#') return true;
    var p = pattern.split('/');
    var t = topic.split('/');
    for (var i = 0; i < p.length; i++) {
      if (p[i] === '#') return true;
      if (i >= t.length) return false;
      if (p[i] === '+') continue;
      if (p[i] !== t[i]) return false;
    }
    return p.length === t.length;
  }

  /* ---------- MQTT 客户端 ---------- */
  function MqttClient(opts) {
    this.broker = normalizeBroker(opts.broker);
    this.clientId = opts.clientId || ('iiot_' + Math.random().toString(16).slice(2, 10));
    this.username = opts.username || '';
    this.password = opts.password || '';
    this.keepalive = opts.keepalive || 30;
    this.qos = opts.qos || 0;
    this.autoReconnect = opts.autoReconnect !== false;
    this.onStatus = opts.onStatus || function () {};
    this.onMessage = opts.onMessage || function () {};
    this.onConnack = opts.onConnack || function () {};

    this.ws = null;
    this.connected = false;
    this.connackReceived = false;
    this.manualClose = false;
    this.reconnectAttempts = 0;
    this.packetId = 1;
    this.pingTimer = null;
    this.reconnectTimer = null;
    this._onopen = null;
    this._onmessage = null;
    this._onclose = null;
    this._onerror = null;
  }

  MqttClient.prototype.connect = function () {
    if (!this.broker) {
      this.onStatus('error', 'Broker 地址为空');
      return;
    }
    this.manualClose = false;
    var self = this;
    try {
      var ws = new WebSocket(this.broker, ['mqtt']);
      this.ws = ws;
    } catch (e) {
      this.onStatus('error', '创建 WebSocket 失败: ' + e.message);
      this._scheduleReconnect();
      return;
    }

    this._onopen = function () {
      self._sendConnect();
    };
    this._onmessage = function (ev) {
      self._handlePacket(ev.data);
    };
    this._onclose = function () {
      self.connected = false;
      self.connackReceived = false;
      if (self.pingTimer) { clearInterval(self.pingTimer); self.pingTimer = null; }
      if (!self.manualClose) {
        self.onStatus('reconnecting', '连接断开，' + self._nextReconnectDelay() + 's 后重连');
        self._scheduleReconnect();
      } else {
        self.onStatus('closed', '连接已关闭');
      }
    };
    this._onerror = function () {
      self.onStatus('error', '连接异常');
    };

    ws.addEventListener('open', this._onopen);
    ws.addEventListener('message', this._onmessage);
    ws.addEventListener('close', this._onclose);
    ws.addEventListener('error', this._onerror);
  };

  MqttClient.prototype._nextReconnectDelay = function () {
    var delays = [1, 2, 4, 8, 15, 30];
    var d = delays[Math.min(this.reconnectAttempts, delays.length - 1)];
    this.reconnectAttempts++;
    return d;
  };

  MqttClient.prototype._scheduleReconnect = function () {
    var self = this;
    if (this.reconnectTimer || this.manualClose || !this.autoReconnect) return;
    var base = this._nextReconnectDelay();
    this.reconnectTimer = setTimeout(function () {
      self.reconnectTimer = null;
      self.onStatus('reconnecting', '正在重连…');
      self.connect();
    }, base * 1000);
  };

  MqttClient.prototype.close = function () {
    this.manualClose = true;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
    if (this.ws) {
      try {
        if (this.connected) this._sendPacket([0xe0, 0x00]); // DISCONNECT
        this.ws.close();
      } catch (e) { /* ignore */ }
      this.ws = null;
    }
    this.connected = false;
    this.onStatus('closed', '连接已关闭');
  };

  /* ---------- 发包 ---------- */
  MqttClient.prototype._sendPacket = function (bytes) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(bytes);
    }
  };

  MqttClient.prototype._sendConnect = function () {
    var self = this;
    var flags = 0x02; // Clean Session
    var payloadParts = [encodeString(this.clientId)];
    if (this.username) {
      flags |= 0x80;
      payloadParts.push(encodeString(this.username));
      if (this.password) {
        flags |= 0x40;
        payloadParts.push(encodeString(this.password));
      }
    }
    var payloadLen = 0;
    payloadParts.forEach(function (p) { payloadLen += p.length; });
    var vhLen = 10;
    var remLen = vhLen + payloadLen;
    var head = [0x10].concat(encodeRemainingLength(remLen));
    var fixed = new Uint8Array(head.length + vhLen + payloadLen);
    var o = 0;
    head.forEach(function (b) { fixed[o++] = b; });
    // Variable Header: protocol name "MQTT", level 4, flags, keepalive
    var proto = encodeString('MQTT');
    fixed.set(proto, o); o += proto.length;
    fixed[o++] = 0x04;
    fixed[o++] = flags;
    u16(fixed, o, this.keepalive); o += 2;
    payloadParts.forEach(function (p) { fixed.set(p, o); o += p.length; });
    this._sendPacket(fixed);
  };

  MqttClient.prototype.subscribe = function (topic, qos, cb) {
    if (!this.connected) return;
    var id = this.packetId++;
    var q = (qos === undefined ? this.qos : qos);
    var topicEnc = encodeString(topic);
    var remLen = 2 + topicEnc.length + 1;
    var out = new Uint8Array(1 + encodeRemainingLength(remLen).length + remLen);
    var o = 0;
    out[o++] = 0x82;
    var rl = encodeRemainingLength(remLen);
    rl.forEach(function (b) { out[o++] = b; });
    u16(out, o, id); o += 2;
    out.set(topicEnc, o); o += topicEnc.length;
    out[o] = q & 0x03;
    this._sendPacket(out);
    if (cb) cb(null);
  };

  MqttClient.prototype.publish = function (topic, payload, opts) {
    if (!this.connected) return;
    opts = opts || {};
    var qos = opts.qos === undefined ? this.qos : opts.qos;
    var retain = !!opts.retain;
    var payloadBytes = (typeof payload === 'string')
      ? encodeUtf8(payload)
      : (payload instanceof Uint8Array ? payload : encodeUtf8(JSON.stringify(payload)));
    var topicEnc = encodeString(topic);
    var qosFlag = (qos > 0) ? ((qos & 0x03) << 1) : 0;
    var flags = 0x30 | qosFlag | (retain ? 1 : 0);
    var remLen = topicEnc.length + payloadBytes.length;
    if (qos > 0) remLen += 2;
    var out = new Uint8Array(2 + encodeRemainingLength(remLen).length + remLen);
    var o = 0;
    out[o++] = flags;
    var rl = encodeRemainingLength(remLen);
    rl.forEach(function (b) { out[o++] = b; });
    out.set(topicEnc, o); o += topicEnc.length;
    if (qos > 0) { u16(out, o, this.packetId++); o += 2; }
    out.set(payloadBytes, o); o += payloadBytes.length;
    this._sendPacket(out);
  };

  /* ---------- 收包 ---------- */
  MqttClient.prototype._handlePacket = function (data) {
    var bytes;
    if (data instanceof ArrayBuffer) {
      bytes = new Uint8Array(data);
    } else if (data && data.byteLength !== undefined) {
      bytes = new Uint8Array(data.buffer || data);
    } else if (typeof data === 'string') {
      bytes = encodeUtf8(data);
    } else {
      return;
    }
    var self = this;
    var type = bytes[0] >> 4;
    var rl = decodeRemainingLength(bytes, 1);
    var body = bytes.subarray(rl.index, rl.index + rl.value);
    switch (type) {
      case 2: { // CONNACK
        if (body.length < 2) return;
        var code = body[1];
        this.connackReceived = true;
        if (code === 0) {
          this.connected = true;
          this.reconnectAttempts = 0;
          this.onStatus('connected', '已连接 ' + this.broker);
          this.onConnack(null, code);
          this._startPing();
        } else {
          this.onStatus('error', '连接被拒绝，返回码 ' + code);
          this.onConnack(new Error('CONNACK 返回码 ' + code), code);
          this.close();
        }
        break;
      }
      case 3: { // PUBLISH
        var idx = 0;
        var tlen = readU16(body, idx); idx += 2;
        var topic = decodeUtf8(body.subarray(idx, idx + tlen)); idx += tlen;
        var qosBit = (bytes[0] >> 1) & 0x03;
        if (qosBit > 0) idx += 2; // 跳过 packetId
        var payload = body.subarray(idx);
        if (qosBit === 1) { // PUBACK
          var ack = new Uint8Array(4);
          ack[0] = 0x40;
          ack[1] = 2;
          ack[2] = body[2];
          ack[3] = body[3];
          this._sendPacket(ack);
        }
        this.onMessage(topic, payload);
        break;
      }
      case 9: // SUBACK
      case 4: // PUBACK
      case 13: // PINGRESP
        break;
      default:
        break;
    }
  };

  MqttClient.prototype._startPing = function () {
    var self = this;
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(function () {
      if (self.connected && self.ws && self.ws.readyState === WebSocket.OPEN) {
        self._sendPacket(new Uint8Array([0xc0, 0x00])); // PINGREQ
      }
    }, Math.max(5000, this.keepalive * 1000 / 2));
  };

  var api = {
    MqttClient: MqttClient,
    matchTopic: matchTopic,
    normalizeBroker: normalizeBroker
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.MqttLib = api;
})(typeof window !== 'undefined' ? window : this);