import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { createApp } from './app.ts'
import { abrirNode } from './db-node.ts'
import { criarTabelas, semear } from './schema.ts'
import { passo } from './vendas.ts'

const db = abrirNode(process.env.DB_PATH ?? 'app.db')
criarTabelas(db)
semear(db)

const senha = process.env.GESTAO_SENHA || undefined
const raiz = new Hono()
raiz.route('/', createApp(db, { senha }))
raiz.use('/*', serveStatic({ root: './dist' }))

const simular = () => { try { passo(db, Date.now()) } catch (e) { console.error('Simulador:', e) } }
simular()
setInterval(simular, 3000)

const port = Number(process.env.PORT ?? 3000)
const hostname = process.env.HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')
if (!senha && hostname !== '127.0.0.1') console.warn('Gestão sem senha: defina GESTAO_SENHA antes de expor o servidor')
serve({ fetch: raiz.fetch, port, hostname }, () => console.log(`Pronto em http://localhost:${port}`))
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => process.exit(0))
