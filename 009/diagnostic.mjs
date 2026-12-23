import { registerHooks } from 'node:module'
registerHooks({
  load(url, context, next) {
    const r = next(url, context)
    if (!url.includes('/@mastra/core/dist/') || !url.endsWith('.js')) return r
    const s = String(r.source)
    const changed = s.replace(
      'if (typeof value !== "function") return value;',
      'if (typeof value !== "function" || /^class\\s/.test(Function.prototype.toString.call(value))) return value;'
    )
    if (url.includes('/dynamic-argument-') && changed !== s) {
      console.error('Applied resolver change')
      return { ...r, source: changed }
    }
    if (process.env.BOTH === '1' && url.includes('/llm-')) {
      const patched = s.replace(
        'typeof modelConfig === "object" && "specificationVersion" in modelConfig',
        '(typeof modelConfig === "object" || typeof modelConfig === "function") && "specificationVersion" in modelConfig'
      )
      if (patched !== s) {
        console.error('Applied model change')
        return { ...r, source: patched }
      }
    }
    return r
  }
})
