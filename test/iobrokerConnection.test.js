const assert = require('node:assert/strict');
const test = require('node:test');
const { SocketClient } = require('@iobroker/socket-client-backend');

const {
  IobrokerConnection,
  getConnectionTimeoutError,
  getFatalSocketError,
  getIobrokerAccessToken,
  prepareIobrokerNodeEnvironment,
} = require('../dist/nodes/Iobroker/iobrokerConnection.js');

test('device reads tolerate missing common data and translated names', async () => {
  const iobroker = new IobrokerConnection();
  iobroker.connection = {
    getObjectViewSystem: async () => ({
      'system.adapter.complete.0': {
        _id: 'system.adapter.complete.0',
        type: 'device',
        common: { name: { en: 'Complete device' } },
      },
      'system.adapter.unnamed.0': {
        _id: 'system.adapter.unnamed.0',
        type: 'device',
        common: {},
      },
      'system.adapter.without-common.0': {
        _id: 'system.adapter.without-common.0',
        type: 'device',
      },
    }),
  };

  const devices = await iobroker.readEnum('devices', 'de');

  assert.deepEqual(
    devices.map(({ id, name }) => ({ id, name })),
    [
      { id: 'system.adapter.complete.0', name: 'Complete device' },
      { id: 'system.adapter.unnamed.0', name: '0' },
      { id: 'system.adapter.without-common.0', name: '0' },
    ],
  );
});

test('log reads accept ioBroker log variants and apply optional filters', async () => {
  const iobroker = new IobrokerConnection();
  iobroker.currentHost = 'system.host.test';
  iobroker.connection = {
    getLogs: async () => [
      '2026-01-03 13:06:57.287  - \u001b[32minfo\u001b[39m: admin.1 (157) ==> Connected',
      '2026-01-03 13:06:58.287 - warn: javascript.0 (158) Script warning',
      '2026-01-03 13:06:59.287 - error: my-adapter.2 (159) <== Failed request',
      'not an ioBroker log line',
    ],
  };

  const allLogs = await iobroker.getLogs('', '', 200);
  assert.equal(allLogs.length, 3);
  assert.deepEqual(
    allLogs.map(({ level, instance, message }) => ({ level, instance, message })),
    [
      { level: 'info', instance: 'admin.1', message: 'Connected' },
      { level: 'warn', instance: 'javascript.0', message: 'Script warning' },
      { level: 'error', instance: 'my-adapter.2', message: 'Failed request' },
    ],
  );

  const instanceLogs = await iobroker.getLogs('', 'javascript.0', 200);
  assert.equal(instanceLogs.length, 1);
  assert.equal(instanceLogs[0].message, 'Script warning');

  const errorLogs = await iobroker.getLogs('error', '', 200);
  assert.equal(errorLogs.length, 1);
  assert.equal(errorLogs[0].instance, 'my-adapter.2');
});

test('authentication requests an ioBroker OAuth token without exposing credentials in the URL', async () => {
  let request;
  const token = await getIobrokerAccessToken(
    'iobroker.local',
    8081,
    'test user',
    'secret&value',
    'https',
    async (url, options) => {
      request = { url, options };
      return new Response(JSON.stringify({ access_token: 'access-token' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  );

  assert.equal(token, 'access-token');
  assert.equal(request.url, 'https://iobroker.local:8081/oauth/token');
  assert.equal(request.options.method, 'POST');
  assert.equal(request.url.includes('secret'), false);
  assert.equal(request.options.body.get('username'), 'test user');
  assert.equal(request.options.body.get('password'), 'secret&value');
  assert.equal(request.options.body.get('client_id'), 'ioBroker');
});

test('authentication rejects incomplete credentials', async () => {
  await assert.rejects(
    getIobrokerAccessToken('iobroker.local', 8081, 'test', ''),
    /Both username and password are required/,
  );
});

test('Node environment provides browser location fields required by socket reauthentication', () => {
  prepareIobrokerNodeEnvironment('iobroker.local', 8081, 'http');

  assert.equal(globalThis.location.href, 'http://iobroker.local:8081/');
  assert.equal(globalThis.location.search, '');
  assert.equal(globalThis.location.hash, '');
});

test('socket authentication errors are fatal regardless of their value type', () => {
  assert.match(getFatalSocketError('User not authorized').message, /User not authorized/);
  assert.match(getFatalSocketError(new Error('Authenticate timeout')).message, /Authenticate timeout/);
  assert.equal(getFatalSocketError(undefined), undefined);
  assert.equal(getFatalSocketError({ code: 'temporary' }), undefined);
});

test('connection timeouts explain when credentials may be required', () => {
  assert.equal(
    getConnectionTimeoutError('iobroker.local', 8081, 15000, false).message,
    'ioBroker connection to iobroker.local:8081 timed out after 15 seconds. If ioBroker Admin authentication is enabled, enter a username and password.',
  );
  assert.match(
    getConnectionTimeoutError('iobroker.local', 8081, 7500, true).message,
    /Check the username and password/,
  );
});

test('destroy closes the WebSocket without reconnecting after its close event', async () => {
  class FakeWebSocket {
    close() {
      setImmediate(() => this.onclose?.({ code: 3001 }));
    }
  }

  const socketClient = new SocketClient();
  socketClient.connect('ws://localhost:8081', {
    WebSocket: FakeWebSocket,
    connectTimeout: 1000,
    connectInterval: 10,
  });
  let reconnects = 0;
  socketClient.connect = () => {
    reconnects++;
    return socketClient;
  };

  const iobroker = new IobrokerConnection();
  iobroker.socketClient = socketClient;
  iobroker.connection = {};
  iobroker.connected = true;
  iobroker.destroy();

  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(reconnects, 0);
  assert.equal(iobroker.connection, null);
  assert.equal(iobroker.connected, false);
});

test('state registration waits for the underlying initial read', async () => {
  const { promise, resolve } = Promise.withResolvers();
  const iobroker = new IobrokerConnection();
  iobroker.connection = { subscribeStateAsync: () => promise };

  let registered = false;
  const registration = iobroker.registerStateHandler('test.0.state', () => {}).then(() => {
    registered = true;
  });
  await Promise.resolve();
  assert.equal(registered, false);

  resolve();
  await registration;
  assert.equal(registered, true);
});

test('destroy uses the AdminConnection cleanup when available', () => {
  const iobroker = new IobrokerConnection();
  let destroyed = 0;
  iobroker.connection = { destroy: () => destroyed++ };
  iobroker.socketClient = { destroy: () => assert.fail('transport cleanup called twice') };

  iobroker.destroy();

  assert.equal(destroyed, 1);
  assert.equal(iobroker.connection, null);
  assert.equal(iobroker.socketClient, null);
});
