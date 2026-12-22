import { Hono } from 'hono'
import { z } from 'zod'
import { problemaNasFaixas } from '../core/metas.ts'
import { diaValido, local, mesDe, somarMeses } from '../core/tempo.ts'
import type { Db } from './db.ts'
import { ErroDeRegra } from './erros.ts'
import { curvaDoDia, lerMes, ultimasVendas } from './painel.ts'
import { faixasDoDia, gravarPlano, lerPlano } from './planos.ts'
import { listarTvs, novoToken } from './tvs.ts'
import { avisarConfig, cancelarVenda, lerConfig, marcarConquistas, registrarVendas, totalDoDia } from './vendas.ts'

const zId = z.coerce.number().int().positive()
const zMes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês inválido')
const zValor = z.number().int().positive().max(100_000_000_000)
const zPlano = z.object({
  faixas: z.array(z.object({ nome: z.string().trim().min(1, 'Dê um nome à faixa').max(20), valor: zValor, principal: z.boolean() })).min(1).max(5),
  pesos: z.array(z.number().int().min(0).max(300)).length(7),
  especiais: z.array(z.object({ dia: z.string().refine(diaValido, 'Dia inválido'), peso: z.number().int().min(0).max(500), motivo: z.string().trim().min(1, 'Diga o motivo').max(40) })).max(31),
})
const zMinuto = z.number().int().min(0).max(1439).nullable()
const zTv = z.object({
  nome: z.string().trim().min(1, 'Dê um nome à TV').max(40),
  cenas: z.array(z.object({ id: z.enum(['dia', 'canais', 'mes']), segundos: z.number().int().min(10).max(600) })).min(1, 'Escolha ao menos uma cena').max(3)
    .refine((l) => new Set(l.map((c) => c.id)).size === l.length, 'Cena repetida'),
  volume: z.number().int().min(0).max(100), antimarca: z.boolean(), repousoDe: zMinuto, repousoAte: zMinuto,
}).refine((t) => (t.repousoDe === null) === (t.repousoAte === null), 'Informe o começo e o fim do repouso')

