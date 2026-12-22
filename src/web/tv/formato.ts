import { numero } from '../kit/formato.ts'

/** Na TV, reais inteiros e sempre para baixo: 99,9% da meta não pode aparecer como 100%. */
export const reais = (centavos: number) => `R$ ${numero(Math.trunc(centavos / 100))}`
export const porcento = (parte: number, todo: number) => `${Math.floor((parte / todo) * 100)}%`
export const mil = (centavos: number) => (centavos >= 100_000_00 || centavos % 100_000_00 === 0 ? numero(Math.floor(centavos / 100_000)) : (Math.floor(centavos / 10_000) / 10).toLocaleString('pt-BR')) + ' mil'
export const variacao = (agora: number, antes: number) => {
  if (antes <= 0) return null
  const v = Math.round((agora / antes - 1) * 100)
  return v === 0 ? 'igual' : `${v > 0 ? '+' : '−'}${Math.abs(v)}%`
}
const extenso = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
export const diaExtenso = (dia: string) => extenso.format(new Date(`${dia}T00:00:00Z`))
const mesLongo = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' })
export const nomeDoMes = (mes: string) => mesLongo.format(new Date(`${mes}-01T00:00:00Z`))
