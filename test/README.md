# Required test contracts

This suite is rebuilt around failures that can lose user data, cross an account
or permission boundary, block a command, or ship an unusable package. It targets
the runtime in `zcode-runtime.lock.json`, not historical runtime implementations.
Passing this suite is a release baseline, not proof that every feature is covered.

## Run

```sh
bun run sync:locked
bun run typecheck
bun run test
bun run check
bun run check:tui
bun run release:pack
```

`test` and `test:all` run unit, TUI, native runtime and real Node storage tests
sequentially. `test:unit` is the fast offline subset. Use the package commands:
bare `bun test` incorrectly discovers the Node-only `.test.cjs` files with Bun.
Runtime and storage tests require a built, synchronized runtime; no user API key
or model service is required. HTTP endpoints and credentials are local fixtures.

The rebuilt baseline contains 99 cases in 30 files:

| Group | Files | Cases |
| --- | ---: | ---: |
| Offline contracts | 11 | 37 |
| Terminal wiring | 5 | 14 |
| Native runtime | 10 | 31 |
| Real Node persistence | 3 | 15 |
| Host integration | 1 | 2 |

Counts describe this reset, not an assertion that future suites must have a fixed size.

## Why each file exists

### Offline contracts: `test:unit`

| File | Failure this must prevent |
| --- | --- |
| `config-bootstrap.test.ts` | Startup overwrites user settings, creates public settings, races another startup, or ignores a host-selected file. |
| `app-server-client.test.ts` | A response goes to the wrong request, protocol errors disappear, or cancellation leaves a process running. |
| `error-details.test.ts` | Runtime error causes or diagnostics disappear behind generic wrappers, or error rendering hides the reason for failure. |
| `app-server-auth.test.ts` | Local credentials are used in host mode, or an invalid mode silently selects an account. |
| `shared-oauth.test.ts` | Logout/account switching reuses stale identity, or a login publishes the wrong token kind. |
| `prompt-preflight.test.ts` | A keyless prompt starts work, an explicit model is ignored, or a malformed config is silently replaced. |
| `input-queue.test.ts` | Accepted input is edited, steers are lost/duplicated, or delayed events attach input to the wrong turn. |
| `permission-request-queue.test.ts` | Permissions overlap, survive cancellation, or stop processing after one failure. |
| `attachments.test.ts` | Malformed image data reaches the runtime. |
| `rewind.test.ts` | Rewind selects the wrong message or admits an invalid workspace operation. |
| `skill-completion.test.ts` | Discovered skills disappear from slash completion, duplicate entries surface, or skill shortcuts shadow commands. |
| `runtime-workspace.test.ts` | Workspace snapshots use the launch directory, retain a previous project's branch, or fail to update terminal headers. |
| `release-contract.test.ts` | Package and runtime versions diverge, installer verification is weakened, or a lagging manifest downgrades the lock. |
| `shell-security.test.ts` | The shell formatter's known unbounded-precision denial of service returns. |

### Real runtime boundaries: `test:runtime`

| File | Failure this must prevent |
| --- | --- |
| `launcher.test.ts` | Keyless prompts run, missing sessions leak diagnostics, unexpected exits hide log locations, `zcode logs` tails the wrong files, repeated cancellation leaves the runtime alive, or a local plugin cannot be installed and discovered. |
| `plugin-cancellation.test.ts` | A stalled marketplace add leaves its native storage lock after cancellation or timeout, blocking the next command. |
| `app-server-auth.test.ts` | Real protocol turns use the wrong credential owner, fail to rotate keys, or fall back from missing credentials to host authentication. |
| `settings-file.test.ts` | Runtime writes and trust changes escape a host-selected settings store or change native MCP precedence. |
| `config-migration.test.ts` | Migration loses providers, overwrites conflicting/invalid configuration, or runs twice concurrently. |
| `shared-oauth.test.ts` | Native login stores plaintext/wrong tokens, ignores Desktop account changes, or damages shared login state on an HTTP failure. |
| `network-retry.test.ts` | Retry/slow pipes lose a headless result, partial output is duplicated, or exhaustion/cancellation reports success. |
| `session-lifecycle.test.ts` | An untouched session is saved, rename/resume loses data, cross-directory resumes leave headers, status, diff or file completion in the launch workspace, or failed work becomes unresumable. |
| `session-model-recovery.test.ts` | An invalid saved model sends a request, cannot be repaired and persisted, or falls back from an unavailable explicit model. |
| `guarded-permission-tui.test.ts` | A destructive command executes before single-use approval. |
| `custom-command-shell.test.ts` | Custom command shell blocks execute during expansion instead of reaching the model's permission-controlled Bash path. |
| `google-provider.test.ts` | Template-based Gemini models are rejected at startup, native Google auth/options are lost, tool signatures disappear after resume, or Interactions stores server-side history. |
| `provider-manager.test.ts` | Provider details, template model membership or safe API-endpoint validation disappear from the interactive provider manager. |
| `provider-management-patch.test.ts` | Native mutations lose keys/models, stale or invalid drafts overwrite configuration, default protections fail, or bridge patches stop being idempotent. |
| `provider-management.test.ts` | Provider/model panels leave settings, leak keys, lose drafts/hidden fields, hide web-search controls, or save partial additions after validation errors. |
| `workspace-paths.test.ts` | The actual runtime cannot find nested workspace files. |

