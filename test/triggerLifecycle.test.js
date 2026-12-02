const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const typescript = require('typescript');

test('manual trigger waits for the initial read before it can be closed', async () => {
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
  const response = await trigger.trigger.call(context);

  let finished = false;
  const initialRead = response.manualTriggerFunction().then(() => {
    finished = true;
  });
  await new Promise((next) => setImmediate(next));
  assert.equal(finished, false);
  assert.equal(connection.closed, false);

  resolve({ val: '444' });
  await initialRead;
  assert.equal(finished, true);
  assert.deepEqual(emitted, [[[{ json: { val: '444' } }]]]);

  await response.closeFunction();
  assert.equal(connection.closed, true);
});
