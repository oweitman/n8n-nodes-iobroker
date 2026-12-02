const { NativeIoBrokerSocket } = require('../../dist/nodes/Iobroker/nativeIoBrokerSocket.js');

const [host, portText, stateId, idleText] = process.argv.slice(2);
if (!host || !portText || !stateId) {
  throw new Error(
    'Usage: node spikes/verification-connection/runProductionLive.js HOST PORT STATE_ID [IDLE_MS]',
  );
}

async function main() {
  const client = new NativeIoBrokerSocket();
  let original;
  let changed = false;
  try {
    await client.connect(host, Number(portText));
    original = await client.getState(stateId);
    if (!original || typeof original.val !== 'string') {
      throw new Error('The test state must exist and contain a string value');
    }
    console.log('Connected; test state is readable');

    const marker = `n8n-verification-${Date.now()}`;
    const received = Promise.withResolvers();
    await client.subscribeState(stateId, (state) => {
      if (state?.val === marker) received.resolve();
    });
    const signal = AbortSignal.timeout(6000);
    const onAbort = () => received.reject(new Error('No matching state event received'));
    if (idleText) {
      await new Promise((resolve) => setTimeout(resolve, Number(idleText)));
      console.log('Subscription idle period completed');
    }
    signal.addEventListener('abort', onAbort, { once: true });
    changed = true;
    await client.setState(stateId, { val: marker, ack: false });
    await received.promise;
    signal.removeEventListener('abort', onAbort);
    console.log('Subscribed state change received');
  } finally {
    try {
      if (changed) {
        await client.setState(stateId, { val: original.val, ack: original.ack });
        const restored = await client.getState(stateId);
        if (restored?.val !== original.val) throw new Error('Could not restore the test state');
        console.log('Original test value restored');
      }
    } finally {
      client.close();
      console.log('Socket closed');
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
