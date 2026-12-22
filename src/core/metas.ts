import { diaDaSemana } from './tempo.ts'

export interface Faixa { nome: string; valor: number; principal: boolean }
export interface PlanoMes { faixas: Faixa[]; /** Peso em % por dia da semana, domingo primeiro. */ pesos: number[]; especiais: { dia: string; peso: number; motivo: string }[] }

/** Reparte centavos inteiros pelos pesos. A soma das partes é sempre o total (maior resto; empate fica com o primeiro). */
export function distribuir(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((a, b) => a + b, 0)
  if (soma <= 0) return pesos.map(() => 0)
  const partes = pesos.map((p) => Math.floor((total * p) / soma))
  let falta = total - partes.reduce((a, b) => a + b, 0)
  const ordem = pesos.map((p, i) => ({ i, resto: (total * p) % soma })).filter((x) => x.resto > 0).sort((a, b) => b.resto - a.resto || a.i - b.i)
  for (const { i } of ordem) { if (falta <= 0) break; partes[i]!++; falta-- }
  return partes
}

/** O dia especial vence o dia da semana. */
export function pesosDosDias(dias: string[], plano: Pick<PlanoMes, 'pesos' | 'especiais'>): number[] {
  const especial = new Map(plano.especiais.map((e) => [e.dia, e.peso]))
  return dias.map((d) => especial.get(d) ?? plano.pesos[diaDaSemana(d)] ?? 0)
}

/** Mensagem do primeiro problema, ou null. */
export function problemaNasFaixas(faixas: Faixa[]): string | null {
  if (!faixas.length) return 'Informe ao menos uma faixa'
  if (faixas.filter((f) => f.principal).length !== 1) return 'Escolha uma única faixa como meta'
  const nomes = new Set(faixas.map((f) => f.nome.trim().toLocaleLowerCase('pt-BR')))
  if (nomes.size !== faixas.length) return 'Há faixas com o mesmo nome'
  for (let i = 0; i < faixas.length; i++) {
    if (faixas[i]!.valor <= 0) return 'O valor da faixa precisa ser maior que zero'
    if (i && faixas[i]!.valor <= faixas[i - 1]!.valor) return `“${faixas[i]!.nome}” precisa ser maior que “${faixas[i - 1]!.nome}”`
  }
  return null
}

/** Faixas que o total passou a alcançar. Cair e voltar é assunto de quem guarda as conquistas. */
export const faixasCruzadas = <T extends { valor: number }>(antes: number, depois: number, faixas: T[]): T[] =>
  faixas.filter((f) => f.valor > 0 && antes < f.valor && depois >= f.valor)

export interface DiaDoMes { dia: string; peso: number; meta: number; real: number }
export interface SituacaoMes {
  real: number; esperado: number; diferenca: number; projecao: number | null
  /** Quanto falta, por dia de peso 100, contando hoje inteiro. Null quando não resta dia com meta. */
  porDiaUtil: number | null; diasUteis: number; diasUteisRestantes: number
}
export function situacaoDoMes(dias: DiaDoMes[], hoje: string, esperadoHoje: number): SituacaoMes {
  const meta = dias.reduce((a, d) => a + d.meta, 0)
  const real = dias.reduce((a, d) => a + d.real, 0)
  const antes = dias.filter((d) => d.dia < hoje)
  const realAntes = antes.reduce((a, d) => a + d.real, 0)
  const esperado = antes.reduce((a, d) => a + d.meta, 0) + (dias.some((d) => d.dia === hoje) ? esperadoHoje : 0)
  const restante = dias.filter((d) => d.dia >= hoje).reduce((a, d) => a + d.peso, 0) / 100
  return {
    real, esperado, diferenca: real - esperado,
    projecao: meta > 0 && esperado / meta >= 0.05 ? Math.round((real / esperado) * meta) : null,
    porDiaUtil: restante > 0 ? Math.max(0, Math.ceil((meta - realAntes) / restante)) : null,
    diasUteis: dias.reduce((a, d) => a + d.peso, 0) / 100,
    diasUteisRestantes: restante,
  }
}
