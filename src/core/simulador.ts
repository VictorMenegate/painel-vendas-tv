import { diaDaSemana, local, MINUTO } from './tempo.ts'

/** Gerador de vendas fictícias. O sorteio depende só de (semente, canal, minuto): o resultado é o mesmo em um passo longo ou em cem curtos. */
export interface CanalSimulado { id: number; /** Vendas em um dia de peso 100. */ vendasDia: number }
export interface VendaGerada { canalId: number; produto: string; cidade: string; valor: number; em: number; dia: string; minuto: number }

const PRODUTOS: [nome: string, preco: number, peso: number, maximo: number][] = [
  ['Café Serra Alta 250 g', 3490, 22, 3], ['Café Ribeirão 500 g', 5890, 16, 2], ['Cápsulas Noite, 30 un.', 6490, 14, 3],
  ['Filtro de papel, 100 un.', 1890, 12, 2], ['Coador de pano', 2490, 8, 1], ['Xícara esmaltada', 3990, 9, 4],
  ['Assinatura mensal', 8990, 7, 1], ['Prensa francesa 600 ml', 12990, 5, 1], ['Balança de café', 15990, 3, 1],
  ['Moedor manual', 18990, 3, 1], ['Chaleira bico fino', 24990, 1, 1],
]
const CIDADES = ['São Paulo', 'Curitiba', 'Belo Horizonte', 'Recife', 'Porto Alegre', 'Salvador', 'Campinas', 'Goiânia', 'Florianópolis', 'Fortaleza', 'Vitória', 'Belém', 'Londrina', 'Santos']
const HORAS_UTIL = [6, 3, 2, 1, 1, 3, 10, 24, 42, 56, 64, 66, 62, 56, 54, 52, 50, 48, 50, 60, 70, 66, 44, 20]
const HORAS_FOLGA = [10, 6, 3, 2, 1, 2, 5, 12, 26, 44, 60, 68, 62, 52, 50, 52, 56, 58, 62, 70, 76, 68, 44, 22]
const SEMANA = [0.5, 1.02, 1, 1.04, 1, 0.94, 0.7]
const somaDe = (l: number[]) => l.reduce((a, b) => a + b, 0)
const SOMA = { util: somaDe(HORAS_UTIL), folga: somaDe(HORAS_FOLGA) }

export function sorteador(...chave: number[]) {
  let h = 2166136261
  for (const k of chave) { h = Math.imul(h ^ (k | 0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507) }
  return () => {
    h = (h + 0x6d2b79f5) | 0
    let t = Math.imul(h ^ (h >>> 15), 1 | h)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function poisson(media: number, r: () => number) {
  const alvo = Math.exp(-media)
  let n = 0
  for (let p = r(); p > alvo; p *= r()) n++
  return n
}
function escolher<T>(itens: T[], peso: (t: T) => number, r: () => number): T {
  let x = r() * itens.reduce((a, i) => a + peso(i), 0)
  for (const i of itens) { x -= peso(i); if (x < 0) return i }
  return itens[itens.length - 1]!
}

/** Vendas de um canal no intervalo (de, ate]. */
export function vendasEntre(semente: number, canal: CanalSimulado, de: number, ate: number, velocidade = 1): VendaGerada[] {
  const saida: VendaGerada[] = []
  let horaAtual = -1, base = { dia: '', minuto: 0 }, media = 0
  for (let m = Math.floor(de / MINUTO); m <= Math.floor(ate / MINUTO); m++) {
    const h = Math.floor(m / 60)
    if (h !== horaAtual) {
      horaAtual = h
      base = local(h * 60 * MINUTO)
      const semana = diaDaSemana(base.dia)
      const folga = semana === 0 || semana === 6
      const humor = 0.88 + 0.24 * sorteador(semente, 7, Number(base.dia.replaceAll('-', '')))()
      const horas = folga ? HORAS_FOLGA : HORAS_UTIL
      media = (canal.vendasDia * SEMANA[semana]! * humor * velocidade * horas[Math.floor(base.minuto / 60)]!) / (folga ? SOMA.folga : SOMA.util) / 60
    }
    const r = sorteador(semente, canal.id, m)
    for (let n = poisson(media, r); n > 0; n--) {
      const em = m * MINUTO + Math.floor(r() * MINUTO)
      const [produto, preco, , maximo] = escolher(PRODUTOS, (p) => p[2], r)
      const quantidade = 1 + Math.floor(r() ** 2 * maximo)
      const cidade = CIDADES[Math.floor(r() * CIDADES.length)]!
      if (em > de && em <= ate) {
        saida.push({ canalId: canal.id, produto: quantidade > 1 ? `${quantidade}× ${produto}` : produto, cidade, valor: preco * quantidade, em, dia: base.dia, minuto: base.minuto + (m % 60) })
      }
    }
  }
  return saida.sort((a, b) => a.em - b.em)
}
