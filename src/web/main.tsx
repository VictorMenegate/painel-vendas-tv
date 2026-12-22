import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { usarTransporte } from './kit/api.ts'
import { Avisos } from './kit/ui.tsx'
import { lerSenha } from './senha.ts'
import './kit/kit.css'
import './app.css'
import './tv/tv.css'

if (import.meta.env.MODE === 'demo') {
  const [{ abrirNavegador }, { createApp }, { criarTabelas, semear }, { passo }] = await Promise.all([
    import('../demo/db-navegador.ts'), import('../server/app.ts'), import('../server/schema.ts'), import('../server/vendas.ts'),
  ])
  const db = await abrirNavegador()
  criarTabelas(db)
  // Cada aba da demo tem o próprio banco: com token fixo, o link da TV vale também em outra aba.
  semear(db, Date.now(), (n) => `demo-${n}`)
  const app = createApp(db)
  usarTransporte(async (url, init) => app.request(url, init))
  setInterval(() => passo(db, Date.now()), 2000)
} else {
  usarTransporte((url, init) => {
    const senha = lerSenha()
    return fetch(url, senha && url.startsWith('/api/gestao') ? { ...init, headers: { ...init?.headers, authorization: `Bearer ${senha}` } } : init)
  })
}

createRoot(document.getElementById('root')!).render(<><App /><Avisos /></>)
