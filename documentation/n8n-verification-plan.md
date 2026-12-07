# n8n community node verification plan

This document tracks the work needed to submit `n8n-nodes-iobroker` for n8n verification.
Complete the stages in order. Check off a task only after its stated result has been verified,
and add the date and evidence to the progress log below. Preserve existing node and credential
names, parameter names, and output shapes unless a change is explicitly approved.

## Baseline (2026-12-02)

- [x] Confirmed that npm `n8n-nodes-iobroker@0.7.0` and the public GitHub repository both belong
      to `oweitman`, and that the package uses the MIT license.
- [x] Ran `npm test`: build and all 11 tests passed. `npm run lint` passed.
- [x] Ran the official local scanner: 28 source errors, 10 package errors, and 3 warnings.
      The current package does **not** pass verification.
- [x] Added `npm run scan:verification` with scanner version `1.5.0` and confirmed that it runs
      and reports the expected current blockers.
- [x] Checked the node and credential source for direct access to environment variables or the
      local file system. No such access was found; ioBroker file reads use its remote API.
- [x] Checked the release path: `0.7.0` has no visible npm provenance attestation, and this
      repository has no GitHub Actions publish workflow.

The main blocker is the connection layer. Verified nodes cannot have runtime dependencies.
The scanner also rejects the direct source imports of `ws`, `@iobroker/socket-client-backend`,
and `@iobroker/types`. Bundling the current dependencies alone does not clear these findings.
The socket client also uses globals and timers restricted by the scanner. Establish a viable
connection design before changing the rest of the package.

## 1. Prove a compliant connection design

- [x] Choose an approach for authenticated ioBroker access and WebSocket subscriptions with no
      runtime dependencies or prohibited source imports: Node.js 24 native `WebSocket` and `fetch`.
- [x] Build a small proof of concept covering authentication, one state read, one state trigger,
      and clean shutdown. The mock server tested OAuth; the live ioBroker tested the read, trigger,
      and shutdown. A temporary package scan reported no findings for the new transport file.
- [x] Document the chosen design and its effect on existing workflows in
      `spikes/verification-connection/README.md`.

**Exit condition:** The connection proof of concept passes the relevant scanner checks and its
read, trigger, and shutdown behavior works against ioBroker.

## 2. Clear the package and source scanner findings

- [x] Remove all runtime dependencies from `package.json`. Keep `@iobroker/types` only as a
      development-time type dependency if still needed; remove its prohibited source imports.
- [x] Remove the prohibited `ws` and socket-client backend source imports and their compiled
      runtime `require` calls through the design from stage 1.
- [x] Fix the remaining source findings: credential icon, explicit operation actions,
      `NodeConnectionTypes.Main`, supported error classes, console statements, restricted globals
      and timers, and `usableAsTool` on the trigger.
- [x] Resolve the scanner's package findings and review its icon theme warnings.
- [x] Run `npm run scan:verification` until it exits successfully for both source and package.

**Exit condition:** The local official scanner passes without errors on the package to be released.

## 3. Review UX and documentation

- [x] Check the three nodes and credential against n8n's UX guidelines: labels, operations,
      descriptions, icon variants, credential fields, validation, and actionable errors.
- [x] Keep all UI text and public documentation in English. Update README usage, authentication,
      examples, compatibility, and output descriptions to match the final behavior.
- [x] Fix the README reference to the nonexistent `start:system-ca` script, or provide the script.
- [x] Inspect `npm pack --dry-run` and remove unnecessary generated files, including
      `dist/tsconfig.tsbuildinfo` and `dist/package.json`, if they are still included.

**Exit condition:** A reviewer can install the package and follow its documentation without
unimplemented operations, missing scripts, or unexplained configuration.

## 4. Validate behavior in n8n and ioBroker

- [x] Run build, lint, unit tests, scanner, and a clean package installation.
- [x] In n8n, test successful and failed credentials, Read and Output operations, and each
      supported trigger type against ioBroker.
- [x] Verify initial trigger output, event delivery, reconnect behavior, and cleanup when a
      workflow stops. Confirm existing workflow parameter names and output shapes still work.

**Exit condition:** Automated checks pass and the supported nodes work in a live n8n/ioBroker
workflow. Record the tested versions and any limitations.

## 5. Publish a new release with provenance

- [x] Add a manual GitHub Actions publish workflow for this existing package with provenance and
      validated stable (`latest`) and beta (`next`) channels. Document the release procedure.
- [x] Configure npm Trusted Publishing for `oweitman/n8n-nodes-iobroker`, with direct publish
      enabled and workflow filename `publish.yml`; the beta publish succeeded through this workflow.
- [x] Prepare version `0.8.0-beta.0` after `0.7.0`, commit and tag the reviewed source, and publish
      it from GitHub Actions under npm tag `next`.
- [x] Confirm the published beta matches the GitHub commit and has provenance.
- [x] Retest the beta nodes under n8n 3.4.2 after the stale community-node dependency issue.
      The user confirmed tests under n8n v2 and v3 on 2026-12-07; exact test cases were not
      independently recorded for v3.
- [x] After beta validation, publish a stable version through the same workflow under npm tag
      `latest` with provenance. npm `latest` now points to `1.0.0`.

**Exit condition:** A stable npm release has a verifiable GitHub Actions provenance statement.

## 6. Submit and follow up

- [x] Add a `test` function to the credential class after n8n reported a missing credential
      test. The local mock test confirms successful authentication, rejected credentials, and
      socket cleanup; build, lint, and the local scanner pass.
- [ ] Publish a new version containing the credential test through GitHub Actions with provenance.
- [ ] Rerun n8n verification for the new version and confirm the credential-test finding is gone.
- [ ] Submit the new package version through the n8n Creator Portal.
- [ ] Track n8n's review feedback and update this plan as requirements are resolved.

