# Native ioBroker WebSocket connection proof of concept

`NativeIoBrokerSocket.ts` tests a connection design for n8n verification. It uses the Node.js 24
`WebSocket` and `fetch` APIs, has no package imports, and does not access environment variables or
the local file system. It is not used by the published nodes.

The proof of concept:

1. Requests an OAuth access token from `/oauth/token` when a username and password are supplied.
2. Opens the Admin WebSocket with the token in the connection query and waits for `___ready___`.
3. Checks `authenticate`, reads a state with `getState`, subscribes with `subscribe`, handles
   `stateChange`, responds to protocol pings, and closes without reconnecting.

The existing public node names, credential fields, parameters, and output shapes are unaffected.
The production implementation would need additional commands, subscription types, token refresh,
reconnect and heartbeat handling, plus a review of error mapping. The proof of concept only
demonstrates that the transport can satisfy the scanner's dependency and restricted-global rules.

## Verification

The local protocol test uses a mock ioBroker server and checks OAuth token handling, state read,
subscription delivery, write, and shutdown:

```powershell
node --test test/nativeIoBrokerSocketPrototype.test.js
```

The live probe reads a test state, subscribes, optionally waits, writes one marker, restores the
original value, and closes. Only use it with a state that may be changed temporarily:

```powershell
node spikes/verification-connection/runLive.js 192.168.1.81 8081 0_userdata.0.n8n.test1 20000
```

On 2026-12-02 both the mock test and the live probe passed. The live probe received a state
change after a 20-second idle period and restored the original value. The live instance did not
require credentials; OAuth was verified against the mock server only.

The official scanner was run on a temporary copy of the package with this TypeScript file under
`nodes/Iobroker/` and with runtime dependencies removed from that copy. It reported no findings
for `NativeIoBrokerSocket.ts`. The copied package as a whole still failed because its existing
nodes and compiled output were unchanged. The published package was not modified by the probe.
