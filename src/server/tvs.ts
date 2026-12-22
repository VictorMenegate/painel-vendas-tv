import type { CenaNaTv } from '../core/tv.ts'
import type { Db } from './db.ts'
import { ErroDeRegra } from './erros.ts'

export interface Tv { id: number; nome: string; token: string; cenas: CenaNaTv[]; volume: number; antimarca: boolean; repousoDe: number | null; repousoAte: number | null; vistaEm: number | null }
const COLUNAS = 'id, nome, token, cenas, volume, antimarca, repouso_de AS repousoDe, repouso_ate AS repousoAte, vista_em AS vistaEm'
type Linha = Omit<Tv, 'cenas' | 'antimarca'> & { cenas: string; antimarca: number }
const montar = (l: Linha): Tv => ({ ...l, cenas: JSON.parse(l.cenas) as CenaNaTv[], antimarca: l.antimarca === 1 })

export const listarTvs = (db: Db) => db.all<Linha>(`SELECT ${COLUNAS} FROM tv ORDER BY id`).map(montar)

/** Lê a TV do link e anota que ela está viva, no máximo uma escrita a cada 15 s. */
export function tvDoToken(db: Db, token: string, agora: number): Tv {
  const l = db.get<Linha>(`SELECT ${COLUNAS} FROM tv WHERE token = ?`, token)
  if (!l) throw new ErroDeRegra('Link inválido ou revogado', 404)
  if (l.vistaEm === null || agora - l.vistaEm >= 15_000) db.run('UPDATE tv SET vista_em = ? WHERE id = ?', agora, l.id)
  return montar(l)
}

/** 144 bits em base64url: o link é a única credencial da TV. */
export function novoToken() {
  const b = crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...b)).replaceAll('+', '-').replaceAll('/', '_')
}
