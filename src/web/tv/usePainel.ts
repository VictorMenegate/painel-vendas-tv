import { useEffect, useRef, useState } from 'react'
import { reagir, type Reacao } from '../../core/vivo.ts'
import type { Painel } from '../../server/painel.ts'
import { api } from '../kit/api.ts'
import { fontePadrao } from './fonte.ts'

/** O fluxo só avisa; os números vêm sempre do retrato inteiro, que não acumula erro. */
export function usePainel(token: string, aoReagir: (r: Reacao, p: Painel) => void) {
  const [painel, setPainel] = useState<Painel>()
  const [erro, setErro] = useState<string>()
  const [relogio, setRelogio] = useState({ agora: Date.now(), sinal: Date.now() })
  const reacao = useRef(aoReagir)
  useEffect(() => { reacao.current = aoReagir })

  useEffect(() => {
    let vivo = true, buscando = false, denovo = false, fechar: (() => void) | undefined
    let atual: Painel | undefined, visto = 0, sinal = Date.now(), diferenca = 0
    const url = `/api/tv/${encodeURIComponent(token)}/painel`
    const bater = () => setRelogio({ agora: Date.now() + diferenca, sinal: sinal + diferenca })
    const revogada = () => { fechar?.(); fechar = undefined; vivo = false; setErro('Link inválido ou revogado') }

    const carregar = async () => {
      if (buscando) { denovo = true; return }
      buscando = true
      try {
        const p = await api<Painel>(url)
        if (!vivo) return
        diferenca = p.agora - Date.now()
        const primeira = !atual
        atual = p
        setPainel(p)
        if (primeira) {
          sinal = Date.now()
          visto = p.cursor
          fechar = fontePadrao(token, p.cursor, {
            revogada,
            lote: (l) => {
              sinal = Date.now()
              diferenca = l.agora - sinal
              const r = reagir(l, visto)
              visto = l.cursor
              if (l.reiniciar || l.eventos.length) void carregar()
              if (r.som) reacao.current(r, atual!)
            },
          })
        }
        bater()
      } catch (e) {
        // Com números na tela, a falha aparece como dado velho; sem eles, a batida abaixo tenta de novo.
        if (vivo && (e as { status?: number }).status === 404) revogada()
      } finally {
        buscando = false
        if (denovo && vivo) { denovo = false; void carregar() }
      }
    }
    void carregar()
    const batida = setInterval(bater, 1000)
    const retrato = setInterval(carregar, 20_000)
    return () => { vivo = false; fechar?.(); clearInterval(batida); clearInterval(retrato) }
  }, [token])

  return { painel, erro, ...relogio }
}
