import { useEffect, useMemo, useState } from 'react'
import { distribuir, pesosDosDias, problemaNasFaixas, type DiaDoMes, type Faixa, type PlanoMes } from '../../core/metas.ts'
import type { Curva } from '../../core/ritmo.ts'
import { diaDaSemana, somarMeses } from '../../core/tempo.ts'
import { api, useDados } from '../kit/api.ts'
import { centavos, data, dinheiro, pct } from '../kit/formato.ts'
import { Linhas } from '../kit/graficos.tsx'
import { Botao, Campo, Cartao, Dialogo, Estado, Selo, tentar, Topo, Vazio } from '../kit/ui.tsx'
import { mil, nomeDoMes, porcento } from '../tv/formato.ts'

interface Resposta { mes: string; hoje: string; plano: PlanoMes | null; anterior: PlanoMes | null; encerrado: boolean; dias: DiaDoMes[]; curva: Curva; diasNaCurva: number }
interface FaixaTexto { nome: string; valor: string; principal: boolean }
interface Rascunho { faixas: FaixaTexto[]; pesos: string[]; especiais: PlanoMes['especiais'] }

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const texto = (c: number) => (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const paraTela = (p: PlanoMes): Rascunho => ({ faixas: p.faixas.map((f) => ({ ...f, valor: texto(f.valor) })), pesos: p.pesos.map(String), especiais: p.especiais })
const VAZIO: Rascunho = { faixas: [{ nome: 'Meta', valor: '', principal: true }], pesos: ['0', '100', '100', '100', '100', '100', '0'], especiais: [] }

function ler(r: Rascunho): { plano: PlanoMes; problema: string | null } {
  const faixas: Faixa[] = r.faixas.map((f) => ({ nome: f.nome.trim(), valor: centavos(f.valor) ?? 0, principal: f.principal }))
  const pesos = r.pesos.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : -1))
  const problema = r.faixas.some((f) => !f.nome.trim()) ? 'Dê um nome a cada faixa' : r.faixas.some((f) => centavos(f.valor) === null) ? 'Confira os valores das faixas'
    : pesos.some((p) => p < 0 || p > 300) ? 'Peso vai de 0 a 300%' : problemaNasFaixas(faixas)
  return { plano: { faixas, pesos: pesos.map((p) => Math.max(0, p)), especiais: r.especiais }, problema }
}

export function Metas() {
  const [mes, setMes] = useState<string>()
  const atual = useDados<Resposta>(`/api/gestao/metas/${mes ?? new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 7)}`)
  const d = atual.dados
  return (
    <>
      <Topo titulo="Metas">
        <div className="troca-mes">
          <Botao tipo="fantasma" aria-label="Mês anterior" disabled={!d} onClick={() => setMes(somarMeses(d!.mes, -1))}>‹</Botao>
          <b>{d ? `${nomeDoMes(d.mes)} ${d.mes.slice(0, 4)}` : ''}</b>
          <Botao tipo="fantasma" aria-label="Próximo mês" disabled={!d} onClick={() => setMes(somarMeses(d!.mes, 1))}>›</Botao>
        </div>
      </Topo>
      <Estado {...atual}>{d && <Editor key={d.mes} d={d} aoGravar={atual.recarregar} />}</Estado>
    </>
  )
}