export function rotasGestao(db: Db, relogio: () => number) {
  const app = new Hono()

  app.get('/metas/:mes', (c) => {
    const mes = zMes.parse(c.req.param('mes'))
    const hoje = local(relogio()).dia
    const { plano, dias } = lerMes(db, mes)
    const { curva, dias: diasNaCurva } = curvaDoDia(db, hoje)
    return c.json({ mes, hoje, plano, anterior: lerPlano(db, somarMeses(mes, -1)), encerrado: mes < mesDe(hoje), dias, curva, diasNaCurva })
  })
  app.put('/metas/:mes', async (c) => {
    const mes = zMes.parse(c.req.param('mes'))
    const plano = zPlano.parse(await c.req.json())
    const agora = relogio()
    if (mes < mesDe(local(agora).dia)) throw new ErroDeRegra('Mês encerrado não muda', 409)
    const problema = problemaNasFaixas(plano.faixas)
    if (problema) throw new ErroDeRegra(problema)
    if (plano.especiais.some((e) => mesDe(e.dia) !== mes)) throw new ErroDeRegra('Dia especial fora do mês')
    if (new Set(plano.especiais.map((e) => e.dia)).size !== plano.especiais.length) throw new ErroDeRegra('Dia especial repetido')
    db.tx(() => {
      gravarPlano(db, mes, plano)
      if (!lerMes(db, mes).dias.some((d) => d.peso > 0)) throw new ErroDeRegra('Ao menos um dia precisa ter peso')
      marcarConquistas(db, agora)
      avisarConfig(db, agora)
    })
    return c.json({ ok: true })
  })

  app.get('/tvs', (c) => c.json({ agora: relogio(), tvs: listarTvs(db) }))
  app.post('/tvs', async (c) => {
    const t = zTv.parse(await c.req.json())
    const token = novoToken()
    const { id } = db.run('INSERT INTO tv (nome, token, cenas, volume, antimarca, repouso_de, repouso_ate) VALUES (?, ?, ?, ?, ?, ?, ?)', t.nome, token, JSON.stringify(t.cenas), t.volume, t.antimarca ? 1 : 0, t.repousoDe, t.repousoAte)
    return c.json({ id, token }, 201)
  })
  app.put('/tvs/:id', async (c) => {
    const id = zId.parse(c.req.param('id'))
    const t = zTv.parse(await c.req.json())
    db.tx(() => {
      const r = db.run('UPDATE tv SET nome = ?, cenas = ?, volume = ?, antimarca = ?, repouso_de = ?, repouso_ate = ? WHERE id = ?', t.nome, JSON.stringify(t.cenas), t.volume, t.antimarca ? 1 : 0, t.repousoDe, t.repousoAte, id)
      if (!r.mudou) throw new ErroDeRegra('TV não encontrada', 404)
      avisarConfig(db, relogio())
    })
    return c.json({ ok: true })
  })
  app.post('/tvs/:id/token', (c) => {
    const token = novoToken()
    if (!db.run('UPDATE tv SET token = ?, vista_em = NULL WHERE id = ?', token, zId.parse(c.req.param('id'))).mudou) throw new ErroDeRegra('TV não encontrada', 404)
    return c.json({ token })
  })
  app.delete('/tvs/:id', (c) => {
    const id = zId.parse(c.req.param('id'))
    db.tx(() => {
      if (!db.get('SELECT 1 FROM tv WHERE id = ?', id)) throw new ErroDeRegra('TV não encontrada', 404)
      if (db.get<{ n: number }>('SELECT COUNT(*) AS n FROM tv')!.n === 1) throw new ErroDeRegra('Deixe ao menos uma TV', 409)
      db.run('DELETE FROM tv WHERE id = ?', id)
    })
    return c.body(null, 204)
  })

  app.get('/simulador', (c) => {
    const agora = relogio()
    const { dia } = local(agora)
    const total = totalDoDia(db, dia)
    const proxima = faixasDoDia(lerPlano(db, mesDe(dia)), dia).find((f) => f.valor > total)
    const { simulador, velocidade } = lerConfig(db)
    return c.json({
      agora, ligado: simulador === 1, velocidade, total, proxima: proxima ? { nome: proxima.nome, falta: proxima.valor - total } : null,
      canais: db.all<{ pausado: number }>('SELECT id, nome, cor, vendas_dia AS vendasDia, limite_min AS limiteMin, pausado, sincronizado_em AS sincronizadoEm FROM canal ORDER BY id').map((x) => ({ ...x, pausado: x.pausado === 1 })),
      vendas: ultimasVendas(db, 20),
    })
  })
  app.put('/simulador', async (c) => {
    const p = z.object({ ligado: z.boolean(), velocidade: z.number().int().min(1).max(20) }).parse(await c.req.json())
    db.run('UPDATE config SET simulador = ?, velocidade = ? WHERE id = 1', p.ligado ? 1 : 0, p.velocidade)
    return c.json({ ok: true })
  })
  app.patch('/canais/:id', async (c) => {
    const id = zId.parse(c.req.param('id'))
    const p = z.object({ pausado: z.boolean(), limiteMin: z.number().int().min(1, 'De 1 a 240 min').max(240, 'De 1 a 240 min') }).partial().parse(await c.req.json())
    db.tx(() => {
      const r = db.run('UPDATE canal SET pausado = COALESCE(?, pausado), limite_min = COALESCE(?, limite_min) WHERE id = ?', p.pausado === undefined ? null : Number(p.pausado), p.limiteMin ?? null, id)
      if (!r.mudou) throw new ErroDeRegra('Canal não encontrado', 404)
      avisarConfig(db, relogio())
    })
    return c.json({ ok: true })
  })
  app.post('/vendas', async (c) => {
    const p = z.object({ canalId: z.number().int().positive(), valor: zValor }).parse(await c.req.json())
    const agora = relogio()
    if (!db.get('SELECT 1 FROM canal WHERE id = ?', p.canalId)) throw new ErroDeRegra('Canal não encontrado', 404)
    const id = registrarVendas(db, [{ ...p, produto: 'Venda manual', cidade: 'Balcão', em: agora, ...local(agora) }], agora)
    return c.json({ id }, 201)
  })
  app.post('/vendas/:id/cancelar', (c) => { cancelarVenda(db, zId.parse(c.req.param('id')), relogio()); return c.json({ ok: true }) })
  return app
}
