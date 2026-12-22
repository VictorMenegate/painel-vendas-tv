import { useEffect, useState, type CSSProperties } from 'react'
import { duracao, hora, local, MINUTO } from '../../core/tempo.ts'
import type { VendaViva } from '../../core/vivo.ts'
import { api, useDados } from '../kit/api.ts'
import { centavos, dinheiro } from '../kit/formato.ts'
import { Botao, Campo, Cartao, Estado, Selo, Tabela, tentar, Topo } from '../kit/ui.tsx'

interface Canal { id: number; nome: string; cor: string; vendasDia: number; limiteMin: number; pausado: boolean; sincronizadoEm: number | null }
interface Resposta { agora: number; ligado: boolean; velocidade: number; total: number; proxima: { nome: string; falta: number } | null; canais: Canal[]; vendas: VendaViva[] }
const texto = (c: number) => (c / 100).toFixed(2).replace('.', ',')

export function Simulador() {
  const s = useDados<Resposta>('/api/gestao/simulador')
  const { dados: d, recarregar } = s
  const [canal, setCanal] = useState(1)
  const [valor, setValor] = useState('149,90')
  useEffect(() => { const t = setInterval(recarregar, 3000); return () => clearInterval(t) }, [recarregar])
  const fazer = async (url: string, metodo: string, corpo?: unknown, ok?: string) => { await tentar(() => api(url, metodo, corpo), ok); await recarregar() }
  const vender = (v: number) => fazer('/api/gestao/vendas', 'POST', { canalId: canal, valor: v }, 'Venda enviada')
  const digitado = centavos(valor)
  const ajustar = (p: Partial<Pick<Resposta, 'ligado' | 'velocidade'>>) => fazer('/api/gestao/simulador', 'PUT', { ligado: d!.ligado, velocidade: d!.velocidade, ...p })
  return (
    <>
      <Topo titulo="Simulador" sub={d && `${dinheiro(d.total)} hoje`}>
        {d && <>
          <div className="segmento" role="group" aria-label="Velocidade">{[1, 5, 20].map((v) => <button key={v} type="button" aria-pressed={d.velocidade === v} onClick={() => ajustar({ velocidade: v })}>{v}×</button>)}</div>
          <Botao tipo={d.ligado ? 'comum' : 'primario'} onClick={() => ajustar({ ligado: !d.ligado })}>{d.ligado ? 'Parar tudo' : 'Ligar'}</Botao>
        </>}
      </Topo>
      <Estado {...s}>{d && <>
        <Cartao titulo="Vender agora">
          <form className="linha-flex" style={{ alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); if (digitado) void vender(digitado) }}>
            <Campo rotulo="Canal">{(id) => <select id={id} value={canal} onChange={(e) => setCanal(Number(e.target.value))}>{d.canais.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>}</Campo>
            <Campo rotulo="Valor (R$)">{(id) => <input id={id} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />}</Campo>
            <Botao type="submit" tipo="primario" disabled={!digitado || digitado <= 0}>Vender</Botao>
            {d.proxima && <Botao onClick={() => setValor(texto(d.proxima!.falta))}>Falta para {d.proxima.nome}: {dinheiro(d.proxima.falta)}</Botao>}
          </form>
        </Cartao>
        <Cartao titulo="Canais">
          <Tabela linhas={d.canais} chave={(c) => c.id} colunas={[
            { titulo: 'Canal', ver: (c) => <span style={{ whiteSpace: 'nowrap' }}><i className="ponto" style={{ '--cor': c.cor } as CSSProperties} />{c.nome}</span> },
            { titulo: 'Última sincronia', ver: (c) => {
              const idade = c.sincronizadoEm === null ? null : (d.agora - c.sincronizadoEm) / MINUTO
              return idade === null ? <Selo tom="aviso">Nunca</Selo> : <Selo tom={idade > c.limiteMin ? 'aviso' : c.pausado || !d.ligado ? 'neutro' : 'bom'}>{idade < 1 ? 'Agora' : `Há ${duracao(idade)}`}</Selo>
            } },
            { titulo: 'Avisar após (min)', num: true, ver: (c) => <Limite key={c.limiteMin} canal={c} aoMudar={(limiteMin) => fazer(`/api/gestao/canais/${c.id}`, 'PATCH', { limiteMin }, 'Limite gravado')} /> },
            { titulo: '', num: true, ver: (c) => <Botao pequeno onClick={() => fazer(`/api/gestao/canais/${c.id}`, 'PATCH', { pausado: !c.pausado }, c.pausado ? `${c.nome} voltou` : `${c.nome} parado`)}>{c.pausado ? 'Religar' : 'Derrubar'}</Botao> },
          ]} />
        </Cartao>
        <Cartao titulo="Últimas vendas">
          <Tabela linhas={d.vendas} chave={(v) => v.id} colunas={[
            { titulo: 'Hora', ver: (v) => hora(local(v.em).minuto) },
            { titulo: 'Produto', ver: (v) => <>{v.produto}<small>{v.cidade}</small></> },
            { titulo: 'Canal', ver: (v) => <span style={{ whiteSpace: 'nowrap' }}><i className="ponto" style={{ '--cor': v.cor } as CSSProperties} />{v.canal}</span> },
            { titulo: 'Valor', num: true, ver: (v) => dinheiro(v.valor) },
            { titulo: '', num: true, ver: (v) => (v.cancelada ? <Selo>Cancelada</Selo> : <Botao pequeno tipo="perigo" onClick={() => fazer(`/api/gestao/vendas/${v.id}/cancelar`, 'POST', undefined, 'Venda cancelada')}>Cancelar</Botao>) },
          ]} />
        </Cartao>
      </>}</Estado>
    </>
  )
}

function Limite({ canal, aoMudar }: { canal: Canal; aoMudar: (n: number) => void }) {
  const [v, setV] = useState(String(canal.limiteMin))
  const gravar = () => { const n = Number(v); if (n !== canal.limiteMin && Number.isInteger(n) && n >= 1 && n <= 240) aoMudar(n); else setV(String(canal.limiteMin)) }
  return <input className="limite" inputMode="numeric" aria-label={`Limite de ${canal.nome}`} value={v} onChange={(e) => setV(e.target.value)} onBlur={gravar} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}