**Exit condition:** n8n marks the community node verified.

## Progress log

| Date       | Step             | Evidence / result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-02 | Baseline         | `npm test`: 11 passed; `npm run lint`: passed; local scanner: 28 source errors, 10 package errors, 3 warnings.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2026-12-02 | Scanner command  | `npm run scan:verification` runs scanner `1.5.0` and exits with the expected current findings.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2026-12-02 | Stage 1          | Native transport: mock protocol test passed; TypeScript check passed; no scanner findings on the prototype source. Live `192.168.1.81:8081` read, event after 20 seconds idle, value restoration, and close passed. Live OAuth remains untested because this instance did not require credentials.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-12-02 | Stage 2          | Removed runtime dependencies and prohibited imports; migrated Read/Output to version 2 operations while preserving version 1 `type` fields; added light/dark node icons. `npm run scan:verification` passed with no findings; build, lint, and 7 tests passed. Production transport read, state event after two seconds, value restoration, and close passed against `192.168.1.81:8081`. Full workflow and reconnect validation remains in Stage 4.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-12-02 | Stage 3          | Reviewed all node and credential labels against n8n UX guidance; removed the unimplemented file-write option, improved validation and help text, aligned README examples and compatibility claims, and added `start:system-ca`. Package dry-run now excludes `dist/package.json` and `dist/tsconfig.tsbuildinfo` (about 25 KB instead of 77 KB). Build, lint, 7 tests, and local scanner passed. Actual n8n editor review remains in Stage 4.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-12-02 | Stage 4          | Node.js 24.23.0, n8n 2.49.9, ioBroker Admin 8.3.15/controller 7.2.5. In an isolated n8n database, Read v1/v2 and all seven Read operations passed; Output state (value restored), object (unchanged object), and log passed; HTTP 8081 and authenticated HTTPS 8181 passed, wrong password failed as expected. Published State/Object/Log triggers emitted initial data and delivered live events; unpublishing State stopped further executions. A mock WebSocket forced disconnect and verified fresh OAuth token and restored state subscription. A fresh tarball installed without runtime dependencies and ran in n8n. Final build, lint, prepublish lint, 10 tests, and scanner passed. Limitations: no visual editor review or real ioBroker Admin restart; one initial clean-package run timed out at `getCompactHosts`, followed by four successful n8n runs and 12/12 direct host probes. HTTPS test required the existing self-signed-certificate test setting. |
| 2026-12-02 | Stage 5 workflow | Added a manual `publish.yml` with stable/latest and beta/next selection, matching version/tag checks, Node.js 24, npm Trusted Publishing OIDC, provenance, tests, lint, and scanner. YAML parsing passed; `npm test` passed 10/10 outside the Windows sandbox, both lint commands and the local scanner passed. npm Trusted Publisher setup and a real GitHub Actions publish are still pending.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 2026-12-02 | Stage 5 beta     | User confirmed the GitHub Actions beta publish and npm provenance. The npm registry reports `next: 0.8.0-beta.0`, `latest: 0.7.0`, an attestation URL with SLSA provenance, and `gitHead: 4dc1fb3ef190c4e740aad0273677bd17861f40b1`; remote tag `v0.8.0-beta.0` points to the same commit. Stable publish remains open.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

**n8n 3.4.2 install (2026-12-02):** The self-hosted instance failed to load the beta. Direct
construction of `IoBrokerRead` exposed `TypeError: Cannot read properties of undefined (reading
'Main')`. The community node directory resolves `n8n-workflow@1.82.0`, which lacks
`NodeConnectionTypes`. The published beta tarball exports all declared classes correctly and
constructs them with the tested `n8n-workflow@2.49.7`. A clean community node directory and
reinstall remain to be verified.

**n8n v2/v3 retest (2026-12-07):** The user confirmed that the nodes were tested under both
n8n v2 and v3. This closes the loading problem reported for v3; detailed v3 operation results
and the final `n8n-workflow` version were not independently recorded.

**Release preflight (2026-12-07):** `npm test` passed 10/10; regular and prepublish lint passed;
`npm run scan:verification` passed. npm still reports `latest: 0.7.0` and
`next: 0.8.0-beta.0`. The local `main` branch and `origin/main` have diverged and must be
reconciled before preparing the stable version.

**Stable release attempt (2026-12-07):** GitHub Actions run 47719911756 stopped in the
metadata check before tests or publishing. `package.json` was `0.8.0`, but both lockfile
version fields were `0.8.0-beta.0`. Tag `v0.8.0` points to commit `939abbc`, which still
contained the beta version; the release must be tagged after the correction commit. The
local lockfile was synchronized, the workflow diagnostics were improved, and
`documentation/releasing.md` now gives exact PowerShell steps and a correction procedure.

**Credential-test finding (2026-12-07):** npm `latest` is `1.0.0`, with provenance and
`gitHead` matching remote tag `v1.0.0` at `18e41d5`. n8n then reported that the credential
class lacks a test. Added a credential-level WebSocket test with cleanup; the mock exercises
valid and invalid authentication. `npm test` passed 11/11, both lint configurations passed,
and the local n8n scanner passed. A new npm version and n8n verification rerun are pending.

## References

- [n8n verification guidelines](https://docs.n8n.io/connect/create-nodes/build-your-node/reference/verification-guidelines)
- [n8n UX guidelines](https://docs.n8n.io/connect/create-nodes/build-your-node/reference/ux-guidelines)
- [n8n submission and provenance process](https://docs.n8n.io/connect/create-nodes/deploy-your-node/submit-community-nodes)
- [n8n Creator Portal](https://creators.n8n.io/nodes)
