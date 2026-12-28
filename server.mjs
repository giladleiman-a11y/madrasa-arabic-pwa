import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('./public/', import.meta.url))
const types = { '.html':'text/html', '.css':'text/css', '.js':'text/javascript',
  '.json':'application/json', '.png':'image/png', '.svg':'image/svg+xml' }

const server = createServer(async (request, response) => {
  const error = code => response.writeHead(code).end()
  if (!['GET','HEAD'].includes(request.method)) return error(405)
  try {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
      .replace(/^\/madrasa-arabic-pwa\//, '/')
    let file = resolve(root, '.' + path)
    if (file !== root.slice(0,-1) && !file.startsWith(root)) return error(403)
    if (path.endsWith(sep) || !extname(file)) file = resolve(root,'index.html')
    const content = await readFile(file)
    const type = file === root+'manifest.json' ? 'application/manifest+json' : types[extname(file)]
    response.writeHead(200, {
      'Content-Type': (type || 'application/octet-stream') + (type === 'image/png' ? '' : '; charset=utf-8'),
      'Content-Length': content.length, 'Cache-Control':'no-cache',
      'X-Content-Type-Options':'nosniff'
    })
    response.end(content)
  } catch (err) {
    error(['ENOENT','ENOTDIR'].includes(err.code) ? 404 : 400)
  }
})
server.on('error', err => {
  console.error(err.code === 'EADDRINUSE' ? 'יציאה 4173 כבר בשימוש.' : err.message)
  process.exitCode = 1
})
server.listen(4173,'0.0.0.0', () => {
  console.log('Madrasa  •  http://localhost:4173')
  for (const net of Object.values(networkInterfaces()).flat()) {
    if (net.family === 'IPv4' && !net.internal) console.log('iPhone   •  http://'+net.address+':4173')
  }
})
