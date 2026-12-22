# Painel de Vendas TV

Painel ao vivo para a TV do escritório: quanto vendeu, quanto falta e quantos minutos o dia está adiantado ou atrasado.

![Painel do dia: total, adiantamento em minutos e a linha do vendido contra a do esperado](docs/inicio.png)

A loja, os produtos, os canais e as vendas são fictícios. Não há integração com nenhum canal de venda: as vendas vêm de um simulador local.

## O que faz

- **Hoje**: total, meta em faixas, ritmo contra a curva horária, ontem e semana passada até o mesmo minuto, projeção e últimas vendas.
- **Canais**: placar com a posição e o total de cada canal contra a semana passada, na mesma hora.
- **Mês**: calendário que enche conforme a meta de cada dia, faixas, projeção e quanto falta por dia útil.
- **Ao vivo**: a venda aparece e toca; a faixa batida ocupa a tela. Abrir ou recarregar nunca toca.
- **Dado velho é avisado**: canal sem sincronizar e TV sem conexão aparecem no topo, com a hora dos números.
- **Uma TV, um link**: cada tela tem token, cenas, tempos, volume, repouso noturno e um deslocamento lento da imagem para não marcar o painel.
- **Gestão**: faixas do mês, peso de cada dia da semana, dias especiais e um simulador para vender, cancelar, acelerar ou derrubar um canal.

![Placar por canal](docs/canais.png)

![Mês em calendário](docs/mes.png)

![Metas: faixas, pesos e a meta de cada dia](docs/metas.png)

## Como rodar

Precisa de Node 22.18 ou mais novo e pnpm.

```sh
pnpm install
pnpm build
pnpm start      # http://localhost:3000
```

Para desenvolver, `pnpm dev` abre a interface em http://localhost:5173 com a API na porta 3000. O banco é um arquivo SQLite (`app.db`), criado com dados de exemplo na primeira vez.

| Variável | Para quê |
| --- | --- |
| `GESTAO_SENHA` | Fecha a gestão. Sem ela, quem alcança o servidor muda metas e vê os links. Defina antes de expor o servidor. |
| `DB_PATH` | Arquivo do banco. Padrão `app.db`. |
| `HOST`, `PORT` | Endereço e porta. Padrão `127.0.0.1` e `3000`; em produção, `0.0.0.0`. |

O endereço `/` abre a primeira TV e tem o link para a gestão. Com senha, ele a pede; na TV use o link próprio, em **TVs**. O navegador só libera som depois de um clique em **Ligar som**, a cada vez que a página abre.

### Demo no navegador

`pnpm build:demo` gera `dist-demo/`, uma página estática em que a mesma API roda dentro do navegador, sobre SQLite em WebAssembly. Recarregar a página volta aos dados de exemplo.

## Decisões técnicas

**O atraso é medido em minutos.** “R$ 1.300 abaixo” diz pouco para quem passa pela TV. `src/core/ritmo.ts` aprende a curva do dia com os últimos 28 dias do mesmo tipo (útil ou fim de semana), cada dia com o mesmo peso, e inverte a curva: em que minuto ela chegaria ao total de agora? A diferença para o relógio é o adiantamento, a distância horizontal entre as duas linhas do gráfico. Diferença de até 1% da meta conta como “no ritmo”, e antes de 15% da curva não há projeção. Em horas de pouca venda a curva é quase plana, e poucos reais viram muitos minutos.

**O fluxo avisa, o retrato informa.** O SSE entrega eventos numerados, e a TV os usa só para som, aviso e festa. Os números vêm sempre de uma consulta completa, então evento perdido ou repetido não desvia o total. O id do evento é o cursor: a conexão que cai volta com `Last-Event-ID` de onde parou. Se o trecho já foi apagado, se são mais de 200 eventos ou se o banco foi recriado, o servidor manda recomeçar, em silêncio. O custo é uma consulta inteira por venda e por TV.

**SSE e consulta periódica são a mesma interface.** As duas chamam a mesma função no servidor e entregam o mesmo pacote; a demo, sem servidor, usa a segunda (`src/web/tv/fonte.ts`). O próprio SSE procura novidade no banco a cada segundo, em vez de um barramento em memória. A venda pode levar um segundo a mais para aparecer, e em troca outro processo pode gravar no mesmo banco.

**Número velho não vira atraso.** Sem sinal do servidor por 45 s, a tela esmaece, diz a hora dos números e para de medir o ritmo: cobrar a curva de agora com o total de antes inventaria um atraso. Canal que passa do próprio limite sem sincronizar é citado pelo nome, e o ritmo ganha a marca “parcial”.

**Festa só quando se vende.** Cada faixa alcançada é gravada por período e valor. Cancelar e vender de novo não repete a festa, e baixar a meta também não a dispara. Venda que chega com mais de dois minutos de atraso entra na conta sem tocar.

O que ele não resolve: não há conector para canal de venda real, usuário individual, limite de tentativas de senha nem mais de um fuso (é o de São Paulo). O token da TV fica legível no banco, para o link poder ser copiado de novo. Contra marca na tela, o deslocamento é de poucos pixels e não substitui a proteção do aparelho.

## Estrutura

```
src/core/     regras puras: metas, ritmo, retomada, cenas, som e simulador
src/server/   esquema, semente, painel, rotas da TV e da gestão (Hono + SQLite)
src/web/tv/   a TV: fonte ao vivo, cenas, gráfico e som
src/web/      gestão em React
src/demo/     adaptador de banco para o navegador
tests/        regras e API
```

## Testes

`pnpm check` roda tipos, testes e build. `CHROMIUM=/caminho/do/chromium pnpm captura` refaz as imagens de `docs/` e falha se houver erro no console, rolagem lateral ou cena mais alta que a tela.

## Licença

MIT
