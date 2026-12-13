// Tests intentionally load the TypeScript build output.
/* eslint-disable node/no-unpublished-require, no-underscore-dangle */

'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { Duplex } = require('node:stream');

/** FC03/FC04 response with the given register values, whatever was asked. */
function registerResponse(request, values) {
  const response = Buffer.alloc(9 + values.length * 2);
  request.copy(response, 0, 0, 8);
  response.writeUInt16BE(3 + values.length * 2, 4);
  response[8] = values.length * 2;
  values.forEach((value, i) => response.writeUInt16BE(value, 9 + i * 2));
  return response;
}

/** FC01 response with the given data bytes. */
function coilResponse(request, bytes) {
  const response = Buffer.alloc(9 + bytes.length);
  request.copy(response, 0, 0, 8);
  response.writeUInt16BE(3 + bytes.length, 4);
  response[8] = bytes.length;
  bytes.forEach((byte, i) => {
    response[9 + i] = byte;
  });
  return response;
}

/** Echo of a write request with another address and/or value. */
function changedEcho(request, { address, value }) {
  const response = Buffer.from(request);
  if (address !== undefined) response.writeUInt16BE(address, 8);
  if (value !== undefined) response.writeUInt16BE(value, 10);
  return response;
}

// Fake bridge: answers FC01/FC03/FC04 from a value map and echoes writes.
// `override(request)` may return another response, to imitate a gateway that
// hands an answer to the wrong request.
class FakeBridge extends Duplex {
  constructor() {
    super({ allowHalfOpen: true });
    this.values = new Map();
    this.override = null;
  }

  _read() {}

  _write(payload, encoding, callback) {
    const request = Buffer.from(payload);
    queueMicrotask(() => this.reply(request));
    callback();
  }

  connect() {
    setImmediate(() => {
      if (!this.destroyed) this.emit('connect');
    });
    return this;
  }

  setKeepAlive() {
    return this;
  }

  setTimeout() {
    return this;
  }

  reply(request) {
    if (this.destroyed) return;
    const custom = this.override ? this.override(request) : null;
    if (custom) {
      this.push(custom);
      return;
    }
    const fc = request[7];
    const start = request.readUInt16BE(8);
    if (fc === 3 || fc === 4) {
      const count = request.readUInt16BE(10);
      this.push(registerResponse(request, Array.from({ length: count }, (_, i) => this.values.get(start + i) ?? 0)));
    } else if (fc === 1) {
      this.push(coilResponse(request, [this.values.get(start) ? 1 : 0]));
    } else {
      if (fc === 6) this.values.set(start, request.readUInt16BE(10));
      this.push(request);
    }
  }
}

function loadTransport(path) {
  const originalLoad = Module._load;
  Module._load = function load(request, parent, isMain) {
    if (request === 'net') return { Socket: FakeBridge };
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    // eslint-disable-next-line import/no-dynamic-require, global-require
    return require(path).ModbusTcpService;
  } finally {
    Module._load = originalLoad;
  }
}

const Aurora3Transport = loadTransport('../../.homeybuild/lib/aurora3/protocol/modbus-tcp-service');

async function connected(t, Transport = Aurora3Transport, config = {}) {
  const service = new Transport({
    host: 'bridge.invalid',
    timeoutMs: 200,
    batchDelayMs: 0,
    mismatchPauseMs: 0,
    ...config,
  });
  const errors = [];
  service.on('error', (err, context) => errors.push({ err, context }));
  t.after(() => service.destroy());
  await service.connect();
  return { service, bridge: service.socket, errors };
}

test('Aurora III: FC03 and FC04 answers with the wrong length are rejected', async (t) => {
  const { service, bridge } = await connected(t, Aurora3Transport);
  bridge.values.set(100, 5);
  bridge.override = (request) => registerResponse(request, [1, 2, 3, 4]);

  await assert.rejects(service.readHoldingRegisters(100, 2), { name: 'ModbusResponseMismatchError' });
  await assert.rejects(service.readInputRegisters(200, 1), { name: 'ModbusResponseMismatchError' });
  assert.equal(service.cache.has(100), false);
  assert.equal(service.getResponseStats().mismatches, 2);
  assert.equal(service.getResponseStats().lastMismatch.fc, 4);
});

test('Aurora III: a write with a different echo is rejected', async (t) => {
  const { service, bridge } = await connected(t, Aurora3Transport);
  bridge.override = (request) => (request[7] === 6 ? changedEcho(request, { value: 1 }) : null);

  bridge.values.set(300, 7);
  await service.readHoldingRegisters(300, 1);
  await assert.rejects(service.writeSingleRegister(300, 2), { name: 'ModbusResponseMismatchError' });
  assert.equal(service.cache.get(300), 7);
});
