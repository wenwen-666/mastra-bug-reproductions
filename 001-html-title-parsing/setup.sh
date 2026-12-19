#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
rev=709d7fde91825000578313a171efd5a47014bbed
src="https://raw.githubusercontent.com/mastra-ai/mastra/$rev/mastracode/sdk/src"
mkdir -p src/agents src/onboarding
for file in agents/custom-provider-check.ts onboarding/custom-provider-headers.ts; do
  curl -fsSL --retry 2 "$src/$file" -o "src/$file"
done
sha256sum -c sources.sha256
