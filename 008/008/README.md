# [BUG] Reconnecting to a renamed AgentController via its old toString key returns HTTP 500 instead of 404

After changing an AgentController registration key from `toString` to `code` and restarting the server, a client using the previous URL gets HTTP 500 when it tries to resume its session. The same sequence with `old` as the previous key returns HTTP 404.

The controller ID stays `real`. Only its registration key changes. Both keys work while registered. The same client can recover the original thread and its `build` mode through the new key when it supplies the original session and resource IDs.

The first request after restart is:

```http
POST /api/agent-controller/toString/sessions
Content-Type: application/json

{"sessionId":"s1"}
```

The response is HTTP 500:

```json
{"error":"controller.init is not a function"}
```

Including `"resourceId":"demo"` gives the same 500. The mode list endpoint also returns 500 with `getAgentControllerOrThrow(...).listModes is not a function`.

I reproduced this on a real local Mastra HTTP server with file-backed SQLite and an in-process mock model. No external model was called. The failed requests never reached the model.

### Reproduce the reconnect failure

Run from the directory containing `package.json` with Node.js 24.24.0.

```bash
git clone https://github.com/wenwen-666/mastra-bug-reproductions.git
cd mastra-bug-reproductions/008
npm ci
node run.mjs
```

1. The runner starts an official Mastra Hono server on an ephemeral loopback port. It registers a real AgentController under `toString` or the control key `old`, with the same controller ID `real`.
2. Create session `s1` for resource `demo`, switch from `plan` to `build`, send a message to a local mock model and save the thread ID.
3. Exit that server process. Start a separate process with the same SQLite file and change only the registration key to `code`.
4. Before using the new URL, reconnect through the old URL with `{"sessionId":"s1"}`. Compare the status for each former key. Repeat with the resource ID included and exercise the other endpoints.
5. Resume through `/api/agent-controller/code/sessions` with `{"sessionId":"s1","resourceId":"demo"}`. Verify that the thread ID matches the saved value and that the mode is still `build`.

Inspect `create.json` and `restart.json` under the printed results directory. Each pair has its own SQLite file. The runner records status codes, response bodies, model call counts and lookup method names. The lookup wrappers delegate to the original methods.

### Observed HTTP results

All paths below are relative to `/api/agent-controller/{previousKey}`. The HTTP comparison covers five routes and seven requests per previous key. The session state is read twice.

| Request after restart | Stock old | Stock toString | A toString | B toString |
|---|---:|---:|---:|---:|
| POST /sessions with sessionId | 404 | 500 | 500 | 404 |
| GET /modes | 404 | 500 | 500 | 404 |
| POST /sessions with sessionId and resourceId | 404 | 500 | 500 | 404 |
| GET /sessions/s1 | 404 | 500 | 500 | 404 |
| POST /sessions/s1/mode | 404 | 500 | 500 | 404 |
| POST /sessions/s1/messages | 404 | 500 | 500 | 404 |
| GET /sessions/s1 again | 404 | 500 | 500 | 404 |

The ordinary previous key returned 404 in all three configurations. All six scenarios passed the four initial requests and the two recovery requests through the new key. Each scenario made one local mock model call before restart and zero afterwards.

### Why the two changes differ

The server calls `getAgentController(key)` in `getAgentControllerOrThrow`. An inherited function is truthy, so the missing-controller check passes. The handler then calls a controller method on that function.

The related `getAgentControllerById(id)` lookup has the same problem in its registration-key fallback. The original unit test exercises this second method.

I compared two local changes using Node module load hooks in fresh processes. Neither change edits the installed files.

- A checks `Object.hasOwn(this.#harnesses, id)` only in the fallback of `getAgentControllerById`. It preserves the existing lookup by controller ID.
- B includes A and also checks `Object.hasOwn(this.#harnesses, key)` in `getAgentController`.

| Missing key toString | Stock | A | B |
|---|---|---|---|
| getAgentControllerById | function | undefined | undefined |
| getAgentController | function | function | undefined |
| Requests returning 404 | 0/7 | 0/7 | 7/7 |
| Standalone assertions passing | 2/4 | 3/4 | 4/4 |

### Standalone tests

Run these commands separately. The first two intentionally report failed assertions on the affected version.

```bash
node --test unit.mjs
COMPARE=byId node --import ./fix.mjs --test unit.mjs
COMPARE=both node --import ./fix.mjs --test unit.mjs
```

The separate original Vitest test targets `packages/core/src/mastra/functional.test.ts` in the Mastra source tree. The HTTP runner and standalone tests use the published packages.

### Environment

```text
OS: Ubuntu 22.04 LTS
Node.js: 24.24.0
@mastra/core: 1.91.0
@mastra/server: 1.91.0
@mastra/hono: 1.7.33
@mastra/libsql: 1.35.1
@hono/node-server: 2.1.13
hono: 5.0.5
HTTP server: Real local Mastra Hono server on 127.0.0.1
Storage: Real file-backed SQLite via LibSQLStore
Model: In-process mock supporting generation and streaming
External model calls: None
Browser: Not applicable
```
