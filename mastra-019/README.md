# mastra-019

## Agent.stream cancellation and SQLite persistence

Node.js 24.24.0 and npm. Target: Ubuntu 22.04 LTS. Recorded on Debian 13. The example needs no credentials. All models are local mocks. Only dependency installation requires network access.

    npm ci
    npm run control
    npm run repro
    npm run matrix

Each process creates a fresh file-backed SQLite database under runs/. Read the RESULT line for the relative database path, the second stream result, model-call timing, and the messages queried through node:sqlite. The first turn produces OK and starts a background Observer. A promise holds the mock Observer response until about 550 ms after cancellation of the second turn. The large second message makes this wait observable. The listener calling stopImmediatePropagation() is explicitly registered by this example before the Agent receives the signal. No automatic third-party listener is assumed.

The control should have one assistant row and an aborted second stream. On the affected version, repro has two assistant rows and finishReason stop. The actor and Observer use separate local model instances. Calls counts only actor calls across both turns. Trace times in milliseconds are relative to the second request. The memory wait probe uses its own controller before that request.

To inspect a database, use a SQLite client:

    SELECT role, count(*) FROM mastra_messages GROUP BY role;
    SELECT content FROM mastra_messages WHERE role = 'assistant';

The matrix checks the recorded behavior, including the failures on the affected release. It runs the two listener conditions in each of four variants. Original loads unmodified dependencies. Memory and bridge independently derive a signal with AbortSignal.any in waitWithAbort or prepareRunOptions. Both applies both changes. These experimental in-process edits are restricted to the locked bundles and do not change installed files. The matrix fails if an expected patch cannot be applied.

evidence/results.csv summarizes eight runs. evidence/results.json contains the measured events and SQLite message excerpts. Database names refer to the original local run, not bundled databases. A new comparison writes runs/results.json. IDs and timings will vary.
