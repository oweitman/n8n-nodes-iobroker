const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const { WebSocketServer } = require('ws');
const { IoBrokerApi } = require('../dist/credentials/IoBrokerApi.credentials.js');

test('credential test authenticates with ioBroker and closes its socket', { timeout: 5000 }, async () => {
  const server = http.createServer((request, response) => {
    if (request.url !== '/oauth/token' || request.method !== 'POST') {
      response.writeHead(404);
      response.end();
      return;
    }
    let body = '';
    request.on('data', (chunk) => {
      body += chunk;
    });
    request.on('end', () => {
      const credentials = new URLSearchParams(body);
      if (credentials.get('username') === 'test' && credentials.get('password') === 'correct') {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ access_token: 'test-token' }));
      } else {
        response.writeHead(401, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ error: 'invalid_grant' }));
      }
    });
  });
  const websocketServer = new WebSocketServer({ server });
  let resolveClosed;
  const closed = new Promise((resolve) => {
    resolveClosed = resolve;
  });
  websocketServer.on('connection', (socket, request) => {
    assert.equal(new URL(request.url, 'http://localhost').searchParams.get('token'), 'test-token');
    socket.on('close', resolveClosed);
    socket.send(JSON.stringify([0, 0, '___ready___']));
    socket.on('message', (message) => {
      const [type, id, name] = JSON.parse(String(message));
      if (type === 3 && name === 'authenticate') {
        socket.send(JSON.stringify([3, id, null, [true, true]]));
      }
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const credential = new IoBrokerApi();
  const data = {
    host: '127.0.0.1',
    port: server.address().port,
    protocol: 'http',
    username: 'test',
    password: 'correct',
  };
  try {
    assert.deepEqual(await credential.test({ data }), {
      status: 'OK',
      message: 'Connection successful!',
    });
    await closed;
    const rejected = await credential.test({ data: { ...data, password: 'incorrect' } });
    assert.equal(rejected.status, 'Error');
    assert.match(rejected.message, /authentication failed/i);
  } finally {
    websocketServer.close();
    server.close();
  }
});
