import { Agent } from '@mastra/core/agent'
import { Mastra } from '@mastra/core/mastra'
import { MastraModelGateway } from '@mastra/core/llm'
import { createMockModel } from '@mastra/core/test-utils/llm-mock'
import type { LanguageModelV2 } from '@ai-sdk/provider-v5'

let calls = 0, resolutions = 0
let temperature: number | undefined
function spy(p: { temperature?: number }) {
  calls++
  temperature = p.temperature
}
const mock = createMockModel({
  version: 'v2', mockText: 'OK', spyGenerate: spy, spyStream: spy
})
if (mock.specificationVersion !== 'v2') throw Error('Expected v2')
const model: LanguageModelV2 = mock

class StaticModel {
  static specificationVersion = 'v2' as const
  static provider = 'example'
  static modelId = 'mock'
  static supportedUrls = {}
  static doGenerate = model.doGenerate.bind(model)
  static doStream = model.doStream.bind(model)
}
const shared: LanguageModelV2 = StaticModel

class LocalGateway extends MastraModelGateway {
  id = 'local'
  name = 'local'
  prefix = 'local'
  buildUrl() { return 'http://127.0.0.1:1/v1' }
  async getApiKey() { return 'unused' }
  async fetchProviders() {
    return { example: {
      name: 'Example', models: ['mock'], gateway: this.id,
      apiKeyEnvVar: 'LOCAL_TEST', url: this.buildUrl()
    } }
  }
  async resolveLanguageModel() {
    resolutions++
    return shared
  }
}
class Defaults {
  static modelSettings = { temperature: 0.25 }
}
const base = { id: 'a', name: 'a', instructions: 'Answer OK', model }
const cases = {
  gateway: { model: 'local/example/mock' },
  direct: { model: shared },
  factory: { model: () => shared },
  object: { model: { ...StaticModel } },
  defaults: { defaultOptions: Defaults },
  wrappedDefaults: { defaultOptions: () => Defaults },
  plainDefaults: { defaultOptions: { ...Defaults } }
} as const

for (const [label, config] of Object.entries(cases)) {
  for (const op of ['generate', 'stream'] as const) {
    calls = resolutions = 0
    temperature = undefined
    const a = new Agent({ ...base, ...config })
    const m = new Mastra({
      agents: { a }, logger: false, gateways: { local: new LocalGateway() }
    })
    const agent = m.getAgent('a')
    let result
    try {
      const response = op === 'generate'
        ? await agent.generate('hello')
        : await agent.stream('hello')
      result = await response.text
      if (response.error) throw response.error
    } catch (e) {
      result = String(e)
    }
    console.log(JSON.stringify({ label, op, result, calls, resolutions, temperature }))
  }
}
