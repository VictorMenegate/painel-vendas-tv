import type { CSSProperties, ReactNode } from 'react'
import { diaDaSemana, duracao, hora, local, MINUTO } from '../../core/tempo.ts'
import type { Saude } from '../../core/vivo.ts'
import type { Painel } from '../../server/painel.ts'
import { Corrida } from './Corrida.tsx'
import { mil, nomeDoMes, porcento, reais, variacao } from './formato.ts'
import { useContagem } from './useContagem.ts'

const tomDe = (diferenca: number) => (diferenca > 0 ? 'acima' : diferenca < 0 ? 'abaixo' : '')
const Dado = (p: { rotulo: string; valor: ReactNode; nota?: ReactNode; tom?: string }) => (
  <div><dt>{p.rotulo}</dt><dd>{p.valor}</dd>{p.nota && <small className={p.tom}>{p.nota}</small>}</div>
)

function Ritmo({ dia, parcial }: { dia: Painel['dia']; parcial: boolean }) {
  const { estado, minutos, diferenca, esperado } = dia.ritmo
  const frase = {
    'sem-meta': 'Sem meta hoje', batida: 'Meta batida', 'no-ritmo': 'No ritmo',
    adiantado: `${duracao(Math.abs(minutos))} adiantado`, atrasado: `${duracao(Math.abs(minutos))} atrasado`,
  }[estado]
  return (
    <div className={`ritmo ${estado}`}>
      <strong>{frase}</strong>
      <span>
        {estado === 'batida' ? [dia.batidaEm && `às ${hora(local(dia.batidaEm).minuto)}`, dia.total - dia.meta >= 100 && `${reais(dia.total - dia.meta)} além`].filter(Boolean).join(', ')
          : estado !== 'sem-meta' && `${reais(Math.abs(diferenca))} ${diferenca >= 0 ? 'acima' : 'abaixo'} dos ${reais(esperado)} esperados`}
        {parcial && <em>parcial</em>}
      </span>
    </div>
  )
}

export function CenaDia({ p, minuto, saude }: { p: Painel; minuto: number; saude: Saude }) {
  const { dia } = p
  const total = useContagem(dia.total)
  const comparar = (rotulo: string, antes: number) => <Dado rotulo={rotulo} valor={reais(antes)} nota={variacao(dia.total, antes) ?? 'sem base'} tom={tomDe(dia.total - antes)} />
  return (
    <div className="cena cena-dia">
      <div className="placar-dia">
        <div className="total"><strong>{reais(total)}</strong><span>{dia.meta > 0 ? `${porcento(dia.total, dia.meta)} da meta de ${reais(dia.meta)}` : `${dia.vendas} pedidos`}</span></div>
        <Ritmo dia={dia} parcial={saude.parados.length > 0} />
      </div>
      <figure className="pista">
        <figcaption><span><i />Vendido</span>{dia.meta > 0 && <span><i className="l-esperada" />Esperado</span>}<span><i className="l-passada" />Semana passada</span></figcaption>
        <Corrida dia={dia} minuto={minuto} />
      </figure>
      <aside className="ultimas" aria-label="Últimas vendas">
        <h2>Últimas vendas</h2>
        <ol>{p.ultimas.map((v) => (
          <li key={v.id} className={v.cancelada ? 'cancelada' : ''} style={{ '--cor': v.cor } as CSSProperties}>
            <b>{reais(v.valor)}</b><time>{hora(local(v.em).minuto)}</time><span>{v.produto}</span><small>{v.cancelada ? 'Cancelada' : v.canal}</small>
          </li>
        ))}</ol>
      </aside>
      <dl className="dados">
        {comparar(`Ontem até ${hora(minuto)}`, dia.ontem)}
        {comparar(`Semana passada até ${hora(minuto)}`, dia.passada)}
        <Dado rotulo="Projeção do dia" valor={dia.ritmo.projecao === null ? 'Cedo' : reais(dia.ritmo.projecao)} nota={dia.ritmo.projecao !== null && `${porcento(dia.ritmo.projecao, dia.meta)} da meta`} tom={tomDe((dia.ritmo.projecao ?? 0) - dia.meta)} />
        <Dado rotulo="Pedidos" valor={dia.vendas} nota={dia.vendas > 0 && `ticket ${reais(dia.total / dia.vendas)}`} />
      </dl>
    </div>
  )
}

