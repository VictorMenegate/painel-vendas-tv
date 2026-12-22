import { describe, expect, test } from 'vitest'
import { aprenderCurva, CURVA_PADRAO, fracaoAte, medirRitmo, minutoDaFracao } from '../src/core/ritmo.ts'

const horas = (o: Record<number, number>) => Array.from({ length: 24 }, (_, h) => o[h] ?? 0)
/** Metade às 9h, metade às 15h; nada entre as duas. */
const comBuraco = aprenderCurva([horas({ 9: 1, 15: 1 })], 1).curva

describe('curva', () => {
  test('vai de 0 a 1 sem descer', () => {
    expect(CURVA_PADRAO).toHaveLength(25)
    expect([CURVA_PADRAO[0], CURVA_PADRAO[24]]).toEqual([0, 1])
    CURVA_PADRAO.slice(1).forEach((v, i) => expect(v).toBeGreaterThanOrEqual(CURVA_PADRAO[i]!))
  })
  test('dia de promoção não domina a média', () => {
    const { curva, dias } = aprenderCurva([horas({ 8: 100 }), horas({ 20: 100_000 })], 2)
    expect(dias).toBe(2)
    expect(curva[12]).toBeCloseTo(0.5)
  })
  test('dias zerados não contam e poucos dias caem na padrão', () => {
    expect(aprenderCurva([horas({ 8: 1 }), horas({}), horas({}), horas({})])).toEqual({ curva: CURVA_PADRAO, dias: 0 })
  })
  test('interpola dentro da hora e prende fora do dia', () => {
    expect(fracaoAte(comBuraco, 9 * 60 + 30)).toBeCloseTo(0.25)
    expect(fracaoAte(comBuraco, 12 * 60)).toBeCloseTo(0.5)
    expect([fracaoAte(comBuraco, -5), fracaoAte(comBuraco, 5000)]).toEqual([0, 1])
  })
  test('o inverso desfaz a curva', () => {
    for (let m = 5; m < 1440; m += 37) expect(minutoDaFracao(CURVA_PADRAO, fracaoAte(CURVA_PADRAO, m))).toBeCloseTo(m, 6)
  })
  test('no trecho plano vale o primeiro minuto que chega lá', () => {
    expect(minutoDaFracao(comBuraco, 0.5)).toBeCloseTo(600)
    expect(minutoDaFracao(comBuraco, 0.51)).toBeCloseTo(15 * 60 + 1.2)
    expect(minutoDaFracao(comBuraco, 1)).toBeCloseTo(16 * 60)
    expect([minutoDaFracao(comBuraco, 0), minutoDaFracao(comBuraco, 1.2)]).toEqual([0, 1440])
  })
})

describe('ritmo', () => {
  test('adiantado e atrasado em reais e em minutos', () => {
    const meio = 9 * 60 + 30
    expect(medirRitmo(30_000, 100_000, comBuraco, meio)).toMatchObject({ estado: 'adiantado', esperado: 25_000, diferenca: 5000, minutos: 6 })
    expect(medirRitmo(20_000, 100_000, comBuraco, meio)).toMatchObject({ estado: 'atrasado', diferenca: -5000, minutos: -6 })
  })
  test('até 1% da meta é ruído', () => {
    expect(medirRitmo(26_000, 100_000, comBuraco, 570).estado).toBe('no-ritmo')
    expect(medirRitmo(26_001, 100_000, comBuraco, 570).estado).toBe('adiantado')
    expect(medirRitmo(24_000, 100_000, comBuraco, 570).estado).toBe('no-ritmo')
  })
  test('madrugada sem venda está no ritmo e não projeta', () => {
    expect(medirRitmo(0, 100_000, comBuraco, 200)).toMatchObject({ estado: 'no-ritmo', esperado: 0, projecao: null })
  })
  test('projeta só com 15% da curva andada', () => {
    expect(medirRitmo(14_000, 100_000, comBuraco, 556).projecao).toBeNull()
    expect(medirRitmo(30_000, 100_000, comBuraco, 570).projecao).toBe(120_000)
  })
  test('um centavo antes não é meta batida', () => {
    expect(medirRitmo(99_999, 100_000, comBuraco, 1439).estado).toBe('no-ritmo')
    expect(medirRitmo(100_000, 100_000, comBuraco, 600).estado).toBe('batida')
  })
  test('sem meta não há ritmo', () => expect(medirRitmo(500, 0, comBuraco, 600)).toEqual({ estado: 'sem-meta', esperado: 0, diferenca: 0, minutos: 0, projecao: null }))
})
