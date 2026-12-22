import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { duracao, hora, local, MINUTO } from '../../core/tempo.ts'
import { cenaEm, deslocar, emRepouso, lugarNoRepouso, NOMES_CENA, type Cena } from '../../core/tv.ts'
import { medirSaude, type Reacao, type Saude, type VendaViva } from '../../core/vivo.ts'
import { useRota } from '../kit/rota.ts'
import { CenaCanais, CenaDia, CenaMes } from './cenas.tsx'
import { diaExtenso, reais } from './formato.ts'
import { useSom } from './som.ts'
import { usePainel } from './usePainel.ts'

const VENDA_NA_TELA = 6000
const FESTA_NA_TELA = 14_000
const ESCOLHA_NA_TELA = 60_000
/** Ao abrir, a primeira cena fica este tempo antes de entrar na volta comum às TVs. */
const ABERTURA = 20_000

function textoDaSaude(s: Saude, medidoEm: number) {
  if (s.conexao === 'caida') return `Sem conexão há ${s.semSinalMin < 1 ? 'menos de 1 min' : duracao(s.semSinalMin)}. Números das ${hora(local(medidoEm).minuto)}.`
  if (!s.parados.length) return null
  if (s.parados.length > 1) return `${s.parados.length} canais sem sincronizar (${s.parados.map((p) => p.nome).join(', ')}). O total pode estar menor.`
  const [p] = s.parados
  return `${p!.nome} sem sincronizar${p!.minutos === null ? '' : ` há ${duracao(p!.minutos)}`}. O total pode estar menor.`
}

/** Tela sempre acesa enquanto a aba está à vista; o navegador solta a trava ao escondê-la. */
function useTelaAcesa() {
  useEffect(() => {
    let trava: WakeLockSentinel | undefined, vivo = true
    const pedir = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock?.request('screen').then((t) => { if (vivo) trava = t; else void t.release() }, () => undefined)
    }
    pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => { vivo = false; document.removeEventListener('visibilitychange', pedir); void trava?.release() }
  }, [])
}

