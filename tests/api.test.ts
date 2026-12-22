import { beforeEach, describe, expect, test } from 'vitest'
import type { Lote } from '../src/core/vivo.ts'
import { instante, MINUTO } from '../src/core/tempo.ts'
import { createApp } from '../src/server/app.ts'
import { abrirNode } from '../src/server/db-node.ts'
import type { Db } from '../src/server/db.ts'
import type { Painel } from '../src/server/painel.ts'
import { criarTabelas, semear } from '../src/server/schema.ts'
import { passo } from '../src/server/vendas.ts'

/** Quarta-feira, 15h. */
const T0 = instante('2026-06-10', 900)
let agora = T0, db: Db, token = '', app: ReturnType<typeof createApp>

const pedir = async (url: string, method = 'GET', corpo?: unknown, headers: Record<string, string> = {}) => {
  const r = await app.request(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: corpo === undefined ? undefined : JSON.stringify(corpo) })
  return { status: r.status, corpo: (r.status === 204 ? null : await r.json()) as any }
}
const painel = async () => (await pedir(`/api/tv/${token}/painel`)).corpo as Painel
const novidades = async (cursor: number) => (await pedir(`/api/tv/${token}/novidades?cursor=${cursor}`)).corpo as Lote
const vender = (valor: number, canalId = 1) => pedir('/api/gestao/vendas', 'POST', { canalId, valor })
const plano = async (mes = '2026-06') => (await pedir(`/api/gestao/metas/${mes}`)).corpo.plano

beforeEach(() => {
  agora = T0
  db = abrirNode()
  criarTabelas(db)
  semear(db, T0)
  app = createApp(db, { agora: () => agora, intervalo: 5 })
  token = db.get<{ token: string }>('SELECT token FROM tv ORDER BY id')!.token
})

describe('painel', () => {
  test('os recortes batem com o total', async () => {
    const p = await painel()
    expect(p.dia.total).toBeGreaterThan(0)
    expect(p.canais.reduce((a, c) => a + c.total, 0)).toBe(p.dia.total)
    expect(p.dia.serie.at(-1)![1]).toBe(p.dia.total)
    expect(p.mes.dias.find((d) => d.dia === '2026-06-10')).toMatchObject({ real: p.dia.total, meta: p.dia.meta })
    expect(p.mes.dias.reduce((a, d) => a + d.meta, 0)).toBe(p.mes.meta)
    expect(p.mes.situacao.real).toBe(p.mes.dias.reduce((a, d) => a + d.real, 0))
  })
  test('a comparação para no mesmo instante do relógio', async () => {
    const p = await painel()
    const t = db.get<{ t: number }>('SELECT SUM(valor) AS t FROM venda WHERE cancelada_em IS NULL AND dia = ? AND em <= ?', '2026-06-03', T0 - 7 * 86_400_000)!.t
    expect(p.dia.passada).toBe(t)
    expect(p.dia.seriePassada.at(-1)![1]).toBeGreaterThan(t)
  })
  test('mês sem meta ainda mostra as vendas', async () => {
    db.run('DELETE FROM mes')
    const p = await painel()
    expect(p.dia).toMatchObject({ meta: 0, faixas: [], ritmo: { estado: 'sem-meta' } })
    expect(p.dia.total).toBeGreaterThan(0)
  })
  test('semear de novo não duplica', () => {
    const n = db.get('SELECT COUNT(*) AS n FROM venda')
    semear(db, T0)
    expect(db.get('SELECT COUNT(*) AS n FROM venda')).toEqual(n)
  })
  test('link errado, cursor inválido e rota desconhecida', async () => {
    expect((await pedir('/api/tv/nada/painel')).status).toBe(404)
    expect((await pedir('/api/tv/nada/fluxo?cursor=0')).status).toBe(404)
    expect((await pedir(`/api/tv/${token}/novidades?cursor=x`)).status).toBe(400)
    expect((await pedir(`/api/tv/${token}/novidades?cursor=-1`)).status).toBe(400)
    expect((await pedir('/api/nada')).status).toBe(404)
  })
})