function Editor({ d, aoGravar }: { d: Resposta; aoGravar: () => Promise<void> }) {
  const salvo = useMemo(() => (d.plano ? paraTela(d.plano) : VAZIO), [d.plano])
  const [r, setR] = useState(salvo)
  const [dia, setDia] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)
  useEffect(() => setR(salvo), [salvo])
  const mudou = JSON.stringify(r) !== JSON.stringify(salvo)
  const { plano, problema } = ler(r)
  const pesos = pesosDosDias(d.dias.map((x) => x.dia), plano)
  const metas = distribuir(plano.faixas.find((f) => f.principal)?.valor ?? 0, pesos)
  const trava = d.encerrado
  const faixa = (i: number, f: Partial<FaixaTexto>) => setR({ ...r, faixas: r.faixas.map((x, j) => (j === i ? { ...x, ...f } : f.principal ? { ...x, principal: false } : x)) })
  const uteis = pesos.reduce((a, b) => a + b, 0) / 100
  const gravar = async () => {
    setGravando(true)
    if (await tentar(() => api(`/api/gestao/metas/${d.mes}`, 'PUT', plano), 'Metas gravadas')) await aoGravar()
    setGravando(false)
  }
  if (trava && !d.plano) return <Cartao><Vazio>Mês encerrado, sem meta</Vazio></Cartao>
  return (
    <>
      <div className="grade g2">
        <Cartao titulo="Faixas do mês" acao={trava ? <Selo>Encerrado</Selo> : !d.plano && d.anterior && <Botao pequeno onClick={() => setR({ ...paraTela(d.anterior!), especiais: [] })}>Copiar do mês anterior</Botao>}>
          <div className="faixas">
            {r.faixas.map((f, i) => (
              <div key={i}>
                <input aria-label={`Nome da faixa ${i + 1}`} value={f.nome} maxLength={20} disabled={trava} onChange={(e) => faixa(i, { nome: e.target.value })} />
                <span className="dinheiro">R$<input aria-label={`Valor da faixa ${i + 1}`} inputMode="decimal" value={f.valor} disabled={trava} onChange={(e) => faixa(i, { valor: e.target.value })} /></span>
                <label><input type="radio" name="principal" checked={f.principal} disabled={trava} onChange={() => faixa(i, { principal: true })} />Principal</label>
                <Botao tipo="fantasma" pequeno aria-label={`Remover ${f.nome}`} disabled={trava || r.faixas.length === 1} onClick={() => setR({ ...r, faixas: r.faixas.filter((_, j) => j !== i).map((x, j) => ({ ...x, principal: x.principal || (f.principal && j === 0) })) })}>×</Botao>
              </div>
            ))}
            {!trava && r.faixas.length < 5 && <Botao pequeno onClick={() => setR({ ...r, faixas: [...r.faixas, { nome: '', valor: '', principal: false }] })}>Nova faixa</Botao>}
          </div>
        </Cartao>
        <Cartao titulo="Peso do dia (%)" acao={<span className="mudo">{uteis.toLocaleString('pt-BR')} dias úteis</span>}>
          <div className="pesos">{SEMANA.map((s, i) => <label key={s}>{s}<input inputMode="numeric" value={r.pesos[i]} disabled={trava} onChange={(e) => setR({ ...r, pesos: r.pesos.map((p, j) => (j === i ? e.target.value : p)) })} /></label>)}</div>
          <div style={{ marginTop: 16 }}>
            <Linhas altura={150} area rotulos={Array.from({ length: 24 }, (_, h) => `${h}h`)} formato={(n) => pct(n / 100)} series={[{ nome: d.diasNaCurva ? `Curva de hoje, de ${d.diasNaCurva} dias` : 'Curva padrão', valores: Array.from({ length: 24 }, (_, h) => (d.curva[h + 1]! - d.curva[h]!) * 100) }]} />
          </div>
        </Cartao>
      </div>
      <Cartao titulo="Meta por dia" acao={!trava && <div className="linha-flex">
        {mudou && problema && <span className="tom-ruim" role="status">{problema}</span>}
        {mudou && <Botao onClick={() => setR(salvo)}>Descartar</Botao>}
        <Botao tipo="primario" disabled={!mudou || !!problema || gravando} onClick={gravar}>Gravar</Botao>
      </div>}>
        <div className="agenda">
          {SEMANA.map((s) => <b key={s}>{s}</b>)}
          {d.dias.map((x, i) => {
            const especial = r.especiais.find((e) => e.dia === x.dia)
            return (
              <button key={x.dia} type="button" disabled={trava} onClick={() => setDia(x.dia)} style={{ gridColumnStart: i === 0 ? diaDaSemana(x.dia) + 1 : undefined }}
                className={`${especial ? 'especial' : ''} ${x.dia === d.hoje ? 'hoje' : ''} ${pesos[i] === 0 ? 'livre' : ''}`}>
                <span>{i + 1}{especial && <em>{especial.motivo}</em>}</span>
                <strong>{pesos[i] === 0 ? 'Livre' : mil(metas[i]!)}</strong>
                {x.dia <= d.hoje && metas[i]! > 0 && <small className={x.real >= metas[i]! ? 'tom-bom' : x.dia === d.hoje ? 'mudo' : 'tom-ruim'}>{porcento(x.real, metas[i]!)}</small>}
              </button>
            )
          })}
        </div>
      </Cartao>
      {dia && <DiaEspecial dia={dia} meta={metas[d.dias.findIndex((x) => x.dia === dia)]!} padrao={plano.pesos[diaDaSemana(dia)]!} atual={r.especiais.find((e) => e.dia === dia)} aoFechar={() => setDia(null)}
        aoMudar={(e) => { setR({ ...r, especiais: [...r.especiais.filter((x) => x.dia !== dia), ...(e ? [e] : [])].sort((a, b) => a.dia.localeCompare(b.dia)) }); setDia(null) }} />}
    </>
  )
}

function DiaEspecial(p: { dia: string; meta: number; padrao: number; atual?: PlanoMes['especiais'][number]; aoFechar: () => void; aoMudar: (e: PlanoMes['especiais'][number] | null) => void }) {
  const [peso, setPeso] = useState(String(p.atual?.peso ?? 0))
  const [motivo, setMotivo] = useState(p.atual?.motivo ?? '')
  const vale = /^\d{1,3}$/.test(peso) && Number(peso) <= 500 && motivo.trim() !== ''
  return (
    <Dialogo titulo={`${SEMANA[diaDaSemana(p.dia)]}, ${data(p.dia)}`} aoFechar={p.aoFechar} pe={<>
      {p.atual && <Botao tipo="perigo" onClick={() => p.aoMudar(null)}>Voltar ao normal</Botao>}
      <Botao tipo="primario" disabled={!vale} onClick={() => p.aoMudar({ dia: p.dia, peso: Number(peso), motivo: motivo.trim() })}>Aplicar</Botao>
    </>}>
      <p className="mudo">Meta atual {dinheiro(p.meta)}, peso normal {p.padrao}%</p>
      <Campo rotulo="Motivo">{(id) => <input id={id} autoFocus maxLength={40} value={motivo} placeholder="Feriado" onChange={(e) => setMotivo(e.target.value)} />}</Campo>
      <Campo rotulo="Peso (%)" dica="0 deixa o dia sem meta">{(id) => <input id={id} inputMode="numeric" value={peso} onChange={(e) => setPeso(e.target.value)} />}</Campo>
    </Dialogo>
  )
}
