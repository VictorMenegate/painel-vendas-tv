import { describe, expect, test } from 'vitest'
import { vendasEntre } from '../src/core/simulador.ts'
import { instante, MINUTO } from '../src/core/tempo.ts'
import { cenaEm, deslocar, emRepouso, lugarNoRepouso, notasDaMeta, notasDaVenda, type CenaNaTv } from '../src/core/tv.ts'
import { esperaReconexao, medirSaude, podeRetomar, reagir, SEM_SINAL, type Evento, type VendaViva } from '../src/core/vivo.ts'

const T = 1_800_000_000_000
const venda = (id: number, em = T, valor = 1000): VendaViva => ({ id, canal: 'Vitrine', cor: '#fff', produto: 'Coador', cidade: 'Recife', valor, em, cancelada: false })
const evVenda = (id: number, em = T): Evento => ({ id, tipo: 'venda', em, venda: venda(id * 10, em) })
const evMeta = (id: number, escopo: 'dia' | 'mes', valor: number, em = T): Evento => ({ id, tipo: 'meta', em, escopo, nome: 'Meta', valor })
const lote = (eventos: Evento[], reiniciar = false) => ({ cursor: 99, agora: T, reiniciar, eventos })

describe('retomada', () => {
  test('continua de dentro da janela, das bordas também', () => {
    expect(podeRetomar(10, 5, 20)).toBe(true)
    expect(podeRetomar(4, 5, 20)).toBe(true)
    expect(podeRetomar(20, 5, 20)).toBe(true)
    expect(podeRetomar(0, 1, 0)).toBe(true)
  })
  test('recomeça se o trecho foi limpo, se o banco voltou atrás ou se é longe demais', () => {
    expect(podeRetomar(3, 5, 20)).toBe(false)
    expect(podeRetomar(21, 5, 20)).toBe(false)
    expect(podeRetomar(0, 1, 201)).toBe(false)
    expect(podeRetomar(1, 1, 201)).toBe(true)
  })
})

describe('reação', () => {
  test('evento já visto não toca de novo', () => {
    expect(reagir(lote([evVenda(1), evVenda(2)]), 2).som).toBeNull()
    expect(reagir(lote([evVenda(1), evVenda(2)]), 1).vendas.map((v) => v.id)).toEqual([20])
  })
  test('reinício é sempre mudo', () => expect(reagir(lote([evVenda(5), evMeta(6, 'dia', 1)], true), 0)).toEqual({ som: null, vendas: [], outras: 0, festa: null }))
  test('venda atrasada entra em silêncio', () => {
    expect(reagir(lote([evVenda(5, T - 2 * MINUTO)]), 0).som).toBe('venda')
    expect(reagir(lote([evVenda(5, T - 2 * MINUTO - 1)]), 0)).toMatchObject({ som: null, vendas: [] })
  })
  test('rajada mostra as três últimas e conta o resto', () => {
    const r = reagir(lote([1, 2, 3, 4, 5].map((n) => evVenda(n))), 0)
    expect(r.vendas.map((v) => v.id)).toEqual([30, 40, 50])
    expect(r.outras).toBe(2)
  })
  test('venda cancelada no mesmo lote não é anunciada', () => {
    expect(reagir(lote([evVenda(1), { id: 2, tipo: 'cancelamento', em: T, venda: { ...venda(10), cancelada: true } }]), 0).som).toBeNull()
  })
  test('meta vence a venda; mês vence dia; a maior vence a menor', () => {
    expect(reagir(lote([evVenda(1), evMeta(2, 'dia', 100), evMeta(3, 'dia', 200)]), 0)).toMatchObject({ som: 'meta', festa: { valor: 200 } })
    expect(reagir(lote([evMeta(2, 'mes', 50), evMeta(3, 'dia', 200)]), 0).festa).toMatchObject({ escopo: 'mes' })
    expect(reagir(lote([evMeta(2, 'dia', 50, T - 11 * MINUTO)]), 0).festa).toBeNull()
  })
})