describe('eventos', () => {
  test('venda chega uma vez a quem segue do cursor', async () => {
    const { cursor, dia } = await painel()
    expect((await novidades(cursor)).eventos).toEqual([])
    const { status, corpo } = await vender(12_345)
    expect(status).toBe(201)
    const l = await novidades(cursor)
    expect(l.eventos).toMatchObject([{ tipo: 'venda', venda: { id: corpo.id, valor: 12_345, cancelada: false } }])
    expect((await novidades(l.cursor)).eventos).toEqual([])
    expect((await painel()).dia.total).toBe(dia.total + 12_345)
  })
  test('cancelar desconta, avisa e não repete', async () => {
    const antes = await painel()
    const { corpo } = await vender(5000)
    expect((await pedir(`/api/gestao/vendas/${corpo.id}/cancelar`, 'POST')).status).toBe(200)
    expect((await pedir(`/api/gestao/vendas/${corpo.id}/cancelar`, 'POST')).status).toBe(409)
    expect((await pedir('/api/gestao/vendas/99999999/cancelar', 'POST')).status).toBe(404)
    expect((await painel()).dia.total).toBe(antes.dia.total)
    expect((await novidades(antes.cursor)).eventos.map((e) => e.tipo)).toEqual(['venda', 'cancelamento'])
  })
  test('cursor à frente do banco manda recomeçar', async () => {
    const { cursor } = await painel()
    expect(await novidades(cursor + 50)).toMatchObject({ reiniciar: true, cursor, eventos: [] })
  })
  test('faixa do dia é festejada uma vez, mesmo caindo e voltando', async () => {
    const p = await painel()
    const base = p.dia.faixas.find((f) => f.valor > p.dia.total)!
    const falta = base.valor - p.dia.total
    await vender(falta - 1)
    expect((await novidades(p.cursor)).eventos.map((e) => e.tipo)).toEqual(['venda'])
    const { corpo } = await vender(1)
    expect((await novidades(p.cursor)).eventos.filter((e) => e.tipo === 'meta')).toMatchObject([{ escopo: 'dia', nome: base.nome, valor: base.valor }])
    await pedir(`/api/gestao/vendas/${corpo.id}/cancelar`, 'POST')
    await vender(10)
    expect((await novidades(p.cursor)).eventos.filter((e) => e.tipo === 'meta')).toHaveLength(1)
  })
  test('baixar a meta não faz festa; o horário da meta batida aparece', async () => {
    const p = await painel()
    const atual = await plano()
    const menor = { ...atual, faixas: [{ nome: 'Meta', valor: 100_000, principal: true }] }
    expect((await pedir('/api/gestao/metas/2026-06', 'PUT', menor)).status).toBe(200)
    await vender(500)
    expect((await novidades(p.cursor)).eventos.map((e) => e.tipo)).toEqual(['config', 'venda'])
    expect((await painel()).dia).toMatchObject({ ritmo: { estado: 'batida' }, batidaEm: T0 })
  })
})

describe('fluxo SSE', () => {
  async function ler(url: string, ate: (t: string) => boolean, headers: Record<string, string> = {}) {
    const r = await app.request(url, { headers })
    expect(r.headers.get('content-type')).toMatch('text/event-stream')
    const leitor = r.body!.getReader()
    let texto = ''
    while (!ate(texto)) { const { value, done } = await leitor.read(); if (done) break; texto += new TextDecoder().decode(value) }
    await leitor.cancel()
    return texto
  }
  test('abre com um sinal, entrega a venda com id e retoma pelo Last-Event-ID', async () => {
    const { cursor } = await painel()
    await vender(777)
    const t = await ler(`/api/tv/${token}/fluxo?cursor=${cursor}`, (x) => x.includes('"valor":777'))
    expect(t).toMatch(`id: ${cursor + 1}`)
    const r = await ler(`/api/tv/${token}/fluxo?cursor=${cursor}`, (x) => x.includes('\n\n'), { 'last-event-id': String(cursor + 1) })
    expect(r).toMatch('"eventos":[]')
  })
  test('sem venda, manda sinal a cada 15 s', async () => {
    const { cursor } = await painel()
    // Relógio que anda 5 s a cada leitura.
    app = createApp(db, { agora: () => (agora += 5000), intervalo: 1 })
    const t = await ler(`/api/tv/${token}/fluxo?cursor=${cursor}`, (x) => x.split('event: lote').length > 3)
    const sinais = [...t.matchAll(/"agora":(\d+)/g)].map((m) => Number(m[1]))
    expect(sinais[1]! - sinais[0]!).toBe(15_000)
  })
  test('trocar o link derruba a TV aberta', async () => {
    const { cursor } = await painel()
    let trocou = false
    const t = await ler(`/api/tv/${token}/fluxo?cursor=${cursor}`, (x) => {
      if (!trocou && x) { trocou = true; void pedir('/api/gestao/tvs/1/token', 'POST').then(() => { agora += 16_000 }) }
      return x.includes('revogada')
    })
    expect(t).toMatch('event: revogada')
    expect((await pedir(`/api/tv/${token}/painel`)).status).toBe(404)
  })
})

