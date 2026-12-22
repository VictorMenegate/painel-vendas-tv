import { Hono } from 'hono'
import { csrf } from 'hono/csrf'
import type { Db } from './db.ts'
import { tratarErros } from './erros.ts'
import { rotasGestao } from './rotas-gestao.ts'
import { rotasTv } from './rotas-tv.ts'

export interface Opcoes {
  agora?: () => number
  /** Sem senha, a gestão fica aberta a quem alcança o servidor. */
  senha?: string
  /** De quanto em quanto tempo o fluxo procura novidade no banco. */
  intervalo?: number
}

const resumo = async (t: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))
/** Compara resumos inteiros, sem parar na primeira diferença. */
async function iguais(a: string, b: string) {
  const [x, y] = await Promise.all([resumo(a), resumo(b)])
  return x.reduce((d, v, i) => d | (v ^ y[i]!), 0) === 0
}

export function createApp(db: Db, { agora = Date.now, senha, intervalo = 1000 }: Opcoes = {}) {
  const app = new Hono()
  tratarErros(app)
  app.use('/api/*', csrf())
  app.use('/api/gestao/*', async (c, next) => {
    if (senha && !(await iguais(c.req.header('authorization') ?? '', `Bearer ${senha}`))) return c.json({ erro: 'Senha da gestão inválida' }, 401)
    await next()
  })
  app.route('/api/tv', rotasTv(db, agora, intervalo))
  app.route('/api/gestao', rotasGestao(db, agora))
  return app
}
