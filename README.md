# n8n-nodes-iobroker

Community nodes for **n8n** to integrate **ioBroker** into your workflows:

- event triggers (states/objects/logs),
- reading (states, objects, files, logs, enums), and
- writing (states/objects/logs).

Connections opened for executions, option loading, and credential tests are closed after use.
Trigger connections remain open while the workflow is active, reconnect after a dropped socket,
and close when the workflow stops.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/reference/license/) workflow automation platform.

**Contents:**

- [Installation](#installation)
- [Supported nodes & operations](#supported-nodes--operations)
- [Credentials](#credentials)
- [Compatibility](#compatibility)
- [Quick start & examples](#quick-start--examples)
- [Resources](#resources)
- [Version history](#version-history)
- [License](#license)

---

## Installation

Follow the official guide for community nodes:
➡️ **[Install n8n community nodes](https://docs.n8n.io/integrations/community-nodes/installation/)**

Then, in n8n go to **Settings → Community Nodes** and add this package.

For N8N v3, you must enable the following environment variables in your Docker Compose file:

- N8N_COMMUNITY_PACKAGES_ENABLED=true
- N8N_UNVERIFIED_PACKAGES_ENABLED=true

---

## Supported nodes & operations

This package provides three nodes:

### 1) **ioBroker Trigger** (`ioBrokerTrigger`)

Reacts to ioBroker events and starts your workflow.
State and object triggers emit the current value when the workflow starts, if one exists. The
log trigger emits the latest entry if it matches its filters. Later matching events start further
executions.

- **Type = `state`**: trigger on state changes (by OID)
- **Type = `object`**: trigger on object changes
- **Type = `log`**: trigger on new log entries (optionally filtered by level/instance)
- File events are not supported.

### 2) **ioBroker Read** (`ioBrokerRead`)

Reads data from ioBroker.

New nodes use **Resource** (`Data` or `Structure`) and **Operation**. Existing version 1
workflows keep their **Type** parameter and continue to run without migration.

- **Operation = `state`**: read a state, returned under its requested ID
- **Operation = `object`**: read an object, returned under its requested ID
- **Operation = `file`**: read a file from an ioBroker namespace; text is returned as `content`, and binary data as `binary.file`
- **Operation = `log`**: return `{ "logs": [...] }`, optionally filtered by level and instance
- **Operation = `rooms` / `functions`**: return `{ "enums": [...] }` in a chosen language; optionally include icons or omit empty enums
- **Operation = `devices`**: return `{ "devices": [[...]] }` from the device object view

### 3) **ioBroker Output** (`ioBrokerOutput`)

Writes data to ioBroker.

New nodes use **Operation**. Existing version 1 workflows keep their **Type** parameter.

- **Operation = `state`**: set a state (with validation for number, boolean, and string values)
- **Operation = `object`**: set an object (expects a JSON object)
- **Operation = `log`**: write a message at the selected log level

Output passes the input items through after writing. File writes are not supported.

---

## Credentials

- **protocol** – `http` or `https`
- **host** – hostname or IP of your ioBroker system
- **port** – Admin API/WebSocket port (normally **8081**; may differ by setup)
- **username/password** – optional credentials when authentication is enabled in the ioBroker
  Admin instance

Use **Test connection** in the n8n credential editor to verify the settings. On success you’ll see
**“Connection successful!”** A connection attempt times out after about eight seconds.

The test opens an ioBroker Admin WebSocket connection, checks authentication, and closes it.

When username and password are configured, the node requests an OAuth access token from the Admin
instance and uses it for the WebSocket connection. Both fields must be provided together.
Use the protocol and port configured on your Admin instance; an HTTPS port can differ from its
HTTP port.

---

## Compatibility

- **n8n:** developed and tested with 2.49.9; the nodes were also tested in a self-hosted 3.4.2
  instance
- **ioBroker:** Admin WebSocket API; validate against your Admin version
- **Node.js:** 24 or newer

The nodes use Node.js native WebSocket and fetch to reach ioBroker Admin. The installed package
has no runtime dependencies.

For local development, select the Node.js version from `.node-version`, then run `npm install`,
`npm run build`, and `npm start`. The start script uses the locally installed n8n version.

If the ioBroker Admin HTTPS endpoint uses a certificate signed by a CA trusted in the Windows
certificate store, use `npm run start:system-ca` for local testing. This also applies to the OAuth
token request made with Node.js `fetch`. If the CA is not in the system store, provide its PEM
certificate before starting n8n in PowerShell instead:

```powershell
$env:NODE_EXTRA_CA_CERTS = 'C:\path\to\iobroker-ca.pem'
npm start
```

Restart n8n after changing the certificate setting; Node.js reads the extra CA file at process
startup. The certificate must also match the hostname used in the ioBroker credential.

For a local test against a self-signed endpoint, `npm run start:insecure-tls` disables Node.js TLS
certificate validation for that n8n process. This applies to every HTTPS and WSS request made by
that process, including the ioBroker token request and WebSocket. Stop this process after testing;
`npm start` keeps normal certificate validation.

If your setup uses a reverse proxy or custom port, use the externally reachable Admin host and port
in the credential.

---

## Quick start & examples

### A) “When a state changes, then …”

1. **ioBroker Trigger**
   - Type: `state`
   - Object ID (OID): `javascript.0.myState`

2. Add any follow-up node (HTTP Request, Email, Slack, …)

**Example output (`state`):**

```json
[
  {
    "val": "777",
    "ack": false,
    "ts": 1756682030035,
    "q": 0,
    "from": "system.adapter.admin.0",
    "user": "system.user.admin",
    "lc": 1756682030035
  }
]
```

### B) Read and filter logs

1. **ioBroker Read**
   - Resource: `Data`; Operation: `Logs`
   - Number of Logs: `50`
   - Log Level: `warn`
   - Instance: `javascript.0`

2. **IF** node: check `{{$json.logs[0].level}} === "info"`

**Example output (`log`):**

```json
{
  "logs": [
    {
      "line": "2025-01-01 00:00:00.000  - \u001b[32minfo\u001b[39m: admin.0 (157) ==> Connected system.user.admin from ::ffff:192.168.1.232",
      "timestamp": "2025-01-01 00:00:00.000",
      "level": "info",
      "instance": "admin.0",
      "process": "157",
      "message": "Connected system.user.admin from ::ffff:192.168.1.232"
    }
  ]
}
```

### C) Read rooms/functions/devices

**ioBroker Read:**

- Resource: `Structure`; Operation: `Rooms` (or `Functions` / `Devices`)
- Language: `de`
- With Icons: `true` (rooms/functions only)
- Ignore Empty Items: `true` (rooms/functions only)

**Output (simplified):**

```json
[
  {
    "enums": [
      {
        "id": "enum.rooms.living_room",
        "name": "Livingroom",
        "color": "",
        "items": []
      },
      {
        "id": "enum.rooms.kitchen",
        "name": "Kitchen",
        "color": "",
        "items": [
          {
            "id": "0_userdata.0.test",
            "type": "state",
            "name": "test",
            "stateType": "object",
            "role": "state"
          },
          {
            "id": "alias.0.Devicetest",
            "type": "channel",
            "name": "Devicetest",
            "role": "light"
          }
        ]
      },
      {
        "id": "enum.rooms.kitchen.gym",
        "name": "Gym",
        "color": "",
        "items": []
      }
    ]
  }
]
```

### D) Safe state write (with type checks)

**ioBroker Output:**

- Operation: `State`
- OID: `javascript.0.myStateNumber`
- Value: `{"val": 12.5, "ack": false}`
  _(or plain `12.5` — auto-converted if the object has `common.type === "number"`)_

---

## Resources

- n8n: **[Community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)**
- ioBroker: **[Project & docs](https://www.iobroker.net/)** (site/forum)

---

## Version history

- **1.1.0**

  - Fix error from verification process.

- **1.0.0**

  - Version that was submitted to n8n

- **0.8.0**

  - Release for final verification process

- **0.8.0-beta.0**

  - Prepare nodes for the verification process and testing

- **0.7.0**
  - include PR #7 from bloop16/bloop-herbert-bot
  - update packages
  - fix error in trigger nodes (missing destroy)
  - test with auth and noauth connection
  - adjust build process

- **0.6.0**
  - Added authenticated ioBroker connections using OAuth access tokens
  - Added bounded connection attempts, credential tests, and actionable timeout errors
  - Improved device reads and support for common ioBroker log formats
  - Updated the package for n8n v2

- **0.1.0**
  - Initial public release
  - Nodes: **ioBroker Trigger**, **ioBroker Read**, **ioBroker Output**
  - Trigger: logs/states/objects; Read: states/objects/files/logs/rooms/functions/devices; Output: states/objects/logs
  - `file` trigger/write scaffolded (not enabled yet)
  - This is an alpha release only for testing purpose

---

## License

**MIT** – see `LICENSE`.