export function CenaCanais({ p, minuto, agora, saude }: { p: Painel; minuto: number; agora: number; saude: Saude }) {
  const maior = Math.max(1, ...p.canais.flatMap((c) => [c.total, c.passada]))
  return (
    <div className="cena cena-canais" style={{ '--n': p.canais.length } as CSSProperties}>
      <p className="legenda"><i />Semana passada até {hora(minuto)}</p>
      <ol>{p.canais.map((c, i) => {
        const parado = saude.parados.find((x) => x.nome === c.nome)
        const mudou = c.posicaoPassada - (i + 1)
        const v = variacao(c.total, c.passada)
        return (
          <li key={c.id} style={{ '--cor': c.cor } as CSSProperties}>
            <b className="posicao">{i + 1}</b>
            <div className="nome"><strong>{c.nome}</strong><small className={mudou > 0 ? 'acima' : mudou < 0 ? 'abaixo' : ''}>{mudou === 0 ? 'mesma posição' : `${mudou > 0 ? 'subiu' : 'caiu'} ${Math.abs(mudou)}`}</small></div>
            <div className="valor"><strong>{reais(c.total)}</strong><small className={tomDe(c.total - c.passada)}>{v ?? 'sem base'}</small></div>
            <div className="raia"><i style={{ width: `${(c.total / maior) * 100}%` }} /><u style={{ left: `${(c.passada / maior) * 100}%` }} /></div>
            <p>{parado ? <em>{parado.minutos === null ? 'Nunca sincronizou' : `Sem sincronizar há ${duracao(parado.minutos)}`}</em> : (
              <><span>{c.vendas} pedidos</span>{c.vendas > 0 && <span>ticket {reais(c.total / c.vendas)}</span>}{c.ultimaEm && <span>última {agora - c.ultimaEm < MINUTO ? 'agora' : `há ${duracao(Math.floor((agora - c.ultimaEm) / MINUTO))}`}</span>}</>)}</p>
          </li>
        )
      })}</ol>
    </div>
  )
}

export function CenaMes({ p }: { p: Painel }) {
  const { mes, dia } = p
  const s = mes.situacao
  const topo = Math.max(s.real, mes.faixas.at(-1)?.valor ?? 0, 1)
  return (
    <div className="cena cena-mes">
      <div className="resumo-mes">
        <div className="total"><strong>{reais(s.real)}</strong><span>{mes.meta > 0 ? `${porcento(s.real, mes.meta)} da meta de ${nomeDoMes(mes.mes)}` : `Sem meta em ${nomeDoMes(mes.mes)}`}</span></div>
        {mes.meta > 0 && <>
          <ol className="escada">{[...mes.faixas].reverse().map((f) => (
            <li key={f.nome} className={s.real >= f.valor ? 'batida' : ''}>
              <span>{f.nome}</span><b>{reais(f.valor)}</b>
              <div style={{ width: `${(f.valor / topo) * 100}%` }}><i style={{ width: `${Math.min(100, (s.real / f.valor) * 100)}%` }} /></div>
            </li>
          ))}</ol>
          <dl className="dados">
            <Dado rotulo="Contra o plano" valor={`${s.diferenca >= 0 ? '+' : '−'}${reais(Math.abs(s.diferenca))}`} nota="até agora" tom={tomDe(s.diferenca)} />
            <Dado rotulo="Projeção" valor={s.projecao === null ? 'Cedo' : reais(s.projecao)} nota={s.projecao !== null && `${porcento(s.projecao, mes.meta)} da meta`} tom={tomDe((s.projecao ?? 0) - mes.meta)} />
            <Dado rotulo="Falta por dia útil" valor={s.porDiaUtil === null ? '0' : reais(s.porDiaUtil)} nota={`${s.diasUteisRestantes.toLocaleString('pt-BR')} de ${s.diasUteis.toLocaleString('pt-BR')} dias`} />
          </dl>
        </>}
      </div>
      <div className="calendario">
        {['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((d) => <b key={d}>{d}</b>)}
        {mes.dias.map((d, i) => {
          const estado = d.dia > dia.dia ? 'futuro' : d.dia === dia.dia ? 'hoje' : d.meta === 0 ? 'livre' : d.real >= d.meta ? 'bateu' : 'faltou'
          const cheio = d.meta > 0 ? Math.min(1, d.real / d.meta) : 0
          return (
            <div key={d.dia} className={`${estado} ${d.meta > 0 && d.real >= d.meta ? 'completo' : ''}`} style={{ gridColumnStart: i === 0 ? diaDaSemana(d.dia) + 1 : undefined, '--cheio': cheio } as CSSProperties}>
              <span>{i + 1}</span><small>{estado === 'futuro' ? (d.meta > 0 ? mil(d.meta) : 'livre') : mil(d.real)}</small>
            </div>
          )
        })}
      </div>
    </div>
  )
}
