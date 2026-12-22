import { vendasEntre } from '../core/simulador.ts'
import { diasDoMes, instante, local, mesDe, somarMeses } from '../core/tempo.ts'
import type { Db } from './db.ts'
import { gravarPlano } from './planos.ts'
import { novoToken } from './tvs.ts'
import { inserirVendas, marcarConquistas } from './vendas.ts'

const CANAIS: [string, string, number, number][] = [
  ['Loja própria', '#2fbf9b', 210, 10], ['Mercadão', '#5a9cf0', 190, 10], ['Vitrine', '#e8739b', 120, 10], ['Praça Nova', '#a686ee', 80, 15],
]
const FERIADOS: Record<string, string> = {
  '01-01': 'Ano-Novo', '04-21': 'Tiradentes', '05-01': 'Dia do Trabalho', '09-07': 'Independência', '10-12': 'Feriado', '11-02': 'Finados',
  '11-15': 'República', '11-20': 'Consciência Negra', '12-25': 'Natal',
}

/** Loja fictícia: vendas desde o começo do mês passado até agora. Determinística, menos os tokens das TVs. Só entra com o banco vazio. */
export function semear(db: Db, agora = Date.now(), token: (n: number) => string = novoToken) {
  if (db.get('SELECT 1 FROM config')) return
  db.tx(() => {
    db.run('INSERT INTO config (id, loja, semente) VALUES (1, ?, ?)', 'Torra Clara', 2)
    const hoje = local(agora).dia
    const inicio = instante(`${somarMeses(mesDe(hoje), -1)}-01`)
    CANAIS.forEach(([nome, cor, vendasDia, limite], i) => {
      db.run('INSERT INTO canal (id, nome, cor, vendas_dia, limite_min, sincronizado_em) VALUES (?, ?, ?, ?, ?, ?)', i + 1, nome, cor, vendasDia, limite, agora)
    })
    // Em ordem de horário, os ids do histórico (e as canceladas abaixo) não mudam conforme a hora em que se semeia.
    inserirVendas(db, CANAIS.flatMap(([, , vendasDia], i) => vendasEntre(2, { id: i + 1, vendasDia }, inicio - 1, agora)).sort((a, b) => a.em - b.em))
    db.run('UPDATE venda SET cancelada_em = em + 1800000 WHERE id % 61 = 0 AND em < ?', agora - 1_800_000)
    ;[-1, 0, 1].forEach((n) => {
      const mes = somarMeses(mesDe(hoje), n)
      gravarPlano(db, mes, {
        faixas: [
          { nome: 'Base', valor: 100_000_000 + n * 2_000_000, principal: false },
          { nome: 'Meta', valor: 115_000_000 + n * 2_000_000, principal: true },
          { nome: 'Super', valor: 130_000_000 + n * 2_000_000, principal: false },
        ],
        pesos: [50, 100, 100, 100, 100, 100, 70],
        especiais: diasDoMes(mes).flatMap((dia) => { const motivo = FERIADOS[dia.slice(5)]; return motivo ? [{ dia, peso: 50, motivo }] : [] }),
      })
    })
    marcarConquistas(db, agora)
    const cenas = (dia: number, canais: number, mes: number) => JSON.stringify([{ id: 'dia', segundos: dia }, { id: 'canais', segundos: canais }, { id: 'mes', segundos: mes }])
    db.run('INSERT INTO tv (nome, token, cenas) VALUES (?, ?, ?)', 'Escritório', token(1), cenas(60, 20, 20))
    db.run('INSERT INTO tv (nome, token, cenas, volume, repouso_de, repouso_ate) VALUES (?, ?, ?, 0, 1320, 390)', 'Expedição', token(2), cenas(30, 30, 30))
    db.run("INSERT INTO evento (tipo, em) VALUES ('config', ?)", agora)
  })
}
