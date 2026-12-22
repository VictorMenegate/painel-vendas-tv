import { useEffect, useRef, useState } from 'react'
import { duracao, hora, MINUTO } from '../../core/tempo.ts'
import { NOMES_CENA, type Cena, type CenaNaTv } from '../../core/tv.ts'
import type { Tv } from '../../server/tvs.ts'
import { api, useDados } from '../kit/api.ts'
import { avisar, Botao, Campo, Cartao, Dialogo, Estado, Selo, tentar, Topo } from '../kit/ui.tsx'

const linkDe = (t: Tv) => `${location.href.split('#')[0]}#/tv/${t.token}`
/** Uma TV criada na demo só existe no banco desta aba. */
const abrir = (url: string) => { if (import.meta.env.MODE === 'demo') location.href = url; else window.open(url, '_blank', 'noopener') }
const NOVA = { nome: '', cenas: [{ id: 'dia', segundos: 60 }, { id: 'canais', segundos: 20 }, { id: 'mes', segundos: 20 }] as CenaNaTv[], volume: 60, antimarca: true, repousoDe: null as number | null, repousoAte: null as number | null }

export function Tvs() {
  const tvs = useDados<{ agora: number; tvs: Tv[] }>('/api/gestao/tvs')
  const [editando, setEditando] = useState<Tv | 'nova' | null>(null)
  const [confirma, setConfirma] = useState<{ tv: Tv; acao: 'link' | 'excluir' } | null>(null)
  const { recarregar } = tvs
  useEffect(() => { const t = setInterval(recarregar, 10_000); return () => clearInterval(t) }, [recarregar])
  const confirmar = async () => {
    const { tv, acao } = confirma!
    if (await tentar(() => (acao === 'link' ? api(`/api/gestao/tvs/${tv.id}/token`, 'POST') : api(`/api/gestao/tvs/${tv.id}`, 'DELETE')), acao === 'link' ? 'Link trocado' : 'TV excluída')) void recarregar()
    setConfirma(null)
  }
  return (
    <>
      <Topo titulo="TVs"><Botao tipo="primario" onClick={() => setEditando('nova')}>Nova TV</Botao></Topo>
      <Estado {...tvs}>
        <div className="grade g2">{tvs.dados?.tvs.map((t) => (
          <Cartao key={t.id} titulo={t.nome} acao={<Vista em={t.vistaEm} agora={tvs.dados!.agora} />}>
            <div className="grade">
              <p>{t.cenas.map((c) => `${NOMES_CENA[c.id]} ${c.segundos} s`).join(', ')}
                <br /><span className="mudo">{t.volume ? `Som em ${t.volume}%` : 'Sem som'}{t.repousoDe !== null && `, repouso das ${hora(t.repousoDe)} às ${hora(t.repousoAte!)}`}</span></p>
              <Link url={linkDe(t)} nome={t.nome} />
              <div className="linha-flex">
                <Botao pequeno onClick={() => abrir(linkDe(t))}>Abrir</Botao>
                <Botao pequeno onClick={() => setEditando(t)}>Configurar</Botao>
                <span className="cresce" />
                <Botao pequeno tipo="fantasma" onClick={() => setConfirma({ tv: t, acao: 'link' })}>Trocar link</Botao>
                <Botao pequeno tipo="perigo" disabled={tvs.dados!.tvs.length === 1} onClick={() => setConfirma({ tv: t, acao: 'excluir' })}>Excluir</Botao>
              </div>
            </div>
          </Cartao>
        ))}</div>
      </Estado>
      {editando && <Configurar tv={editando === 'nova' ? null : editando} aoFechar={() => setEditando(null)} aoGravar={() => { setEditando(null); void recarregar() }} />}
      {confirma && <Dialogo titulo={confirma.acao === 'link' ? 'Trocar link' : 'Excluir TV'} aoFechar={() => setConfirma(null)} pe={<><Botao onClick={() => setConfirma(null)}>Cancelar</Botao><Botao tipo="perigo" onClick={confirmar}>{confirma.acao === 'link' ? 'Trocar' : 'Excluir'}</Botao></>}>
        <p>O link atual de “{confirma.tv.nome}” para de funcionar.</p>
      </Dialogo>}
    </>
  )
}

function Vista({ em, agora }: { em: number | null; agora: number }) {
  if (em === null) return <Selo>Nunca aberta</Selo>
  return agora - em < 45_000 ? <Selo tom="bom">No ar</Selo> : <Selo tom="aviso">Vista há {duracao((agora - em) / MINUTO)}</Selo>
}

