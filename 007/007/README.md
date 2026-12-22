# [BUG] Agent drops tool images from the second Anthropic request for IMAGE/PNG and Image/Png

A Mastra Agent calls a tool that fetches a PNG and returns an explicit `image-data` part through `toModelOutput`. With `Content-Type: image/png`, the Anthropic SDK includes the image in the second request. Changing only the header to `IMAGE/PNG` or `Image/Png` leaves the tool result empty.

I captured these fragments from the second HTTP request sent to a local mock. The Base64 string is abbreviated.

```json
{"type":"tool_result","tool_use_id":"toolu_1","content":[{"type":"image","source":{"type":"base64","media_type":"image/png","data":"<PNG_BASE64>"}}]}
```

With the same bytes and an uppercase media type:

```json
{"type":"tool_result","tool_use_id":"toolu_1","content":[]}
```

Both `Agent.generate()` and `Agent.stream()` completed without an exception. The mock always returns `ok` on the second call. I verified the outgoing payload only. No live provider received a request or evaluated the image.

I downloaded 12 real PNGs from public sources. All 12 original media types had a lowercase `image/png` prefix. I introduced uppercase and mixed-case variants during local HTTP replay, preserving the image bytes and any parameters.

### Minimal reproduction

1. Clone the repository and enter the directory containing `package.json`.

```bash
git clone https://github.com/wenwen-666/mastra-bug-reproductions.git
cd mastra-bug-reproductions/007
npm ci
node run.mjs --raw
```

2. This uses one embedded PNG. After dependency installation, the minimal example requires no external requests, API keys or provider accounts.
3. The first local model response asks the Agent to call `read_image`. The tool reads the PNG and its HTTP Content-Type from a local server. The real Anthropic SDK serializes the second request. The mock captures the body before returning a fixed response.
4. Compare `messages.at(-1).content[0].content` in `results/before-bodies.jsonl` and `results/after-bodies.jsonl`. The files are appended to on repeated runs. With a fresh directory the single-image test gives 4 empty results out of 6 before the change and 0 out of 6 afterwards.

### Full 12-image comparison

```bash
npm run download
npm run matrix
```

Only the optional download step contacts public image hosts. It requires curl. The source manifest records each original Content-Type, byte count and SHA-256 digest. A changed download produces a warning during replay. The recorded per-run observations are in `observed.json`. The matrix runs offline once the samples are available.

For each PNG I tested the captured media type and two local variants with both Agent methods. One original header included `image/png; qs=0.7`. Its parameter was preserved. I compared the type, Base64 data and MIME string in the second request against the replayed input.

| Replayed MIME prefix | Agent method | Images preserved before | Images preserved after |
|---|---|---:|---:|
| Original image/png | generate | 12/12 | 12/12 |
| Original image/png | stream | 12/12 | 12/12 |
| IMAGE/PNG | generate | 0/12 | 12/12 |
| IMAGE/PNG | stream | 0/12 | 12/12 |
| Image/Png | generate | 0/12 | 12/12 |
| Image/Png | stream | 0/12 | 12/12 |
| Total | Both | 24/72 | 72/72 |

| Metric | Before | After | Total |
|---|---:|---:|---:|
| Completed Agent runs | 72 | 72 | 144 |
| HTTP requests to local model endpoint | 144 | 144 | 288 |
| Separate local PNG GET requests | 72 | 72 | 144 |
| Empty second-round tool results | 48 | 0 | 48 |

The 288 model requests are two per Agent run. This count excludes PNG GETs, public downloads, the single-image demo and the separate SDK checks.

### Local comparison change

In `packages/core/src/agent/message-list/conversion/to-prompt.ts`, the conversion from a legacy media part to a V3 content part checks the prefix case-sensitively. I changed only the comparison in a separate Node process using a module load hook. The hook leaves the installed files and original MIME string unchanged.

```diff
- const isImage = mediaType.startsWith(`image/`);
+ const isImage = mediaType.toLowerCase().startsWith(`image/`);
```

### Additional OpenAI Responses check

The runner also passes a legacy media tool result through Mastra's V3 wrapper and captures the OpenAI SDK's serialized request using a local fetch stub. The stub intentionally stops after capture with HTTP 418. This is a synthetic response. No OpenAI service was contacted.

| Method | MIME | Before | After |
|---|---|---|---|
| doGenerate | image/png | input_image | input_image |
| doStream | image/png | input_image | input_image |
| doGenerate | IMAGE/PNG | input_file | input_image |
| doStream | IMAGE/PNG | input_file | input_image |

### Isolated regression test

```bash
node --test unit.mjs
node --import ./fix.mjs --test unit.mjs
```

The first command intentionally fails on the affected release. The lowercase control passes, while the uppercase case receives `file-data` instead of `image-data`. With the comparison change both tests pass.

The original Vitest case below is for the Mastra source tree at `packages/core/src/llm/model/aisdk/v6/functional.test.ts`. The standalone Node test uses public exports and requires no source checkout.

## Environment

```text
OS: Ubuntu 22.04 LTS
Node.js: 24.24.0
@mastra/core: 1.91.0
@ai-sdk/anthropic: 3.0.150
@ai-sdk/openai: 3.0.149
zod: 4.6.7
Anthropic: Real SDK with a local HTTP mock on 127.0.0.1
OpenAI Responses: Real SDK with a local fetch stub
Images: 12 downloaded PNGs replayed locally with controlled MIME casing
Live model calls: None
Browser: Not applicable
```
