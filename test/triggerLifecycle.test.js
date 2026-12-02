const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const typescript = require('typescript');

test('trigger emits its initial value once before activation completes', async () => {
  const { promise, resolve } = Promise.withResolvers();
  let connection;
  class FakeConnection {
    constructor() {
      connection = this;
      this.closed = false;
    }
    async connect() {}
    async registerStateHandler() {}
    async unregisterStateHandler() {}
    getState() {
      return promise;
    }
    destroy() {
      this.closed = true;
    }
  }

  const source = fs.readFileSync('nodes/Iobroker/IoBrokerTrigger.node.ts', 'utf8');
  const compiled = typescript.transpileModule(source, {
    compilerOptions: { module: typescript.ModuleKind.CommonJS },
  }).outputText;
  const triggerModule = { exports: {} };
  const load = (name) =>
    name === './iobrokerConnection' ? { IobrokerConnection: FakeConnection } : require(name);
  new Function('require', 'module', 'exports', compiled)(
    load,
    triggerModule,
    triggerModule.exports,
  );

  const emitted = [];
  const context = {
    getCredentials: async () => ({ host: 'localhost', port: 8081, protocol: 'https' }),
    getNodeParameter: (name) => (name === 'type' ? 'state' : 'test.0.state'),
    emit: (data) => emitted.push(data),
    helpers: { returnJsonArray: (value) => [{ json: value }] },
  };
  const trigger = new triggerModule.exports.IoBrokerTrigger();
  let finished = false;
  const activation = trigger.trigger.call(context).then((response) => {
    finished = true;
    return response;
  });
  await new Promise((next) => setImmediate(next));
  assert.equal(finished, false);
  assert.equal(connection.closed, false);

  resolve({ val: '444' });
  const response = await activation;
  assert.equal(finished, true);
  assert.deepEqual(emitted, [[[{ json: { val: '444' } }]]]);

  await response.manualTriggerFunction();
  assert.equal(emitted.length, 1);

  await response.closeFunction();
  assert.equal(connection.closed, true);
});

test('log trigger applies level and instance filters to live events', async () => {
  let logHandler;
  class FakeConnection {
    async connect() {}
    async registerLogHandler(handler) {
      logHandler = handler;
    }
    async unregisterLogHandler() {}
    async getLogs() {
      return [];
    }
    destroy() {}
  }
  const source = fs.readFileSync('nodes/Iobroker/IoBrokerTrigger.node.ts', 'utf8');
  const compiled = typescript.transpileModule(source, {
    compilerOptions: { module: typescript.ModuleKind.CommonJS },
  }).outputText;
  const triggerModule = { exports: {} };
  const load = (name) =>
    name === './iobrokerConnection' ? { IobrokerConnection: FakeConnection } : require(name);
  new Function('require', 'module', 'exports', compiled)(
    load,
    triggerModule,
    triggerModule.exports,
  );

  const emitted = [];
  const context = {
    getCredentials: async () => ({ host: 'localhost', port: 8081, protocol: 'http' }),
    getNodeParameter: (name) => ({ type: 'log', level: 'warn', instance: 'admin.0' })[name],
    emit: (data) => emitted.push(data),
    helpers: { returnJsonArray: (value) => [{ json: value }] },
  };
  const trigger = new triggerModule.exports.IoBrokerTrigger();
  const response = await trigger.trigger.call(context);
  logHandler({ severity: 'info', from: 'admin.0', message: 'wrong level' });
  logHandler({ severity: 'warn', from: 'javascript.0', message: 'wrong instance' });
  logHandler({ severity: 'warn', from: 'admin.0', message: 'matching log' });
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0][0][0].json.message, 'matching log');
  await response.closeFunction();
});