export function Tv({ token, gestao }: { token: string; gestao?: boolean }) {
  const { busca } = useRota()
  const [volume, setVolume] = useState(0)
  const { ligado, alternar, som } = useSom(volume)
  const [aviso, setAviso] = useState<{ chave: number; vendas: VendaViva[]; outras: number } | null>(null)
  const [festa, setFesta] = useState<NonNullable<Reacao['festa']> | null>(null)
  const [escolha, setEscolha] = useState<{ cena: Cena; ate: number } | null>(null)
  const { painel: p, erro, agora, sinal } = usePainel(token, (r, atual) => {
    som(r.som!, Math.max(0, ...r.vendas.map((v) => v.valor)), atual.dia.vendas ? atual.dia.total / atual.dia.vendas : 0)
    if (r.vendas.length) setAviso({ chave: Date.now(), vendas: r.vendas, outras: r.outras })
    if (r.festa) setFesta(r.festa)
  })
  const [aberta] = useState(Date.now)
  useTelaAcesa()
  useEffect(() => { if (p) setVolume(p.tv.volume) }, [p])
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(null), VENDA_NA_TELA); return () => clearTimeout(t) }, [aviso])
  useEffect(() => { if (!festa) return; const t = setTimeout(() => setFesta(null), FESTA_NA_TELA); return () => clearTimeout(t) }, [festa])

  if (erro) return <div className="tv tv-aviso"><h1>{erro}</h1><p>Peça um novo link na gestão.</p></div>
  if (!p) return <div className="tv tv-aviso carregando" role="status"><p>{agora - sinal > 5000 ? 'Sem resposta do servidor. Tentando de novo.' : 'Carregando'}</p></div>

  const { minuto, dia } = local(agora)
  const saude = medirSaude(agora, Math.min(sinal, p.agora + MINUTO), p.canais, p.agora)
  const alerta = textoDaSaude(saude, p.agora)
  if (emRepouso(minuto, p.tv.repousoDe, p.tv.repousoAte) && !festa) {
    const l = lugarNoRepouso(agora)
    return <div className="tv repouso"><div style={{ left: `${l.x}%`, top: `${l.y}%`, transform: `translate(-${l.x}%, -${l.y}%)` }}><time>{hora(minuto)}</time><span>{reais(p.dia.total)}</span></div></div>
  }
  const pedida = busca.get('cena')
  const fixa = pedida === 'dia' || pedida === 'canais' || pedida === 'mes' ? pedida : null
  const cena = escolha && escolha.ate > agora ? escolha.cena : fixa ?? (Date.now() - aberta < ABERTURA ? p.tv.cenas[0]!.id : cenaEm(agora, p.tv.cenas))
  const passeio = p.tv.antimarca ? deslocar(agora) : { x: 0, y: 0 }
  // O retrato congela junto com a conexão: o relógio anda, mas o ritmo não é cobrado contra número velho.
  const minutoDoRetrato = p.dia.minuto
  return (
    <div className={`tv ${saude.conexao === 'caida' ? 'velho' : ''}`}>
      <div className="quadro" style={{ transform: `translate(${passeio.x - 6}px, ${passeio.y - 4}px)` }}>
        <header>
          <h1>{p.loja}</h1>
          <nav aria-label="Cenas">{p.tv.cenas.map((c) => (
            <button key={c.id} type="button" aria-pressed={c.id === cena} onClick={() => setEscolha({ cena: c.id, ate: agora + ESCOLHA_NA_TELA })}>{NOMES_CENA[c.id]}</button>
          ))}</nav>
          <div className="relogio"><span>{diaExtenso(dia)}</span><time>{hora(minuto)}</time></div>
        </header>
        {alerta && <div className="alerta" role="status">{alerta}</div>}
        {cena === 'dia' && <CenaDia p={p} minuto={minutoDoRetrato} saude={saude} />}
        {cena === 'canais' && <CenaCanais p={p} minuto={minutoDoRetrato} agora={p.agora} saude={saude} />}
        {cena === 'mes' && <CenaMes p={p} />}
        <footer>
          <span className="estado">{saude.conexao === 'caida' ? 'Sem conexão' : alerta ? 'Dados incompletos' : 'Ao vivo'}</span>
          <div className="controles">
            <button type="button" aria-pressed={ligado} onClick={() => void alternar()}>{volume === 0 ? 'TV sem som' : ligado ? 'Som ligado' : 'Ligar som'}</button>
            <button type="button" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined)}>Tela cheia</button>
            {gestao && <a href="#/metas">Gestão</a>}
          </div>
        </footer>
      </div>
      {aviso && !festa && (
        <div className="entrou" key={aviso.chave} role="status">
          {aviso.vendas.map((v) => <div key={v.id} style={{ '--cor': v.cor } as CSSProperties}><b>+{reais(v.valor)}</b><span>{v.produto}<small>{v.canal}, {v.cidade}</small></span></div>)}
          {aviso.outras > 0 && <p>e mais {aviso.outras}</p>}
        </div>
      )}
      {festa && <Festa f={festa} aoFechar={() => setFesta(null)} />}
    </div>
  )
}

function Festa({ f, aoFechar }: { f: NonNullable<Reacao['festa']>; aoFechar: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <button ref={ref} type="button" className="festa" onClick={aoFechar} aria-label={`${f.nome} do ${f.escopo === 'dia' ? 'dia' : 'mês'} batida. Fechar`}>
      <span className="graos" aria-hidden="true">{Array.from({ length: 44 }, (_, i) => (
        <i key={i} style={{ left: `${(i * 61) % 100}%`, '--giro': `${(i * 97) % 360}deg`, '--t': `${3.4 + ((i * 37) % 30) / 10}s`, '--d': `${-((i * 53) % 60) / 10}s`, '--e': 0.6 + ((i * 29) % 10) / 10 } as CSSProperties} />
      ))}</span>
      <span className="festa-texto"><small>{f.escopo === 'dia' ? 'Hoje' : 'No mês'}, às {hora(local(f.em).minuto)}</small><strong>{f.nome} batida</strong><b>{reais(f.valor)}</b></span>
    </button>
  )
}
