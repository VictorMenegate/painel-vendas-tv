import { useState } from 'react'
import type { Tv as TvSalva } from '../server/tvs.ts'
import { useDados } from './kit/api.ts'
import { useRota } from './kit/rota.ts'
import { Botao, Campo, Casca, Estado } from './kit/ui.tsx'
import { guardarSenha } from './senha.ts'
import { Metas } from './telas/Metas.tsx'
import { Simulador } from './telas/Simulador.tsx'
import { Tvs } from './telas/Tvs.tsx'
import { Tv } from './tv/Tv.tsx'

const TELAS = { metas: Metas, tvs: Tvs, simulador: Simulador }

export function App() {
  const { partes } = useRota()
  return partes[0] === 'tv' && partes[1] ? <Tv key={partes[1]} token={partes[1]} /> : <ComGestao parte={partes[0]} />
}

function ComGestao({ parte }: { parte?: string }) {
  const { dados, erro, status, carregando, recarregar } = useDados<{ tvs: TvSalva[] }>('/api/gestao/tvs')
  if (status === 401) return <Entrar aoEntrar={recarregar} />
  const Tela = TELAS[parte as keyof typeof TELAS]
  if (!Tela) {
    const token = dados?.tvs[0]?.token
    return token ? <Tv key={token} token={token} gestao /> : <main className="porta"><h1>Painel de Vendas TV</h1><Estado carregando={carregando} erro={erro}>{null}</Estado></main>
  }
  return (
    <Casca nome="Painel de Vendas" itens={[{ para: '/metas', rotulo: 'Metas' }, { para: '/tvs', rotulo: 'TVs' }, { para: '/simulador', rotulo: 'Simulador' }]} rodape={<a href="#/">Abrir o painel</a>}>
      <Tela />
    </Casca>
  )
}

function Entrar({ aoEntrar }: { aoEntrar: () => Promise<void> }) {
  const [senha, setSenha] = useState('')
  const [tentou, setTentou] = useState(false)
  return (
    <main className="porta">
      <h1>Painel de Vendas TV</h1>
      <form onSubmit={(e) => { e.preventDefault(); guardarSenha(senha); void aoEntrar().then(() => setTentou(true)) }}>
        <Campo rotulo="Senha da gestão">{(id) => <input id={id} type="password" autoFocus autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />}</Campo>
        {tentou && <p className="tom-ruim" role="alert">Senha incorreta</p>}
        <Botao type="submit" tipo="primario" disabled={!senha}>Entrar</Botao>
      </form>
      <p className="mudo">Na TV, abra o link próprio dela.</p>
    </main>
  )
}
