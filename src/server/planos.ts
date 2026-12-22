import { distribuir, pesosDosDias, type Faixa, type PlanoMes } from '../core/metas.ts'
import { diasDoMes, mesDe } from '../core/tempo.ts'
import type { Db } from './db.ts'

export function lerPlano(db: Db, mes: string): PlanoMes | null {
  const m = db.get<{ pesos: string }>('SELECT pesos FROM mes WHERE mes = ?', mes)
  if (!m) return null
  return {
    pesos: JSON.parse(m.pesos) as number[],
    faixas: db.all<{ nome: string; valor: number; principal: number }>('SELECT nome, valor, principal FROM faixa WHERE mes = ? ORDER BY ordem', mes).map((f) => ({ ...f, principal: f.principal === 1 })),
    especiais: db.all('SELECT dia, peso, motivo FROM dia_especial WHERE mes = ? ORDER BY dia', mes),
  }
}

export function gravarPlano(db: Db, mes: string, plano: PlanoMes) {
  db.tx(() => {
    db.run('DELETE FROM mes WHERE mes = ?', mes)
    db.run('INSERT INTO mes (mes, pesos) VALUES (?, ?)', mes, JSON.stringify(plano.pesos))
    plano.faixas.forEach((f, i) => db.run('INSERT INTO faixa (mes, ordem, nome, valor, principal) VALUES (?, ?, ?, ?, ?)', mes, i, f.nome, f.valor, f.principal ? 1 : 0))
    for (const e of plano.especiais) db.run('INSERT INTO dia_especial (dia, mes, peso, motivo) VALUES (?, ?, ?, ?)', e.dia, mes, e.peso, e.motivo)
  })
}

/** Cada faixa do mês repartida até o dia pedido. */
export function faixasDoDia(plano: PlanoMes | null, dia: string): Faixa[] {
  if (!plano) return []
  const dias = diasDoMes(mesDe(dia))
  const pesos = pesosDosDias(dias, plano)
  const i = dias.indexOf(dia)
  return plano.faixas.map((f) => ({ ...f, valor: distribuir(f.valor, pesos)[i]! }))
}
