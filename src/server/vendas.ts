import { faixasCruzadas } from '../core/metas.ts'
import { vendasEntre, type VendaGerada } from '../core/simulador.ts'
import { local, mesDe, MINUTO } from '../core/tempo.ts'
import { FESTA_RECENTE } from '../core/vivo.ts'
import type { Db, Valor } from './db.ts'
import { ErroDeRegra } from './erros.ts'
import { faixasDoDia, lerPlano } from './planos.ts'

const DIA_MS = 86_400_000
/** Depois de uma parada longa, o simulador preenche no máximo este tanto. */
const MAXIMO_ATRASO = 35 * DIA_MS

export interface Config { loja: string; semente: number; simulador: number; velocidade: number }
export const lerConfig = (db: Db) => db.get<Config>('SELECT loja, semente, simulador, velocidade FROM config WHERE id = 1')!

/** Insere em blocos (a semente tem dezenas de milhares) e devolve o primeiro id; os demais são seguidos. */
export function inserirVendas(db: Db, vendas: VendaGerada[]): number {
  const primeiro = (db.get<{ id: number | null }>('SELECT MAX(id) AS id FROM venda')!.id ?? 0) + 1
  for (let i = 0; i < vendas.length; i += 100) {
    const bloco = vendas.slice(i, i + 100)
    const p: Valor[] = []
    bloco.forEach((v, j) => p.push(primeiro + i + j, v.canalId, v.produto, v.cidade, v.valor, v.em, v.dia, v.minuto))
    db.run(`INSERT INTO venda (id, canal_id, produto, cidade, valor, em, dia, minuto) VALUES ${bloco.map(() => '(?,?,?,?,?,?,?,?)').join(',')}`, ...p)
  }
  return primeiro
}

export const totalDoDia = (db: Db, dia: string) =>
  db.get<{ t: number }>('SELECT COALESCE(SUM(valor), 0) AS t FROM venda WHERE cancelada_em IS NULL AND dia = ?', dia)!.t
const totalDoMes = (db: Db, mes: string) =>
  db.get<{ t: number }>('SELECT COALESCE(SUM(valor), 0) AS t FROM venda WHERE cancelada_em IS NULL AND dia BETWEEN ? AND ?', `${mes}-01`, `${mes}-31`)!.t

function periodos(db: Db, agora: number) {
  const { dia } = local(agora)
  const plano = lerPlano(db, mesDe(dia))
  return [
    { escopo: 'dia', periodo: dia, faixas: faixasDoDia(plano, dia), total: totalDoDia(db, dia) },
    { escopo: 'mes', periodo: mesDe(dia), faixas: plano?.faixas ?? [], total: totalDoMes(db, mesDe(dia)) },
  ]
}
const conquistar = (db: Db, escopo: string, periodo: string, valor: number, em: number) =>
  db.run('INSERT OR IGNORE INTO conquista (escopo, periodo, valor, em) VALUES (?, ?, ?, ?)', escopo, periodo, valor, em).mudou > 0

/** Registra sem festa as faixas já alcançadas: baixar a meta não é batê-la. */
export function marcarConquistas(db: Db, agora: number) {
  for (const p of periodos(db, agora)) for (const f of faixasCruzadas(0, p.total, p.faixas)) conquistar(db, p.escopo, p.periodo, f.valor, agora)
}

export function registrarVendas(db: Db, vendas: VendaGerada[], agora: number): number {
  if (!vendas.length) return 0
  return db.tx(() => {
    const antes = periodos(db, agora)
    const primeiro = inserirVendas(db, vendas)
    let antigas = 0
    vendas.forEach((v, i) => {
      if (agora - v.em <= FESTA_RECENTE) db.run("INSERT INTO evento (tipo, venda_id, em) VALUES ('venda', ?, ?)", primeiro + i, v.em)
      else antigas++
    })
    if (antigas) db.run("INSERT INTO evento (tipo, dados, em) VALUES ('lote', ?, ?)", JSON.stringify({ quantidade: antigas }), agora)
    periodos(db, agora).forEach((p, i) => {
      for (const f of faixasCruzadas(antes[i]!.total, p.total, p.faixas)) {
        const em = vendas[vendas.length - 1]!.em
        if (conquistar(db, p.escopo, p.periodo, f.valor, em)) {
          db.run("INSERT INTO evento (tipo, dados, em) VALUES ('meta', ?, ?)", JSON.stringify({ escopo: p.escopo, nome: f.nome, valor: f.valor }), em)
        }
      }
    })
    return primeiro
  })
}

export function cancelarVenda(db: Db, id: number, agora: number) {
  db.tx(() => {
    const v = db.get<{ cancelada_em: number | null }>('SELECT cancelada_em FROM venda WHERE id = ?', id)
    if (!v) throw new ErroDeRegra('Venda não encontrada', 404)
    if (v.cancelada_em !== null) throw new ErroDeRegra('Venda já cancelada', 409)
    db.run('UPDATE venda SET cancelada_em = ? WHERE id = ?', agora, id)
    db.run("INSERT INTO evento (tipo, venda_id, em) VALUES ('cancelamento', ?, ?)", id, agora)
  })
}

export const avisarConfig = (db: Db, agora: number) => db.run("INSERT INTO evento (tipo, em) VALUES ('config', ?)", agora)

/** Um passo do simulador: cada canal ligado busca as próprias vendas desde a última sincronia, como faria um conector. */
export function passo(db: Db, agora: number) {
  const c = lerConfig(db)
  if (!c.simulador) return
  db.tx(() => {
    const canais = db.all<{ id: number; vendasDia: number; em: number | null }>('SELECT id, vendas_dia AS vendasDia, sincronizado_em AS em FROM canal WHERE pausado = 0')
    const novas: VendaGerada[] = []
    for (const canal of canais) {
      const de = Math.max(canal.em ?? agora - MINUTO, agora - MAXIMO_ATRASO)
      if (agora <= de) continue
      novas.push(...vendasEntre(c.semente, canal, de, agora, c.velocidade))
      db.run('UPDATE canal SET sincronizado_em = ? WHERE id = ?', agora, canal.id)
    }
    registrarVendas(db, novas.sort((a, b) => a.em - b.em), agora)
    db.run('DELETE FROM evento WHERE em < ? AND id < (SELECT MAX(id) FROM evento)', agora - 2 * DIA_MS)
  })
}
