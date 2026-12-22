/** Sobe o app com banco em memória, abre cada rota e grava docs/*.png. Falha se houver erro no console ou rolagem lateral. */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const { telas } = JSON.parse(readFileSync('docs/telas.json', 'utf8')) as { telas: { nome: string; rota: string; tv?: boolean }[] }
const porta = 20000 + (process.pid % 20000)
const servidor = spawn('node', ['src/server/index.ts'], { env: { ...process.env, PORT: String(porta), DB_PATH: ':memory:' }, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise<void>((ok, falha) => {
  servidor.stdout.on('data', (d) => { if (String(d).includes('Pronto')) ok() })
  servidor.on('exit', (c) => falha(new Error(`servidor saiu com ${c}`)))
})
const problemas: string[] = []
// Se o navegador não abrir, o servidor filho não pode ficar para trás.
const nav = await chromium.launch({ executablePath: process.env.CHROMIUM }).catch((e) => { servidor.removeAllListeners('exit'); servidor.kill(); throw e })
try {
  for (const [sufixo, viewport] of [['', { width: 1360, height: 860 }], ['-tv', { width: 1920, height: 1080 }], ['-celular', { width: 390, height: 844 }]] as const) {
    const pagina = await nav.newPage({ viewport, colorScheme: 'light', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' })
    let rota = ''
    pagina.on('console', (m) => { if (m.type() === 'error') problemas.push(`${rota}: ${m.text()}`) })
    pagina.on('pageerror', (e) => problemas.push(`${rota}: ${e.message}`))
    for (const t of telas.filter((t) => sufixo !== '-tv' || t.tv)) {
      rota = t.rota + sufixo
      await pagina.goto(`http://localhost:${porta}/#${t.rota}`)
      // Nada de networkidle: o painel mantém o SSE aberto e a rede nunca fica ociosa.
      // Trocar só o hash não recarrega a página: espera a tela sair do estado de carga.
      await pagina.waitForTimeout(150)
      await pagina.waitForFunction(() => document.querySelector('.topo h1, .tv time') && !document.querySelector('.carregando'))
      const sobra = await pagina.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      const alta = sufixo !== '-celular' && await pagina.evaluate(() => { const c = document.querySelector('.tv .cena'); return c ? c.scrollHeight - c.clientHeight : 0 })
      if (alta && alta > 1) problemas.push(`${rota}: a cena passa ${alta}px da altura`)
      if (sobra > 0) problemas.push(`${rota}: ${sobra}px de rolagem lateral`)
      await pagina.screenshot({ path: `docs/${t.nome}${sufixo}.png` })
    }
    await pagina.close()
  }
} finally {
  await nav.close()
  servidor.removeAllListeners('exit')
  servidor.kill()
}
if (problemas.length) { console.error(problemas.join('\n')); process.exit(1) }
console.log('Capturas ok')
