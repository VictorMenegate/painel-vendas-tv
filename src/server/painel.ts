import { distribuir, pesosDosDias, situacaoDoMes, type DiaDoMes, type Faixa, type SituacaoMes } from '../core/metas.ts'
import { aprenderCurva, medirRitmo, type Curva, type Ritmo } from '../core/ritmo.ts'
import { diaDaSemana, diasDoMes, instante, local, mesDe, MINUTO, somarDias } from '../core/tempo.ts'
import { podeRetomar, type Evento, type Lote, type VendaViva } from '../core/vivo.ts'
import type { Db } from './db.ts'
import { faixasDoDia, lerPlano } from './planos.ts'
import type { Tv } from './tvs.ts'
import { lerConfig, totalDoDia } from './vendas.ts'

export type PontoSerie = [minuto: number, total: number]
export interface CanalNoPainel {
  id: number; nome: string; cor: string; total: number; vendas: number; passada: number; ultimaEm: number | null
  posicaoPassada: number; sincronizadoEm: number | null; limiteMin: number
}
export interface Painel {
  loja: string; agora: number; cursor: number
  tv: Pick<Tv, 'nome' | 'cenas' | 'volume' | 'antimarca' | 'repousoDe' | 'repousoAte'>
  dia: {
    dia: string; minuto: number; total: number; vendas: number; meta: number; faixas: Faixa[]; curva: Curva; diasNaCurva: number
    ritmo: Ritmo; serie: PontoSerie[]; seriePassada: PontoSerie[]; ontem: number; passada: number; batidaEm: number | null
  }
  canais: CanalNoPainel[]
  mes: { mes: string; meta: number; faixas: Faixa[]; dias: DiaDoMes[]; situacao: SituacaoMes }
  ultimas: VendaViva[]
}

const VENDA_VIVA = `v.id, c.nome AS canal, c.cor, v.produto, v.cidade, v.valor, v.em, v.cancelada_em IS NOT NULL AS cancelada`
type LinhaViva = Omit<VendaViva, 'cancelada'> & { cancelada: number }
const viva = (l: LinhaViva): VendaViva => ({ ...l, cancelada: l.cancelada === 1 })
export const ultimasVendas = (db: Db, n: number) =>
  db.all<LinhaViva>(`SELECT ${VENDA_VIVA} FROM venda v JOIN canal c ON c.id = v.canal_id ORDER BY v.em DESC, v.id DESC LIMIT ?`, n).map(viva)

const cursorAtual = (db: Db) => db.get<{ a: number | null; b: number | null }>('SELECT MIN(id) AS a, MAX(id) AS b FROM evento')!

export function novidades(db: Db, cursor: number, agora: number): Lote {
  const { a, b } = cursorAtual(db)
  const ultimo = b ?? 0
  if (!podeRetomar(cursor, a ?? 1, ultimo)) return { cursor: ultimo, agora, reiniciar: true, eventos: [] }
  if (cursor === ultimo) return { cursor, agora, reiniciar: false, eventos: [] }
  const linhas = db.all<{ eid: number; tipo: Evento['tipo']; dados: string | null; eem: number } & LinhaViva>(
    `SELECT e.id AS eid, e.tipo, e.dados, e.em AS eem, ${VENDA_VIVA} FROM evento e LEFT JOIN venda v ON v.id = e.venda_id LEFT JOIN canal c ON c.id = v.canal_id WHERE e.id > ? AND e.id <= ? ORDER BY e.id`, cursor, ultimo)
  const eventos = linhas.map(({ eid, tipo, dados, eem, ...v }) =>
    ({ id: eid, tipo, em: eem, ...(dados ? JSON.parse(dados) as object : {}), ...(tipo === 'venda' || tipo === 'cancelamento' ? { venda: viva(v) } : {}) }) as Evento)
  return { cursor: ultimo, agora, reiniciar: false, eventos }
}

/** Curva dos últimos 28 dias do mesmo tipo (útil ou fim de semana); faltando dias, de todos. */
export function curvaDoDia(db: Db, dia: string) {
  const linhas = db.all<{ dia: string; h: number; t: number }>(
    'SELECT dia, minuto / 60 AS h, SUM(valor) AS t FROM venda WHERE cancelada_em IS NULL AND dia >= ? AND dia < ? GROUP BY dia, h', somarDias(dia, -28), dia)
  const dias = new Map<string, number[]>()
  for (const l of linhas) { const d = dias.get(l.dia) ?? Array<number>(24).fill(0); d[l.h] = l.t; dias.set(l.dia, d) }
  const folga = (d: string) => diaDaSemana(d) % 6 === 0
  const iguais = aprenderCurva([...dias].filter(([d]) => folga(d) === folga(dia)).map(([, v]) => v))
  return iguais.dias ? iguais : aprenderCurva([...dias.values()])
}

