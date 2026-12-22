import { useEffect, useRef, useState } from 'react'
import { notasDaMeta, notasDaVenda, type Nota } from '../../core/tv.ts'

function tocar(ctx: AudioContext, notas: Nota[], volume: number) {
  const saida = ctx.createGain()
  saida.gain.value = (volume / 100) * 0.5
  saida.connect(ctx.destination)
  for (const n of notas) {
    const t = ctx.currentTime + 0.02 + n.inicio
    // Fundamental e uma parcial inarmônica curta: soa como sino, sem arquivo de áudio.
    for (const [razao, forca, vida] of [[1, 0.7, 1], [2.76, 0.18, 0.35]] as const) {
      const osc = ctx.createOscillator(), g = ctx.createGain()
      osc.frequency.value = n.freq * razao
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(forca, t + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, t + n.duracao * vida)
      osc.connect(g).connect(saida)
      osc.start(t)
      osc.stop(t + n.duracao * vida + 0.02)
    }
  }
}

/** O navegador só libera áudio depois de um gesto; `ligado` diz o que ele de fato permite agora, não o que se pediu. */
export function useSom(volume: number) {
  const ctx = useRef<AudioContext | null>(null)
  const [ligado, setLigado] = useState(false)
  useEffect(() => () => { void ctx.current?.close(); ctx.current = null }, [])
  const alternar = async () => {
    if (!ctx.current) {
      const novo = new AudioContext()
      novo.onstatechange = () => setLigado(novo.state === 'running')
      ctx.current = novo
    }
    const c = ctx.current
    if (ligado) { await c.suspend(); return }
    await c.resume()
    if (volume > 0) tocar(c, notasDaVenda(1, 1), volume)
  }
  const som = (tipo: 'venda' | 'meta', valor: number, ticket: number) => {
    if (ctx.current?.state === 'running' && volume > 0) tocar(ctx.current, tipo === 'meta' ? notasDaMeta() : notasDaVenda(valor, ticket), volume)
  }
  return { ligado, alternar, som }
}
