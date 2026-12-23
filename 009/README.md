# 009 · A static LanguageModelV2 works through a gateway but fails as Agent.model

The same class reference implements LanguageModelV2 through static fields. A custom gateway returns it successfully. A second Agent receives it directly and calls the class as a callback before reaching the model.

## Minimal reproduction

From this folder, use Node.js 24.24.0 and npm 11.

```sh
npm ci
npm run repro
```

The first Agent prints `OK`. The second throws `TypeError: Class constructor StaticModel cannot be invoked without 'new'` in `resolveDynamicArgument`. The nonzero exit is expected. See [minimal.mts](minimal.mts).

The model is a local Mastra mock. No credentials or external inference services are required. The preload script blocks fetch and outbound socket connections during execution. Installing dependencies requires npm registry access or a populated cache.

## Verify the comparison

```sh
npm run typecheck
npm test
```

The runner checks seven configurations through both generate and stream, then checks the instance and constructor identity tests. It exits successfully when the observed results match the table. For the original unit failure alone, run `npm run unit`.

| @mastra/core | Published | Resolver change | Both changes |
| --- | ---: | ---: | ---: |
| 1.91.0 | 8/14 | 10/14 | 14/14 |
| 1.92.0-alpha.2 | 8/14 | 10/14 | 14/14 |
| 1.92.0-alpha.13 | 8/14 | 10/14 | 14/14 |

The lockfile pins 1.91.0. To repeat on either prerelease, run these commands in a fresh copy.

```sh
npm install --no-save @mastra/core@1.92.0-alpha.2
npm test
npm install --no-save @mastra/core@1.92.0-alpha.13
npm test
```

[repro.mts](repro.mts) compares the gateway, direct model, model callback, object copy and three defaultOptions forms. Successful runs return OK and invoke the mock once. Failed runs never invoke it. The defaults controls also check that the temperature reaches the mock.

[diagnostic.mjs](diagnostic.mjs) changes the tested ESM builds in memory only. Preserving native classes in the resolver restores defaultOptions. The model also needs the subsequent model recognition check to accept the class. These changes isolate this fixture and have not been validated as a general solution.
