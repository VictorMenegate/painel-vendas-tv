import { MINUTO } from './tempo.ts'

export interface VendaViva { id: number; canal: string; cor: string; produto: string; cidade: string; valor: number; em: number; cancelada: boolean }
export type Evento =
  | { id: number; tipo: 'venda' | 'cancelamento'; em: number; venda: VendaViva }
  | { id: number; tipo: 'meta'; em: number; escopo: 'dia' | 'mes'; nome: string; valor: number }
  | { id: number; tipo: 'lote'; em: number; quantidade: number }
  | { id: number; tipo: 'config'; em: number }
/** O mesmo pacote sai pelo SSE e pela consulta periódica. */
export interface Lote { cursor: number; agora: number; reiniciar: boolean; eventos: Evento[] }

export const LIMITE_RETOMADA = 200

/** Dá para continuar do cursor, ou a TV tem que buscar o retrato inteiro? Cursor à frente do banco indica banco recriado. */
export function podeRetomar(cursor: number, primeiro: number, ultimo: number, limite = LIMITE_RETOMADA): boolean {
  return cursor >= primeiro - 1 && cursor <= ultimo && ultimo - cursor <= limite
}

export interface Reacao { som: 'venda' | 'meta' | null; vendas: VendaViva[]; outras: number; festa: Extract<Evento, { tipo: 'meta' }> | null }
export const VENDA_RECENTE = 2 * MINUTO
export const FESTA_RECENTE = 10 * MINUTO

/** O que a TV faz com um lote. Venda antiga que chegou atrasada entra na conta em silêncio. */
export function reagir(lote: Lote, cursorVisto: number): Reacao {
  const nada: Reacao = { som: null, vendas: [], outras: 0, festa: null }
  if (lote.reiniciar) return nada
  const novos = lote.eventos.filter((e) => e.id > cursorVisto)
  const canceladas = new Set(novos.flatMap((e) => (e.tipo === 'cancelamento' ? [e.venda.id] : [])))
  const vendas = novos.flatMap((e) => (e.tipo === 'venda' && !e.venda.cancelada && !canceladas.has(e.venda.id) && lote.agora - e.venda.em <= VENDA_RECENTE ? [e.venda] : []))
  const festa = novos
    .flatMap((e) => (e.tipo === 'meta' && lote.agora - e.em <= FESTA_RECENTE ? [e] : []))
    .sort((a, b) => Number(b.escopo === 'mes') - Number(a.escopo === 'mes') || b.valor - a.valor)[0] ?? null
  return { som: festa ? 'meta' : vendas.length ? 'venda' : null, vendas: vendas.slice(-3), outras: Math.max(0, vendas.length - 3), festa }
}

export interface Sincronia { nome: string; sincronizadoEm: number | null; limiteMin: number }
export interface Saude { conexao: 'ok' | 'caida'; semSinalMin: number; parados: { nome: string; minutos: number | null }[] }
/** O servidor dá sinal a cada 15 s; três perdidos contam como queda. */
export const SEM_SINAL = 45_000

/** O atraso do canal é medido no instante do retrato (`medidoEm`), não no relógio da TV. Sem conexão não se acusa canal: o que se sabe deles também envelheceu. */
export function medirSaude(agora: number, ultimoSinal: number, canais: Sincronia[], medidoEm = agora): Saude {
  const mudo = Math.max(0, agora - ultimoSinal)
  if (mudo > SEM_SINAL) return { conexao: 'caida', semSinalMin: Math.floor(mudo / MINUTO), parados: [] }
  const parados = canais.flatMap((c): Saude['parados'] => {
    if (c.sincronizadoEm === null) return [{ nome: c.nome, minutos: null }]
    const idade = medidoEm - c.sincronizadoEm
    return idade > c.limiteMin * MINUTO ? [{ nome: c.nome, minutos: Math.floor(idade / MINUTO) }] : []
  })
  return { conexao: 'ok', semSinalMin: 0, parados }
}

/** Espera antes de reconectar: dobra até 30 s, com sorteio para as TVs não voltarem todas juntas. */
export const esperaReconexao = (tentativa: number, sorteio: number) =>
  Math.round(Math.min(30_000, 1000 * 2 ** Math.min(tentativa, 10)) * (0.5 + sorteio / 2))
