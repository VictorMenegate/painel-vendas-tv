import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { z } from 'zod'
import type { Db } from './db.ts'
import { montarPainel, novidades } from './painel.ts'
import { tvDoToken } from './tvs.ts'

const zCursor = z.coerce.number().int().min(0)
export const SINAL = 15_000

export function rotasTv(db: Db, relogio: () => number, intervalo: number) {
  const app = new Hono()
  app.get('/:token/painel', (c) => {
    const agora = relogio()
    return c.json(db.tx(() => montarPainel(db, tvDoToken(db, c.req.param('token'), agora), agora)))
  })
  app.get('/:token/novidades', (c) => {
    const cursor = zCursor.parse(c.req.query('cursor'))
    const agora = relogio()
    tvDoToken(db, c.req.param('token'), agora)
    return c.json(novidades(db, cursor, agora))
  })
  /** O navegador manda Last-Event-ID quando reconecta sozinho; ele vale mais que o cursor da URL, que é o da primeira conexão. */
  app.get('/:token/fluxo', (c) => {
    const token = c.req.param('token')
    let cursor = zCursor.parse(c.req.header('last-event-id') || c.req.query('cursor'))
    tvDoToken(db, token, relogio())
    c.header('X-Accel-Buffering', 'no')
    return streamSSE(c, async (s) => {
      let sinal = 0
      while (!s.aborted && !s.closed) {
        const agora = relogio()
        const vencido = agora - sinal >= SINAL
        if (vencido) {
          try { tvDoToken(db, token, agora) } catch { await s.writeSSE({ event: 'revogada', data: '{}' }); return }
        }
        const lote = novidades(db, cursor, agora)
        if (vencido || lote.reiniciar || lote.eventos.length) {
          await s.writeSSE({ event: 'lote', id: String(lote.cursor), data: JSON.stringify(lote) })
          cursor = lote.cursor
          sinal = agora
        }
        await s.sleep(intervalo)
      }
    })
  })
  return app
}
