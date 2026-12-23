import { it } from 'node:test'
import { strictEqual } from 'node:assert'
import { RequestContext } from '@mastra/core/request-context'
import { resolveDynamicArgument } from '@mastra/core/utils'

class StaticValue {
  readonly marker = 'static-value'
}
async function checkStaticValue<T>(value: T) {
  const requestContext = new RequestContext()
  const result = Promise.resolve().then(() =>
    resolveDynamicArgument<T>(value, { requestContext })
  )
  strictEqual(await result, value)
}
it('instance', () => checkStaticValue(new StaticValue()))
it('constructor', () => checkStaticValue<typeof StaticValue>(StaticValue))
