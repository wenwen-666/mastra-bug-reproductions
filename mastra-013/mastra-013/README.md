# Immediate observer cancellation

Ubuntu 22.04 LTS, Node.js 24.24.0. Use a fresh directory.

    npm ci --ignore-scripts
    node reproduce.mjs

The first check waits until the step has entered execute() and blocks it on a promise. The HTTP checks use only loopback and a local adapter. The handler checks call the exported Mastra handler directly. No credentials or model required.

    bash compare.sh

This runs the same 16 checks ten times each before and after temporarily removing the fallback cancel callback in the locally installed @mastra/core 1.91.0 JS bundle. It restores the bundle on exit. Use the locked dependencies and do not run concurrently. results.txt contains the original and patched counts in that order. Errors under test are recorded as values.