### Real Node persistence: `test:node`

| File | Failure this must prevent |
| --- | --- |
| `headless-lifecycle.test.cjs` | Unreferenced work exits early, output errors disappear, or lifecycle handles keep a finished process alive. |
| `session-lifecycle.test.cjs` | Concurrent first writes create duplicate sessions or failed title writes claim success. |
| `sqlite-session-store.test.cjs` | Migration races corrupt the database, lock exhaustion commits data, killed writes survive rollback, or native timeout policy disappears. |
| `sqlite-recovery.test.cjs` | Retrying duplicates records/counters, enters a caller's transaction, blocks the event loop, loses update order, or persists work after close. |
| `subagent-execution.test.cjs` | Delayed cleanup crashes the process, cleanup retains another agent's lock, ownership ends before detached work settles, or simultaneous resumes duplicate an execution. |

Use Node's SQLite driver, never Bun's substitute. Lock holders are separate
processes; databases and homes are temporary. Production-length lock delays and
large process-count stress runs are not part of this baseline.

### Host integration: `test:node`

| File | Failure this must prevent |
| --- | --- |
| `herdr-status.test.cjs` | An interactive ZCode TUI in a Herdr pane starts with unknown status, or Herdr reporting prevents the TUI from starting. |
| `integrations/herdr/tests/report-herdr.test.mjs` | Herdr 0.9.5+ reports lose state or resume arguments, invalid sessions produce resume commands, or advisory reporting interrupts ZCode. |
| `integrations/herdr/tests/report-sequence.test.mjs` | Hook reports use an obsolete sequence scale or regress across adjacent milliseconds. |

### Real terminal wiring: `test:tui`

| File | Failure this must prevent |
| --- | --- |
| `input-actions.test.ts` | Keyboard queue operations lose drafts or attach an image to a different question. |
| `skills.test.ts` | Slash skill selection fails to complete or dispatch through the native skill route. |
| `permission-request-queue.test.ts` | The actual TUI cannot answer concurrent permissions in order. |
| `startup.test.ts` | Input submits before initialization, cancelled startup reopens the UI, or a failure leaves raw mode enabled. |
| `turn-errors.test.ts` | Turn failures hide their cause, duplicate the same failure, or reuse diagnostics from a recovered request. |
| `terminal-exit.test.ts` | Regular/fullscreen exit or cancellation leaks input into the parent shell or returns the wrong status. |
| `write-and-diff.test.ts` | A tool's workspace write cannot be inspected through the TUI and real Git diff. |

`check:tui` adds one real-runtime first-run/login/command/SIGHUP flow. The release
pipeline also synchronizes and verifies required runtime patches, validates the
package tree, then packs and installs the resulting tarball. These checks replace
tests that only searched implementation text for patch strings or YAML commands.
Additional CI jobs reuse that exact tarball on other Node/OS versions; they do
not retest old runtime versions.

## What is deliberately outside the baseline

Exact rendered strings, Markdown prefix matrices, theme/font/spacing details,
notification combinations, benchmark thresholds and test-harness self-tests are
not default gates. Manual scenarios and performance tools remain available for
targeted investigation, but are not implied to run in CI. This removes coverage
as well as noise; restore a focused behavioral test when a concrete risk warrants it.

Add a test only when its observable failure is not already exercised here.
Prefer one success and one meaningful failure boundary over a combinatorial
matrix. A test using fake runtime objects cannot replace a native persistence,
authentication or permission test. Keep cold-start budgets separate from normal
interaction deadlines; do not fix failures by skipping assertions or adding sleeps.
