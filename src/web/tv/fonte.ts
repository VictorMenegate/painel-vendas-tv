import { esperaReconexao, type Lote } from '../../core/vivo.ts'
import { api } from '../kit/api.ts'

/** De onde a TV recebe novidade. Quem usa não sabe se é SSE ou consulta; devolve a função que encerra. */
export type Fonte = (token: string, cursor: number, ouvir: { lote: (l: Lote) => void; revogada: () => void }) => () => void

export const fonteSse: Fonte = (token, inicial, ouvir) => {
  let cursor = inicial, tentativa = 0, es: EventSource | null = null, espera = 0
  const abrir = () => {
    es = new EventSource(`/api/tv/${encodeURIComponent(token)}/fluxo?cursor=${cursor}`)
    es.addEventListener('lote', (e) => { const l = JSON.parse(e.data as string) as Lote; tentativa = 0; cursor = l.cursor; ouvir.lote(l) })
    es.addEventListener('revogada', () => { es?.close(); ouvir.revogada() })
    // Queda de rede o EventSource retoma sozinho. Resposta de erro o fecha de vez, e aí é por nossa conta.
    es.onerror = () => { if (es?.readyState === EventSource.CLOSED) espera = window.setTimeout(abrir, esperaReconexao(tentativa++, Math.random())) }
  }
  abrir()
  return () => { clearTimeout(espera); es?.close() }
}

export const fonteConsulta: Fonte = (token, inicial, ouvir) => {
  let cursor = inicial, tentativa = 0, vivo = true, espera = 0
  const buscar = async () => {
    let proxima = 1500
    try {
      const l = await api<Lote>(`/api/tv/${encodeURIComponent(token)}/novidades?cursor=${cursor}`)
      if (!vivo) return
      tentativa = 0
      cursor = l.cursor
      ouvir.lote(l)
    } catch (e) {
      if (!vivo) return
      if ((e as { status?: number }).status === 404) return ouvir.revogada()
      proxima = esperaReconexao(tentativa++, Math.random())
    }
    espera = window.setTimeout(buscar, proxima)
  }
  void buscar()
  return () => { vivo = false; clearTimeout(espera) }
}

export const fontePadrao = import.meta.env.MODE === 'demo' ? fonteConsulta : fonteSse
