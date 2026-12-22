import { DIA_MIN } from './tempo.ts'

/** Fração acumulada do dia no começo de cada hora: 25 pontos, de 0 a 1. */
export type Curva = number[]

export const CURVA_PADRAO: Curva = acumular([6, 3, 2, 1, 1, 3, 10, 22, 38, 52, 60, 64, 66, 58, 52, 50, 50, 52, 56, 64, 70, 66, 44, 20])!

function acumular(horas: number[]): Curva | null {
  const total = horas.reduce((a, b) => a + b, 0)
  if (total <= 0) return null
  let soma = 0
  return [0, ...horas.map((h, i) => { soma += h; return i === 23 ? 1 : soma / total })]
}

/** Cada dia pesa igual: um dia de promoção não dita o formato dos outros. Menos de `minimo` dias com venda usa a curva padrão. */
export function aprenderCurva(dias: number[][], minimo = 4): { curva: Curva; dias: number } {
  const uteis = dias.filter((d) => d.some((v) => v > 0))
  if (uteis.length < minimo) return { curva: CURVA_PADRAO, dias: 0 }
  const media = Array<number>(24).fill(0)
  for (const d of uteis) {
    const total = d.reduce((a, b) => a + b, 0)
    for (let h = 0; h < 24; h++) media[h]! += (d[h] ?? 0) / total / uteis.length
  }
  return { curva: acumular(media)!, dias: uteis.length }
}

/** Fração do dia esperada até o minuto (aceita fração de minuto). */
export function fracaoAte(curva: Curva, minuto: number): number {
  const m = Math.max(0, Math.min(DIA_MIN, minuto))
  const h = Math.min(23, Math.floor(m / 60))
  return curva[h]! + (curva[h + 1]! - curva[h]!) * (m / 60 - h)
}

/** Inverso da curva: o primeiro minuto em que ela chega à fração. Atravessa horas sem venda, onde a curva é plana. */
export function minutoDaFracao(curva: Curva, fracao: number): number {
  if (fracao <= 0) return 0
  for (let h = 0; h < 24; h++) {
    const a = curva[h]!, b = curva[h + 1]!
    if (b >= fracao && b > a) return (h + Math.max(0, fracao - a) / (b - a)) * 60
  }
  return DIA_MIN
}

export type EstadoRitmo = 'sem-meta' | 'batida' | 'adiantado' | 'no-ritmo' | 'atrasado'
export interface Ritmo {
  estado: EstadoRitmo; esperado: number; diferenca: number
  /** Adiantamento em minutos de curva; negativo é atraso. */
  minutos: number
  projecao: number | null
}

/** Dentro de 1% da meta do dia é ruído, não atraso. Antes de 15% da curva não se projeta o fechamento. */
export function medirRitmo(real: number, meta: number, curva: Curva, minuto: number): Ritmo {
  if (meta <= 0) return { estado: 'sem-meta', esperado: 0, diferenca: 0, minutos: 0, projecao: null }
  const fracao = fracaoAte(curva, minuto)
  const esperado = Math.round(meta * fracao)
  const diferenca = real - esperado
  const minutos = Math.round(minutoDaFracao(curva, real / meta) - minuto)
  const estado = real >= meta ? 'batida' : Math.abs(diferenca) <= meta * 0.01 ? 'no-ritmo' : diferenca > 0 ? 'adiantado' : 'atrasado'
  return { estado, esperado, diferenca, minutos, projecao: fracao >= 0.15 ? Math.round(real / fracao) : null }
}