describe('simulador', () => {
  test('passos curtos vendem com evento e renovam a sincronia', async () => {
    const p = await painel()
    for (let i = 0; i < 60; i++) { agora += MINUTO; passo(db, agora) }
    const d = await painel()
    expect(d.dia.total).toBeGreaterThan(p.dia.total)
    expect(d.canais.every((c) => c.sincronizadoEm === agora)).toBe(true)
    expect((await novidades(p.cursor)).eventos.filter((e) => e.tipo === 'venda')).toHaveLength(d.dia.vendas - p.dia.vendas)
  })
  test('depois de horas parado, repõe o atraso num aviso só', async () => {
    const p = await painel()
    agora += 3 * 60 * MINUTO
    passo(db, agora)
    const d = await painel()
    const { eventos } = await novidades(p.cursor)
    const lote = eventos.find((e) => e.tipo === 'lote')
    const vendas = eventos.filter((e) => e.tipo === 'venda').length
    expect(lote).toBeDefined()
    expect((lote as { quantidade: number }).quantidade + vendas).toBe(d.dia.vendas - p.dia.vendas)
    const n = d.dia.vendas
    passo(db, agora)
    expect((await painel()).dia.vendas).toBe(n)
  })
  test('canal derrubado não avança; tudo parado também não', async () => {
    expect((await pedir('/api/gestao/canais/2', 'PATCH', { pausado: true })).status).toBe(200)
    agora += 20 * MINUTO
    passo(db, agora)
    const c = (await painel()).canais
    expect(c.find((x) => x.id === 2)!.sincronizadoEm).toBe(T0)
    expect(c.find((x) => x.id === 1)!.sincronizadoEm).toBe(agora)
    await pedir('/api/gestao/simulador', 'PUT', { ligado: false, velocidade: 5 })
    const antes = agora
    agora += MINUTO
    passo(db, agora)
    expect((await painel()).canais.find((x) => x.id === 1)!.sincronizadoEm).toBe(antes)
    expect((await pedir('/api/gestao/simulador')).corpo).toMatchObject({ ligado: false, velocidade: 5 })
  })
  test('eventos velhos saem, e quem estava neles recomeça', async () => {
    const { cursor } = await painel()
    await vender(100)
    agora += 3 * 86_400_000
    passo(db, agora)
    await vender(100)
    expect(await novidades(cursor - 1)).toMatchObject({ reiniciar: true })
  })
  test('recusa valor, canal e limite inválidos', async () => {
    expect((await vender(0)).status).toBe(400)
    expect((await vender(10.5)).status).toBe(400)
    expect((await vender(100, 99)).status).toBe(404)
    expect((await pedir('/api/gestao/canais/1', 'PATCH', { limiteMin: 0 })).status).toBe(400)
    expect((await pedir('/api/gestao/canais/99', 'PATCH', { limiteMin: 5 })).status).toBe(404)
    expect((await pedir('/api/gestao/simulador', 'PUT', { ligado: true, velocidade: 50 })).status).toBe(400)
  })
})

