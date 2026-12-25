import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'
let count=0
registerHooks({load(url,ctx,next){
const r=next(url,ctx)
if(url.includes('/@mastra/memory/dist/')&&url.endsWith('.js')){
const s=Buffer.from(r.source).toString()
const old='const pick = provider ? models[provider] : void 0;'
if(s.includes(old)){count++;return {...r,source:s.replace(old,'const pick = provider && Object.hasOwn(models, provider) ? models[provider] : void 0;')}}
}
return r
}})
process.on('exit',()=>assert.equal(count,1))
