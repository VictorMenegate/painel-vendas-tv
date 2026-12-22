import { MINUTO } from './tempo.ts'

export type Cena = 'dia' | 'canais' | 'mes'
export interface CenaNaTv { id: Cena; segundos: number }
export const NOMES_CENA: Record<Cena, string> = { dia: 'Hoje', canais: 'Canais', mes: 'Mês' }

/** Cena pelo relógio, não por contador: duas TVs com a mesma lista trocam juntas, e recarregar não recomeça a volta. */
export function cenaEm(agora: number, cenas: CenaNaTv[]): Cena {
  const volta = cenas.reduce((a, c) => a + c.segundos * 1000, 0)
  let resto = volta > 0 ? agora % volta : 0
  for (const c of cenas) {
    if (resto < c.segundos * 1000) return c.id
    resto -= c.segundos * 1000
  }
  return cenas[0]?.id ?? 'dia'
}

const vaivem = (n: number, max: number) => { const r = n % (2 * max); return r <= max ? r : 2 * max - r }
/** Passeio de no máximo 1 px por minuto em cada eixo. Amplitudes sem divisor comum fazem o caminho demorar a se repetir. */
export function deslocar(agora: number, x = 13, y = 8) {
  const n = Math.floor(agora / MINUTO)
  return { x: vaivem(n, x), y: vaivem(n, y) }
}

/** Faixa de repouso em minutos do dia; pode atravessar a meia-noite. */
export function emRepouso(minuto: number, de: number | null, ate: number | null): boolean {
  if (de === null || ate === null || de === ate) return false
  return de < ate ? minuto >= de && minuto < ate : minuto >= de || minuto < ate
}

/** No repouso, o relógio muda de lugar a cada 30 s (em % da área livre). */
export function lugarNoRepouso(agora: number) {
  const n = Math.floor(agora / 30_000)
  return { x: (n * 37) % 101, y: (n * 61) % 101 }
}

export interface Nota { freq: number; inicio: number; duracao: number }
const ESCALA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5]
/** Venda maior que o ticket médio ganha mais notas: dá para ouvir o tamanho sem olhar. */
export function notasDaVenda(valor: number, ticketMedio: number): Nota[] {
  const razao = ticketMedio > 0 ? valor / ticketMedio : 1
  const n = razao < 0.75 ? 1 : razao < 1.5 ? 2 : razao < 3 ? 3 : 4
  return Array.from({ length: n }, (_, i) => ({ freq: ESCALA[i === 0 ? 0 : i + 1]!, inicio: i * 0.09, duracao: 0.5 }))
}
export const notasDaMeta = (): Nota[] => [0, 2, 3, 5, 3, 5].map((g, i) => ({ freq: ESCALA[g]!, inicio: i * 0.15, duracao: i === 5 ? 1.4 : 0.35 }))
