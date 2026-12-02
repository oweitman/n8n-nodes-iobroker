const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const { WebSocketServer } = require('ws');
const { NativeIoBrokerSocket } = require('../dist/nodes/Iobroker/nativeIoBrokerSocket.js');

test('native transport authenticates, reads, subscribes, and closes', async () => {
  let tokenRequest = false;
  let socketToken = '';
  let socketClosed = false;
  const server = http.createServer((request, response) => {
    if (request.url === '/oauth/token' && request.method === 'POST') {
      tokenRequest = true;
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ access_token: 'probe-token' }));
    } else {
      response.writeHead(404);
      response.end();
    }
  });
  const websocketServer = new WebSocketServer({ server });
  websocketServer.on('connection', (socket, request) => {
    socketToken = new URL(request.url, 'http://localhost').searchParams.get('token');
    socket.on('close', () => {
      socketClosed = true;
    });
    socket.send(JSON.stringify([0, 0, '___ready___']));
    socket.on('message', (message) => {
      const [type, id, name, args] = JSON.parse(String(message));
      if (type === 3 && name === 'authenticate') {
        socket.send(JSON.stringify([3, id, null, [true, true]]));
      } else if (type === 3 && name === 'getState') {
        assert.deepEqual(args, ['0_userdata.0.n8n.test1']);
        socket.send(JSON.stringify([3, id, null, [null, { val: 'initial' }]]));
      } else if (type === 3 && name === 'setState') {
        assert.deepEqual(args, ['0_userdata.0.n8n.test1', { val: 'changed', ack: false }]);
        socket.send(JSON.stringify([3, id, null, [null]]));
        socket.send(
          JSON.stringify([0, 0, 'stateChange', ['0_userdata.0.n8n.test1', { val: 'changed' }]]),
        );
      } else if (type === 0 && name === 'subscribe') {
        assert.deepEqual(args, [['0_userdata.0.n8n.test1']]);
      }
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const client = new NativeIoBrokerSocket();
  try {
    await client.connect('127.0.0.1', address.port, 'http', 'user', 'password');
    assert.equal(tokenRequest, true);
    assert.equal(socketToken, 'probe-token');
    assert.deepEqual(await client.getState('0_userdata.0.n8n.test1'), { val: 'initial' });
    let resolveState;
    const state = new Promise((resolve) => {
      resolveState = resolve;
    });
    await client.subscribeState('0_userdata.0.n8n.test1', resolveState);
    await client.setState('0_userdata.0.n8n.test1', { val: 'changed', ack: false });
    assert.deepEqual(await state, { val: 'changed' });
    client.close();
    await new Promise((resolve) => websocketServer.once('close', resolve).close());
    assert.equal(socketClosed, true);
  } finally {
    client.close();
    websocketServer.close();
    server.close();
  }
});

test('native transport reconnects and restores state subscriptions', async () => {
  let tokenRequests = 0;
  const server = http.createServer((request, response) => {
    assert.equal(request.url, '/oauth/token');
    tokenRequests++;
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ access_token: `token-${tokenRequests}` }));
  });
  const websocketServer = new WebSocketServer({ server });
  let connections = 0;
  websocketServer.on('connection', (socket, request) => {
    connections++;
    const connectionNumber = connections;
    assert.equal(new URL(request.url, 'http://localhost').searchParams.get('token'), `token-${connectionNumber}`);
    socket.send(JSON.stringify([0, 0, '___ready___']));
    socket.on('message', (message) => {
      const [type, id, name, args] = JSON.parse(String(message));
      if (type === 3 && name === 'authenticate') {
        socket.send(JSON.stringify([3, id, null, [true, true]]));
      } else if (type === 0 && name === 'subscribe') {
        assert.deepEqual(args, [['0_userdata.0.n8n.test1']]);
        if (connectionNumber === 1) {
          socket.close();
        } else {
          socket.send(
            JSON.stringify([0, 0, 'stateChange', ['0_userdata.0.n8n.test1', { val: 'after reconnect' }]]),
          );
        }
      }
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const client = new NativeIoBrokerSocket();
  const state = Promise.withResolvers();
  const timeout = AbortSignal.timeout(5000);
  timeout.addEventListener('abort', () => state.reject(new Error('Reconnect event not received')), {
    once: true,
  });
  try {
    await client.connect('127.0.0.1', server.address().port, 'http', 'user', 'password');
    await client.subscribeState('0_userdata.0.n8n.test1', state.resolve);
    assert.deepEqual(await state.promise, { val: 'after reconnect' });
    assert.equal(connections, 2);
    assert.equal(tokenRequests, 2);
  } finally {
    client.close();
    websocketServer.close();
    server.close();
  }
});

test('native transport enables and disables ioBroker log delivery', async () => {
  const server = http.createServer();
  const websocketServer = new WebSocketServer({ server });
  const logFlags = [];
  websocketServer.on('connection', (socket) => {
    socket.send(JSON.stringify([0, 0, '___ready___']));
    socket.on('message', (message) => {
      const [type, id, name, args] = JSON.parse(String(message));
      if (type !== 3) return;
      if (name === 'authenticate') {
        socket.send(JSON.stringify([3, id, null, [true, true]]));
      } else if (name === 'requireLog') {
        logFlags.push(args[0]);
        socket.send(JSON.stringify([3, id, null, [null]]));
        if (args[0]) {
          socket.send(JSON.stringify([0, 0, 'log', [{ severity: 'info', message: 'test log' }]]));
        }
      }
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const client = new NativeIoBrokerSocket();
  const received = Promise.withResolvers();
  try {
    await client.connect('127.0.0.1', server.address().port);
    await client.registerLogHandler(received.resolve);
    assert.deepEqual(await received.promise, { severity: 'info', message: 'test log' });
    await client.unregisterLogHandler(received.resolve);
    assert.deepEqual(logFlags, [true, false]);
  } finally {
    client.close();
    websocketServer.close();
    server.close();
  }
});