function Link({ url, nome }: { url: string; nome: string }) {
  const campo = useRef<HTMLInputElement>(null)
  const copiar = async () => {
    try { await navigator.clipboard.writeText(url); avisar('Link copiado') } catch { campo.current!.select(); avisar('Link selecionado: copie pelo teclado', 'aviso') }
  }
  return <div className="link-tv"><input ref={campo} readOnly aria-label={`Link de ${nome}`} value={url} onFocus={(e) => e.target.select()} /><Botao onClick={copiar}>Copiar</Botao></div>
}

const paraMinuto = (h: string) => { const m = /^(\d{2}):(\d{2})/.exec(h); return m ? Number(m[1]) * 60 + Number(m[2]) : null }

function Configurar({ tv, aoFechar, aoGravar }: { tv: Tv | null; aoFechar: () => void; aoGravar: () => void }) {
  const [t, setT] = useState(tv ? { nome: tv.nome, cenas: tv.cenas, volume: tv.volume, antimarca: tv.antimarca, repousoDe: tv.repousoDe, repousoAte: tv.repousoAte } : NOVA)
  const ids = Object.keys(NOMES_CENA) as Cena[]
  const linhas = [...t.cenas.map((c) => c.id), ...ids.filter((i) => !t.cenas.some((c) => c.id === i))]
  const mover = (i: number) => { const l = [...t.cenas]; [l[i - 1], l[i]] = [l[i]!, l[i - 1]!]; setT({ ...t, cenas: l }) }
  const gravar = async () => { if (await tentar(() => api(tv ? `/api/gestao/tvs/${tv.id}` : '/api/gestao/tvs', tv ? 'PUT' : 'POST', t), tv ? 'TV atualizada' : 'TV criada')) aoGravar() }
  return (
    <Dialogo titulo={tv ? tv.nome : 'Nova TV'} aoFechar={aoFechar} pe={<Botao tipo="primario" disabled={!t.nome.trim() || !t.cenas.length} onClick={gravar}>Gravar</Botao>}>
      <Campo rotulo="Nome">{(id) => <input id={id} autoFocus maxLength={40} value={t.nome} onChange={(e) => setT({ ...t, nome: e.target.value })} />}</Campo>
      <div className="campo"><h3>Cenas</h3><div className="cenas-edita">{linhas.map((id) => {
        const i = t.cenas.findIndex((c) => c.id === id)
        const c = t.cenas[i]
        return (
          <div key={id}>
            <label><input type="checkbox" checked={!!c} onChange={() => setT({ ...t, cenas: c ? t.cenas.filter((x) => x.id !== id) : [...t.cenas, { id, segundos: 20 }] })} />{NOMES_CENA[id]}</label>
            <input type="number" min={10} max={600} aria-label={`Segundos de ${NOMES_CENA[id]}`} disabled={!c} value={c?.segundos ?? ''} onChange={(e) => setT({ ...t, cenas: t.cenas.map((x) => (x.id === id ? { ...x, segundos: Math.trunc(Number(e.target.value)) } : x)) })} />
            <span className="mudo">s</span>
            <Botao pequeno tipo="fantasma" aria-label={`Subir ${NOMES_CENA[id]}`} disabled={i < 1} onClick={() => mover(i)}>↑</Botao>
          </div>
        )
      })}</div></div>
      <Campo rotulo={`Volume, ${t.volume}%`}>{(id) => <input id={id} type="range" min={0} max={100} step={5} value={t.volume} onChange={(e) => setT({ ...t, volume: Number(e.target.value) })} />}</Campo>
      <label className="marcar"><input type="checkbox" checked={t.antimarca} onChange={(e) => setT({ ...t, antimarca: e.target.checked })} />Mover a imagem para não marcar a tela</label>
      <label className="marcar"><input type="checkbox" checked={t.repousoDe !== null} onChange={(e) => setT({ ...t, repousoDe: e.target.checked ? 1320 : null, repousoAte: e.target.checked ? 420 : null })} />Repouso, só com o relógio</label>
      {t.repousoDe !== null && <div className="grade g3">
        <Campo rotulo="Das">{(id) => <input id={id} type="time" value={hora(t.repousoDe!)} onChange={(e) => setT({ ...t, repousoDe: paraMinuto(e.target.value) ?? t.repousoDe })} />}</Campo>
        <Campo rotulo="Às">{(id) => <input id={id} type="time" value={hora(t.repousoAte!)} onChange={(e) => setT({ ...t, repousoAte: paraMinuto(e.target.value) ?? t.repousoAte })} />}</Campo>
      </div>}
    </Dialogo>
  )
}
