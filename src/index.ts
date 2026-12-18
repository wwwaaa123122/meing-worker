import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { Env } from './config.ts'
import { apiHandler } from './service/api.ts'
import { demoHandler } from './service/demo.ts'
import { HTTPException } from './utils/http-exception.ts'

const app = new Hono<{ Bindings: Env }>()

app.use('*', async (c, next) => {
  const started = Date.now()
  const requestId = crypto.randomUUID().slice(0, 8)
  c.header('x-request-id', requestId)
  await next()
  console.log(JSON.stringify({
    level: 'info',
    requestId,
    method: c.req.method,
    path: new URL(c.req.url).pathname,
    status: c.res.status,
    cache: c.res.headers.get('x-cache') || 'hit',
    ms: Date.now() - started
  }))
})

app.use('*', cors({
  origin: '*',
  allowMethods: ['GET', 'HEAD', 'OPTIONS'],
  allowHeaders: ['Content-Type'],
  maxAge: 86400
}))

app.get('/api', apiHandler)
app.get('/demo', demoHandler)

app.get('/healthz', c => c.json({
  ok: true,
  version: '1.0.0-worker',
  platforms: ['netease', 'tencent', 'kugou', 'baidu', 'kuwo'],
  time: new Date().toISOString()
}))

app.get('/', c => c.json({
  name: 'Meting-API Worker',
  endpoints: {
    api: '/api?server=netease&type=search&id=hello',
    demo: '/demo',
    health: '/healthz'
  },
  docs: 'https://github.com/metowolf/Meting-API'
}))

app.notFound(c => new Response('Not Found', { status: 404 }))

app.onError((error, c) => {
  if (error instanceof HTTPException) {
    return new Response('服务器未知异常', {
      status: error.status,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'x-error-message': encodeURIComponent(error.message)
      }
    })
  }

  console.error(JSON.stringify({
    level: 'error',
    message: error.message,
    stack: error.stack
  }))

  return new Response('服务器未知异常', {
    status: 500,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'x-error-message': encodeURIComponent(error.message)
    }
  })
})

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const prefix = (env.PATH_PREFIX || '').replace(/\/+$/, '')
    if (prefix) {
      const url = new URL(request.url)
      if (url.pathname === prefix || url.pathname.startsWith(`${prefix}/`)) {
        url.pathname = url.pathname.slice(prefix.length) || '/'
        request = new Request(url.toString(), {
          method: request.method,
          headers: request.headers,
          redirect: request.redirect
        })
      }
    }
    return app.fetch(request, env, ctx)
  }
}