export function lerMes(db: Db, mes: string) {
  const plano = lerPlano(db, mes)
  const datas = diasDoMes(mes)
  const pesos = plano ? pesosDosDias(datas, plano) : datas.map(() => 0)
  const principal = plano?.faixas.find((f) => f.principal)?.valor ?? 0
  const metas = distribuir(principal, pesos)
  const reais = new Map(db.all<{ dia: string; t: number }>('SELECT dia, SUM(valor) AS t FROM venda WHERE cancelada_em IS NULL AND dia BETWEEN ? AND ? GROUP BY dia', datas[0]!, datas[datas.length - 1]!).map((l) => [l.dia, l.t]))
  return { plano, principal, dias: datas.map((dia, i): DiaDoMes => ({ dia, peso: pesos[i]!, meta: metas[i]!, real: reais.get(dia) ?? 0 })) }
}

const PASSO = 10
function serieDoDia(db: Db, dia: string): PontoSerie[] {
  const linhas = db.all<{ p: number; t: number }>(`SELECT minuto / ${PASSO} AS p, SUM(valor) AS t FROM venda WHERE cancelada_em IS NULL AND dia = ? GROUP BY p ORDER BY p`, dia)
  let soma = 0
  return linhas.map((l) => { soma += l.t; return [(l.p + 1) * PASSO, soma] })
}
/** Total do dia até o mesmo instante do relógio de agora, com os segundos. */
const ate = (db: Db, dia: string, minuto: number, agora: number) =>
  db.get<{ t: number }>('SELECT COALESCE(SUM(valor), 0) AS t FROM venda WHERE cancelada_em IS NULL AND dia = ? AND em <= ?', dia, instante(dia, minuto) + (agora % MINUTO))!.t

export function montarPainel(db: Db, tv: Tv, agora: number): Painel {
  const { dia, minuto } = local(agora)
  const passada = somarDias(dia, -7)
  const minutoExato = minuto + (agora % MINUTO) / MINUTO
  const mes = lerMes(db, mesDe(dia))
  const faixas = faixasDoDia(mes.plano, dia)
  const meta = faixas.find((f) => f.principal)?.valor ?? 0
  const { curva, dias: diasNaCurva } = curvaDoDia(db, dia)
  const total = totalDoDia(db, dia)
  const ritmo = medirRitmo(total, meta, curva, minutoExato)
  const corte = instante(passada, minuto) + (agora % MINUTO)
  const canais = db.all<Omit<CanalNoPainel, 'posicaoPassada'>>(
    `SELECT c.id, c.nome, c.cor, c.limite_min AS limiteMin, c.sincronizado_em AS sincronizadoEm,
      COALESCE(SUM(CASE WHEN v.dia = ?1 THEN v.valor END), 0) AS total, COUNT(CASE WHEN v.dia = ?1 THEN 1 END) AS vendas,
      COALESCE(SUM(CASE WHEN v.dia = ?2 AND v.em <= ?3 THEN v.valor END), 0) AS passada, MAX(CASE WHEN v.dia = ?1 THEN v.em END) AS ultimaEm
     FROM canal c LEFT JOIN venda v ON v.canal_id = c.id AND v.cancelada_em IS NULL AND v.dia IN (?1, ?2)
     GROUP BY c.id ORDER BY total DESC, c.id`, dia, passada, corte)
  const ordemPassada = [...canais].sort((a, b) => b.passada - a.passada || a.id - b.id).map((c) => c.id)
  return {
    loja: lerConfig(db).loja, agora, cursor: cursorAtual(db).b ?? 0,
    tv: { nome: tv.nome, cenas: tv.cenas, volume: tv.volume, antimarca: tv.antimarca, repousoDe: tv.repousoDe, repousoAte: tv.repousoAte },
    dia: {
      dia, minuto, total, vendas: canais.reduce((a, c) => a + c.vendas, 0), meta, faixas, curva, diasNaCurva, ritmo,
      serie: serieDoDia(db, dia), seriePassada: serieDoDia(db, passada), ontem: ate(db, somarDias(dia, -1), minuto, agora), passada: canais.reduce((a, c) => a + c.passada, 0),
      batidaEm: ritmo.estado === 'batida' ? db.get<{ em: number }>("SELECT em FROM conquista WHERE escopo = 'dia' AND periodo = ? AND valor = ?", dia, meta)?.em ?? null : null,
    },
    canais: canais.map((c) => ({ ...c, posicaoPassada: ordemPassada.indexOf(c.id) + 1 })),
    mes: { mes: mesDe(dia), meta: mes.principal, faixas: mes.plano?.faixas ?? [], dias: mes.dias, situacao: situacaoDoMes(mes.dias, dia, ritmo.esperado) },
    ultimas: ultimasVendas(db, 8),
  }
}
