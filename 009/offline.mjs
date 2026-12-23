import net from 'node:net'
globalThis.network=0
function block(){globalThis.network++;throw new Error('network disabled')}
net.Socket.prototype.connect=block
globalThis.fetch=async()=>block()
process.on('exit',()=>console.error('Network attempts',globalThis.network))