describe('saúde do dado', () => {
  const canal = (nome: string, minutos: number | null, limiteMin = 10) => ({ nome, limiteMin, sincronizadoEm: minutos === null ? null : T - minutos * MINUTO })
  test('acusa o canal que passou do próprio limite', () => {
    expect(medirSaude(T, T, [canal('A', 10), canal('B', 11), canal('C', 11, 15), canal('D', null)]).parados).toEqual([{ nome: 'B', minutos: 11 }, { nome: 'D', minutos: null }])
  })
  test('sem conexão não acusa canal', () => {
    expect(medirSaude(T, T - SEM_SINAL, [])).toMatchObject({ conexao: 'ok' })
    expect(medirSaude(T, T - 3 * MINUTO, [canal('A', 60)])).toEqual({ conexao: 'caida', semSinalMin: 3, parados: [] })
  })
  test('mede o canal no instante do retrato e tolera relógio adiantado', () => {
    expect(medirSaude(T + 5 * MINUTO, T + 5 * MINUTO, [canal('A', 8)], T).parados).toEqual([])
    expect(medirSaude(T, T + 9000, [canal('A', -3)])).toEqual({ conexao: 'ok', semSinalMin: 0, parados: [] })
  })
  test('espera dobra até 30 s, com sorteio', () => {
    expect([0, 1, 2, 9, 500].map((n) => esperaReconexao(n, 1))).toEqual([1000, 2000, 4000, 30_000, 30_000])
    expect(esperaReconexao(2, 0)).toBe(2000)
  })
})

describe('tela', () => {
  const cenas: CenaNaTv[] = [{ id: 'dia', segundos: 60 }, { id: 'canais', segundos: 20 }]
  test('a cena sai do relógio', () => {
    expect([0, 59_999, 60_000, 79_999, 80_000].map((t) => cenaEm(t, cenas))).toEqual(['dia', 'dia', 'canais', 'canais', 'dia'])
    expect(cenaEm(123, [])).toBe('dia')
  })
  test('o passeio anda no máximo 1 px por vez e cobre toda a área', () => {
    const vistos = new Set<string>()
    let antes = deslocar(0)
    for (let n = 1; n <= 500; n++) {
      const d = deslocar(n * MINUTO)
      expect(Math.max(Math.abs(d.x - antes.x), Math.abs(d.y - antes.y))).toBeLessThanOrEqual(1)
      expect(d.x >= 0 && d.x <= 13 && d.y >= 0 && d.y <= 8).toBe(true)
      vistos.add(`${d.x},${d.y}`)
      antes = d
    }
    expect(new Set([...vistos].map((v) => v.split(',')[0])).size).toBe(14)
    expect(vistos.size).toBeGreaterThan(60)
  })
  test('repouso atravessa a meia-noite', () => {
    expect([1319, 1320, 0, 389, 390].map((m) => emRepouso(m, 1320, 390))).toEqual([false, true, true, true, false])
    expect([59, 60, 119, 120].map((m) => emRepouso(m, 60, 120))).toEqual([false, true, true, false])
    expect([emRepouso(5, null, null), emRepouso(5, 5, 5)]).toEqual([false, false])
    expect(new Set(Array.from({ length: 101 }, (_, i) => lugarNoRepouso(i * 30_000).x)).size).toBe(101)
  })
  test('venda maior soa mais longa', () => {
    expect([50, 100, 200, 400].map((v) => notasDaVenda(v, 100).length)).toEqual([1, 2, 3, 4])
    expect(notasDaVenda(100, 0)).toHaveLength(2)
    expect(notasDaMeta().length).toBeGreaterThan(4)
  })
})

describe('simulador', () => {
  const canal = { id: 3, vendasDia: 400 }
  const de = instante('2026-06-10', 600), ate = instante('2026-06-10', 720)
  test('um passo longo é igual a muitos curtos, sem perder nem repetir', () => {
    const inteiro = vendasEntre(1, canal, de, ate)
    const partes = []
    for (let t = de; t < ate; t += 7001) partes.push(...vendasEntre(1, canal, t, Math.min(t + 7001, ate)))
    expect(inteiro.length).toBeGreaterThan(20)
    expect(partes).toEqual(inteiro)
  })
  test('a velocidade muda a quantidade; intervalo vazio não vende', () => {
    expect(vendasEntre(1, canal, de, ate, 5).length).toBeGreaterThan(vendasEntre(1, canal, de, ate).length * 3)
    expect(vendasEntre(1, canal, ate, ate)).toEqual([])
  })
  test('dia e minuto acompanham o instante na virada', () => {
    const v = vendasEntre(1, { id: 1, vendasDia: 9000 }, instante('2026-06-10', 1430), instante('2026-06-11', 10))
    expect(new Set(v.map((x) => x.dia))).toEqual(new Set(['2026-06-10', '2026-06-11']))
    for (const x of v) expect(Math.floor((x.em - instante(x.dia)) / MINUTO)).toBe(x.minuto)
  })
})
