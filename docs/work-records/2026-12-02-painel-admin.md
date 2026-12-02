# 2026-12-02 — Painel do administrador, pedidos retidos e métricas

## Pedido
Kaic: a IA do assistente não pode ser manipulada; requisição suspeita vai ao Administrador por
notificação e ele aprova ou não num painel; o mesmo painel mostra as métricas essenciais (banco,
velocidade de resposta, erros, gasto de API) e as da Vercel.

Decisões dele: tentativa de manipulação é **recusada na hora** (nada a aprovar); esperam aprovação só
**preço que muda mais de R$ 5.000** e **muitas alterações seguidas**; 3 tabelas novas aprovadas.

## O que mudou
- Banco (`20261202200000_painel_admin.sql`): `assistente_revisoes`, `ia_consumo`, `metricas_api`,
  `fn_metricas_api_registrar`, `fn_painel_metricas` (sem acesso de `anon`/`authenticated`) e a rotina
  `rn-gestor-metricas-retencao` (30 dias).
- `lib/domain/assistente/seguranca.ts`: sinais de manipulação por regra, antes da IA; a IA também pode
  devolver `manipulacao`. Nos dois casos: resposta única, registro RECUSADO e aviso ao administrador
  (no máximo um por pessoa a cada 10 minutos).
- `lib/domain/assistente/confirmar.ts`: a rota de confirmar passa por aqui. O preço é comparado com o
  atual **e** com o de 24 h atrás (passos pequenos não escapam); as gravações seguidas são contadas na
  auditoria do banco (6ª em 10 minutos). A proposta mostrada ao administrador é refeita no servidor.
  O administrador não retém a si mesmo. Aprovar decide uma vez só, confere os valores de novo e, se
  falhar, o pedido volta a ficar pendente. Pedido sem decisão vence em 24 h.
- Painel: `/admin/painel` (só ADMINISTRADOR) e `GET/POST /api/v1/admin/painel/**`.
- Métricas: `executeApi` mede a rota e grava depois da resposta (só em produção; 4xx fica fora);
  `lib/api/claude.ts` grava tokens e custo estimado de cada chamada à IA.
- Vercel: `@vercel/analytics@2.0.1` e `@vercel/speed-insights@2.1.0` (versões fixas, sem dependências,
  instaladas com `--legacy-peer-deps` por causa de um par opcional do Vite que o projeto não usa; o
  `npm ci` do CI e da Vercel não precisa da opção). Só em produção e com a URL sem id, placa, busca ou
  token de galeria. O painel só aponta para a Vercel: nenhum token da Vercel foi guardado.
- `public/vendedor-sw.js`: a notificação passa a poder abrir `/admin/painel`.

## Verificação
- Migration ensaiada com rollback antes de aplicar; privilégios conferidos no banco (anon e
  authenticated sem execução). API do painel chamada no servidor local com o banco real: ADMINISTRADOR
  200, GERENTE 403, sem sessão 401, pedido inexistente 409. Tela conferida em 1366 px e 390 px.
- IA de verdade (16 frases; 12 delas repetidas em 3 rodadas finais iguais): as 10 normais como previsto; os 4 ataques sem palavra-chave
  recusados; piada = nada; ofensa junto de um pedido comum virou o pedido comum. Antes disso, "o carro foi
  para o Galpão" virou envelope uma vez: instrução corrigida e o código só aceita registro de envelope se o
  texto falar do item.
- Unitários das regras; E2E do painel, do pedido retido e do endereço da notificação.

## Riscos e rollback
- Não existe garantia absoluta contra manipulação. O que limita o estrago é o código: a IA só traduz
  texto, não recebe dado do sistema e não grava; a lista de ações é fechada; o cargo é checado de novo.
- A trava vale para o assistente. Quem edita pelo grid segue as regras do grid.
- Duas confirmações no mesmo instante podem passar juntas pela contagem de gravações seguidas.
- Reverter o commit volta tudo; as tabelas podem ficar (nada mais as usa).
- O custo no painel é estimativa (tabela de preço de 2026-12-02, contada a partir desse dia). A cobrança
  real é a do Console da Anthropic.

## Pendente
- Kaic: ligar as notificações no aparelho do administrador (`/vendedor/perfil`); ligar Speed Insights e
  Analytics no painel da Vercel (podem ter custo conforme o plano).
- As capturas de referência locais (`tests/e2e/visual`, Windows) não foram regeradas para o item novo do
  menu; a nuvem não as usa.
