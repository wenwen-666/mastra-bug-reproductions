// Node 24. Save as minimal.mts and run with node minimal.mts
// npm i @mastra/core@1.91.0 zod@4.6.7
import { Agent } from '@mastra/core/agent'
import { Mastra } from '@mastra/core/mastra'
import { MastraModelGateway } from '@mastra/core/llm'
import { createMockModel } from '@mastra/core/test-utils/llm-mock'

const mock = createMockModel({ version: 'v2', mockText: 'OK' })
if (mock.specificationVersion !== 'v2') throw Error()
const m = mock
class StaticModel {
  static specificationVersion = 'v2' as const
  static provider = 'example'
  static modelId = 'mock'
  static supportedUrls = {}
  static doGenerate = m.doGenerate.bind(m)
  static doStream = m.doStream.bind(m)
}
class Local extends MastraModelGateway {
  id = 'local'
  name = 'local'
  prefix = 'local'
  async fetchProviders() {
    return { example: { name: 'Example', models: ['mock'],
      apiKeyEnvVar: 'LOCAL_TEST', gateway: this.id, url: this.buildUrl() } }
  }
  buildUrl() { return 'http://127.0.0.1:1/v1' }
  async getApiKey() { return 'unused' }
  async resolveLanguageModel() { return StaticModel }
}
const base = { name: 'test', instructions: 'Answer OK' }
const routed = new Agent({ ...base, id: 'r', model: 'local/example/mock' })
const direct = new Agent({ ...base, id: 'd', model: StaticModel })
const app = new Mastra({ agents: { routed, direct }, gateways: { local: new Local() }, logger: false })
console.log((await app.getAgent('routed').generate('hello')).text) // OK
console.log((await app.getAgent('direct').generate('hello')).text) // TypeError
