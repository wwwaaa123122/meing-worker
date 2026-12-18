import type { Context } from 'hono'
import { resolveConfig, type Env } from '../config.ts'

export function demoHandler(c: Context<{ Bindings: Env }>): Response {
  const config = resolveConfig(c.env, c.req.url)
  const server = escapeHtml(c.req.query('server') || 'netease')
  const type = escapeHtml(c.req.query('type') || 'search')
  const id = escapeHtml(c.req.query('id') || 'hello')
  const api = `${config.baseUrl}${config.prefix}/api?server=:server&type=:type&id=:id&r=:r`

  const body = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Meting Worker Demo</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/aplayer@1.10.1/dist/APlayer.min.css">
  <script src="https://cdn.jsdelivr.net/npm/aplayer@1.10.1/dist/APlayer.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/meting@2.0.2/dist/Meting.min.js"></script>
</head>
<body>
  <meting-js
    server="${server}"
    type="${type}"
    id="${id}"
    api="${escapeHtml(api)}"
  ></meting-js>
</body>
</html>`

  return new Response(body, {
    headers: { 'content-type': 'text/html; charset=utf-8' }
  })
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}
