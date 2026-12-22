import { useEffect, useRef, useState } from 'react'

/** Leva o número da tela até o novo valor. O primeiro aparece pronto. */
export function useContagem(alvo: number) {
  const [valor, setValor] = useState(alvo)
  const atual = useRef(alvo)
  useEffect(() => {
    const de = atual.current
    if (de === alvo) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { atual.current = alvo; setValor(alvo); return }
    let quadro = 0
    const inicio = performance.now()
    const passo = (t: number) => {
      const f = Math.min(1, Math.max(0, t - inicio) / 900)
      atual.current = Math.round(de + (alvo - de) * (1 - (1 - f) ** 3))
      setValor(atual.current)
      if (f < 1) quadro = requestAnimationFrame(passo)
    }
    quadro = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(quadro)
  }, [alvo])
  return valor
}
