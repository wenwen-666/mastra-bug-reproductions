# Redis cleanup after a synchronous cache error

Use Linux with Bash, GNU timeout, Node.js 24.24.0, npm and redis-server on PATH (tested with Redis 6.2.14). Ubuntu 22.04 LTS is a reproduction target. Recorded runs used Debian 13. No API keys are needed.

    npm ci
    npm run repro
    npm run matrix

Each command after installation launches a disposable loopback Redis process on a free port. The launcher stops that process on exit. Logs and SQLite databases are written to new run-* directories. Allow about 40 seconds for the main case and 90 seconds for the comparison. The comparison launches six independent Node processes at a time. The tests run locally after dependency installation.

## Main case

lifecycle.mjs runs an evented workflow and consumes the complete output of Agent.stream() from a local mock model. An in-memory cache subclass mirrors list counters to a separate file-backed SQLite connection. PRAGMA query_only is enabled on this connection after the model returns OK. The subsequent synchronous DELETE fails during automatic cleanup. The workflow store uses another database. The test wraps clearTopic only to observe forwarding in the original variant. No cleanup call is injected in lifecycle runs.

Read RESULT as case, topic, EXISTS, XLEN, TTL (seconds). Compare raw and fixed results for the same mode. The affected agent key remained present with seven messages in the recorded runs. Counts and remaining TTL can vary. The workflow stream case left an empty key. The start case did not create a retained workflow stream. Check CLEAR outer and CLEAR inner to distinguish skipped forwarding from an already absent key. Observations are made before workers stop.

## Comparison

- start and stream select the workflow entry point. Both call Agent.stream().
- normal uses InMemoryServerCache as a control. reject converts the SQLite failure to a rejected promise. sync propagates it synchronously.
- fixed installs a local per-instance experimental clearTopic implementation using independently wrapped operations and Promise.allSettled. It preserves error logging. It does not retry failed SQLite writes.
- component.mjs directly publishes one event per case. Output columns are fixed, case, initial XLEN, final XLEN, TTL, cache deletion calls and logged errors. sync1 and sync2 throw on the first and second deletes. sqlite uses an in-memory SQLite database in read-only mode. A missing Redis key has TTL -2.

evidence/results.csv contains 12 lifecycle and 10 component observations. The accompanying lifecycle logs were captured before packaging. Their Redis prefixes omit the workflow entry point because the original batches used separate servers. Neither a permanent leak nor a failure of a built-in cache is claimed.