describe('metas', () => {
  test('grava o próximo mês e distribui sem perder centavo', async () => {
    const p = { faixas: [{ nome: 'Meta', valor: 10_000_001, principal: true }], pesos: [0, 100, 100, 100, 100, 100, 0], especiais: [{ dia: '2026-08-11', peso: 0, motivo: 'Inventário' }] }
    expect((await pedir('/api/gestao/metas/2026-08')).corpo.plano).toBeNull()
    expect((await pedir('/api/gestao/metas/2026-08', 'PUT', p)).status).toBe(200)
    const { corpo } = await pedir('/api/gestao/metas/2026-08')
    expect(corpo.plano).toEqual(p)
    expect(corpo.dias.reduce((a: number, d: { meta: number }) => a + d.meta, 0)).toBe(10_000_001)
    expect(corpo.dias.find((d: { dia: string }) => d.dia === '2026-08-11').meta).toBe(0)
  })
  test('recusas não deixam nada pela metade', async () => {
    const atual = await plano()
    const tentar = async (m: object, mes = '2026-06') => (await pedir(`/api/gestao/metas/${mes}`, 'PUT', { ...atual, ...m })).status
    expect(await tentar({}, '2026-05')).toBe(409)
    expect(await tentar({}, '2026-13')).toBe(400)
    expect(await tentar({ faixas: [...atual.faixas].reverse() })).toBe(422)
    expect(await tentar({ especiais: [{ dia: '2026-07-01', peso: 0, motivo: 'x' }] })).toBe(422)
    expect(await tentar({ especiais: [{ dia: '2026-06-31', peso: 0, motivo: 'x' }] })).toBe(400)
    expect(await tentar({ especiais: [{ dia: '2026-06-02', peso: 0, motivo: 'x' }, { dia: '2026-06-02', peso: 1, motivo: 'y' }] })).toBe(422)
    expect(await tentar({ pesos: [0, 0, 0, 0, 0, 0, 0], especiais: [] })).toBe(422)
    expect(await tentar({ pesos: [1, 2] })).toBe(400)
    expect(await plano()).toEqual(atual)
  })
})

describe('TVs', () => {
  const nova = { nome: 'Recepção', cenas: [{ id: 'mes', segundos: 30 }], volume: 0, antimarca: true, repousoDe: 1320, repousoAte: 420 }
  test('cria, configura, avisa a tela e exclui', async () => {
    const { cursor } = await painel()
    const { corpo } = await pedir('/api/gestao/tvs', 'POST', nova)
    expect(corpo.token).toMatch(/^[\w-]{24}$/)
    expect((await pedir(`/api/tv/${corpo.token}/painel`)).corpo.tv).toMatchObject({ nome: 'Recepção', repousoDe: 1320 })
    await pedir(`/api/gestao/tvs/${corpo.id}`, 'PUT', { ...nova, repousoDe: null, repousoAte: null })
    expect((await novidades(cursor)).eventos).toMatchObject([{ tipo: 'config' }])
    expect((await pedir(`/api/gestao/tvs/${corpo.id}`, 'DELETE')).status).toBe(204)
    expect((await pedir(`/api/tv/${corpo.token}/painel`)).status).toBe(404)
  })
  test('a última não sai, e entrada ruim é recusada', async () => {
    expect((await pedir('/api/gestao/tvs/2', 'DELETE')).status).toBe(204)
    expect((await pedir('/api/gestao/tvs/1', 'DELETE')).status).toBe(409)
    expect((await pedir('/api/gestao/tvs/2', 'DELETE')).status).toBe(404)
    for (const m of [{ cenas: [] }, { cenas: [{ id: 'dia', segundos: 5 }] }, { cenas: [nova.cenas[0], nova.cenas[0]] }, { repousoAte: null }, { nome: ' ' }])
      expect((await pedir('/api/gestao/tvs', 'POST', { ...nova, ...m })).status).toBe(400)
    expect((await pedir('/api/gestao/tvs/9', 'PUT', nova)).status).toBe(404)
  })
})

test('com senha, a gestão fecha e a TV segue aberta pelo link', async () => {
  app = createApp(db, { agora: () => agora, senha: 'exemplo-local' })
  expect((await pedir('/api/gestao/tvs')).status).toBe(401)
  expect((await pedir('/api/gestao/tvs', 'GET', undefined, { authorization: 'Bearer errada' })).status).toBe(401)
  expect((await pedir('/api/gestao/tvs', 'GET', undefined, { authorization: 'Bearer exemplo-local' })).status).toBe(200)
  expect((await pedir(`/api/tv/${token}/painel`)).status).toBe(200)
})
