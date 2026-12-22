import { describe, expect, test } from 'vitest'
import { distribuir, faixasCruzadas, pesosDosDias, problemaNasFaixas, situacaoDoMes, type DiaDoMes } from '../src/core/metas.ts'
import { sorteador } from '../src/core/simulador.ts'
import { diaDaSemana, diasDoMes, diaValido, duracao, hora, instante, local, somarDias, somarMeses } from '../src/core/tempo.ts'

describe('tempo', () => {
  test('o dia é o da loja, não o de Greenwich', () => {
    expect(local(Date.parse('2026-03-01T02:30:00Z'))).toEqual({ dia: '2026-02-28', minuto: 23 * 60 + 30 })
    expect(instante('2026-02-28', 23 * 60 + 30)).toBe(Date.parse('2026-03-01T02:30:00Z'))
  })
  test('ida e volta, inclusive nos anos em que havia horário de verão', () => {
    for (const dia of ['2026-06-15', '2018-11-03', '2018-11-04', '2018-11-05', '2019-02-16', '2019-02-17'])
      for (const minuto of [120, 720, 1380]) expect(local(instante(dia, minuto))).toEqual({ dia, minuto })
  })
  test('meses, bissexto e virada de ano', () => {
    expect(diasDoMes('2028-02')).toHaveLength(29)
    expect(diasDoMes('2026-02').at(-1)).toBe('2026-02-28')
    expect(somarMeses('2026-12', 1)).toBe('2027-01')
    expect(somarMeses('2026-01', -1)).toBe('2025-12')
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(diaDaSemana('2026-12-20')).toBe(0)
  })
  test('dia que não existe é recusado', () => {
    expect(diaValido('2026-02-28')).toBe(true)
    for (const d of ['2026-02-30', '2026-13-01', '2026-2-1', '']) expect(diaValido(d)).toBe(false)
  })
  test('textos de hora e duração', () => {
    expect([hora(0), hora(545), hora(1440)]).toEqual(['00:00', '09:05', '00:00'])
    expect([duracao(0), duracao(59.6), duracao(60), duracao(95), duracao(1440), duracao(3000)]).toEqual(['0 min', '1 h', '1 h', '1 h 35 min', '1 dia', '2 dias'])
  })
})

describe('distribuir', () => {
  test('a soma é sempre o total e cada parte erra menos de um centavo', () => {
    const r = sorteador(42)
    for (let n = 0; n < 500; n++) {
      const pesos = Array.from({ length: 28 + Math.floor(r() * 4) }, () => (r() < 0.2 ? 0 : Math.floor(r() * 300)))
      const soma = pesos.reduce((a, b) => a + b, 0)
      const total = Math.floor(r() * 1e9)
      const partes = distribuir(total, pesos)
      expect(partes.reduce((a, b) => a + b, 0)).toBe(soma ? total : 0)
      partes.forEach((p, i) => { if (soma) expect(Math.abs(p - (total * pesos[i]!) / soma)).toBeLessThan(1) })
    }
  })
  test('dia sem peso não recebe nem centavo de sobra', () => {
    expect(distribuir(100, [0, 1, 1, 1])).toEqual([0, 34, 33, 33])
    expect(distribuir(2, [1, 0, 1, 1])).toEqual([1, 0, 1, 0])
  })
  test('sem peso nenhum não há meta', () => expect(distribuir(100, [0, 0])).toEqual([0, 0]))
})

test('dia especial vence o dia da semana', () => {
  const pesos = [0, 100, 100, 100, 100, 100, 50]
  expect(pesosDosDias(['2026-12-25', '2026-12-26', '2026-12-27'], { pesos, especiais: [{ dia: '2026-12-25', peso: 0, motivo: 'Natal' }, { dia: '2026-12-27', peso: 200, motivo: 'Feira' }] })).toEqual([0, 50, 200])
})

describe('faixas', () => {
  const f = (nome: string, valor: number, principal = false) => ({ nome, valor, principal })
  test('validação', () => {
    expect(problemaNasFaixas([f('Base', 10), f('Meta', 20, true)])).toBeNull()
    expect(problemaNasFaixas([])).toMatch('ao menos uma')
    expect(problemaNasFaixas([f('Base', 10), f('Meta', 20)])).toMatch('única')
    expect(problemaNasFaixas([f('Base', 10, true), f('Meta', 20, true)])).toMatch('única')
    expect(problemaNasFaixas([f('Meta', 10, true), f(' meta', 20)])).toMatch('mesmo nome')
    expect(problemaNasFaixas([f('Base', 20), f('Meta', 20, true)])).toMatch('maior que')
    expect(problemaNasFaixas([f('Meta', 0, true)])).toMatch('zero')
  })
  test('cruzar inclui o valor exato, várias de uma vez, e não repete', () => {
    const l = [f('Base', 100), f('Meta', 200, true), f('Super', 300)]
    expect(faixasCruzadas(99, 100, l).map((x) => x.nome)).toEqual(['Base'])
    expect(faixasCruzadas(50, 250, l).map((x) => x.nome)).toEqual(['Base', 'Meta'])
    expect(faixasCruzadas(100, 199, l)).toEqual([])
    expect(faixasCruzadas(300, 100, l)).toEqual([])
    expect(faixasCruzadas(0, 10, [f('Livre', 0)])).toEqual([])
  })
})

describe('situação do mês', () => {
  const dia = (n: number, peso: number, meta: number, real: number): DiaDoMes => ({ dia: `2026-06-0${n}`, peso, meta, real })
  const dias = [dia(1, 100, 100, 80), dia(2, 100, 100, 130), dia(3, 100, 100, 40), dia(4, 50, 50, 0)]
  test('hoje entra pela metade no plano e inteiro no que falta', () => {
    const s = situacaoDoMes(dias, '2026-06-03', 50)
    expect(s).toMatchObject({ real: 250, esperado: 250, diferenca: 0, projecao: 350, diasUteis: 3.5, diasUteisRestantes: 1.5 })
    // Antes de hoje: 210. Faltam 140 em 1,5 dia.
    expect(s.porDiaUtil).toBe(94)
  })
  test('meta já feita pede zero; fim sem dias com peso não pede nada', () => {
    expect(situacaoDoMes([dia(1, 100, 100, 500), dia(2, 100, 100, 0)], '2026-06-02', 0).porDiaUtil).toBe(0)
    expect(situacaoDoMes([dia(1, 100, 100, 10), dia(2, 0, 0, 0)], '2026-06-02', 0).porDiaUtil).toBeNull()
  })
  test('começo do mês e mês sem meta não projetam', () => {
    expect(situacaoDoMes(dias.map((d) => ({ ...d, real: 0 })), '2026-06-01', 5).projecao).toBeNull()
    expect(situacaoDoMes(dias.map((d) => ({ ...d, meta: 0, peso: 0 })), '2026-06-03', 0)).toMatchObject({ projecao: null, porDiaUtil: null, esperado: 0 })
  })
})
