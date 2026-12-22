import { useEffect, useRef, useState } from 'react'
import { fracaoAte, minutoDaFracao } from '../../core/ritmo.ts'
import { DIA_MIN, duracao } from '../../core/tempo.ts'
import type { Painel, PontoSerie } from '../../server/painel.ts'
import { reais } from './formato.ts'

const HORAS = [0, 3, 6, 9, 12, 15, 18, 21, 24]

/** O dia inteiro numa pista: a linha cheia corre atrás da tracejada, e a distância horizontal entre as duas é o adiantamento. */
export function Corrida({ dia, minuto }: { dia: Painel['dia']; minuto: number }) {
  const caixa = useRef<HTMLDivElement>(null)
  const [t, setT] = useState({ l: 0, a: 0 })
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setT({ l: Math.round(e!.contentRect.width), a: Math.round(e!.contentRect.height) }))
    o.observe(caixa.current!)
    return () => o.disconnect()
  }, [])
  const fonte = Math.max(11, Math.min(20, t.l / 62))
  const pe = fonte * 1.9
  const teto = Math.max(1, dia.total, dia.seriePassada.at(-1)?.[1] ?? 0, ...dia.faixas.map((f) => f.valor)) * 1.07
  const x = (m: number) => (m / DIA_MIN) * t.l
  const y = (v: number) => (t.a - pe) * (1 - v / teto)
  const linha = (pontos: PontoSerie[]) => `M${x(0)},${y(0)}${pontos.map(([m, v]) => `L${x(m).toFixed(1)},${y(v).toFixed(1)}`).join('')}`
  const real: PontoSerie[] = [...dia.serie.filter(([m]) => m < minuto), [minuto, dia.total]]
  const esperada = Array.from({ length: 24 }, (_, h): PontoSerie => [(h + 1) * 60, dia.meta * dia.curva[h + 1]!])
  const { estado, minutos } = dia.ritmo
  const naCurva = dia.meta > 0 ? minutoDaFracao(dia.curva, dia.total / dia.meta) : minuto
  const mostrarVao = (estado === 'adiantado' || estado === 'atrasado') && Math.abs(x(naCurva) - x(minuto)) > 6
  const meio = (x(naCurva) + x(minuto)) / 2
  const rotuloX = Math.max(fonte * 4, Math.min(t.l - fonte * 4, meio))
  return (
    <div className="corrida" ref={caixa}>
      {t.l > 0 && (
        <svg width={t.l} height={t.a} role="img" fontSize={fonte}
          aria-label={dia.meta > 0 ? `Vendido ${reais(dia.total)}, esperado ${reais(dia.meta * fracaoAte(dia.curva, minuto))}` : `Vendido ${reais(dia.total)}`}>
          <defs><linearGradient id="brasa" x1="0" x2="0" y1="0" y2="1"><stop stopColor="var(--real)" stopOpacity=".34" /><stop offset="1" stopColor="var(--real)" stopOpacity=".03" /></linearGradient></defs>
          {HORAS.map((h) => (
            <g key={h}><line className="hora" x1={x(h * 60)} x2={x(h * 60)} y1="0" y2={y(0)} />
              <text className="eixo" x={x(h * 60)} y={t.a - fonte * 0.4} textAnchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}>{h}h</text></g>
          ))}
          {dia.faixas.map((f) => f.valor > 0 && (
            <g key={f.nome} className={`faixa ${f.principal ? 'principal' : ''} ${dia.total >= f.valor ? 'batida' : ''}`}>
              <line x1="0" x2={t.l} y1={y(f.valor)} y2={y(f.valor)} />
              <text x={fonte * 0.5} y={y(f.valor) + fonte * 1.15}>{f.nome} <tspan>{reais(f.valor)}</tspan></text>
            </g>
          ))}
          <path className="passada" d={linha(dia.seriePassada)} />
          {dia.meta > 0 && <path className="esperada" d={linha(esperada)} />}
          <path fill="url(#brasa)" d={`${linha(real)}L${x(minuto)},${y(0)}Z`} />
          <path className="real" d={linha(real)} />
          <line className="agora" x1={x(minuto)} x2={x(minuto)} y1={y(dia.total)} y2={y(0)} />
          {mostrarVao && (
            <g className={`vao ${estado}`}>
              <line x1={x(minuto)} x2={x(naCurva)} y1={y(dia.total)} y2={y(dia.total)} />
              <circle cx={x(naCurva)} cy={y(dia.total)} r={fonte * 0.28} />
              <text x={rotuloX} y={estado === 'adiantado' ? y(dia.total) - fonte * 0.9 : y(dia.total) - fonte * 1.1} textAnchor="middle">{minutos > 0 ? '+' : '−'}{duracao(Math.abs(minutos))}</text>
            </g>
          )}
          <circle className="ponta" cx={x(minuto)} cy={y(dia.total)} r={fonte * 0.5} />
        </svg>
      )}
    </div>
  )
}
