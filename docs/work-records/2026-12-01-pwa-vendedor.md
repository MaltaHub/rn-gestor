# 2026-12-01 — App do vendedor instalável (PWA) + notificações

## Pedido
"Transforme o /vendedor em uma Aplicação Web com logo plenamente instalável e notificações funcionando!"
Decisões do Kaic (2026-12-01):
- Eventos que notificam: **veículo novo no estoque** e **preço alterado** (todos os vendedores).
- Tabela `push_inscricoes` aprovada como proposta (id, usuario_id, endpoint, p256dh, auth, user_agent, criado_em, ultimo_envio_em).
- Biblioteca `web-push` + chaves VAPID cadastradas na Vercel (production) pela CLI.

## O que mudou
- Banco: `supabase/migrations/20261201190000_push_inscricoes.sql`
  - `push_inscricoes` (RLS sem políticas; FK `usuarios_acesso` com cascade).
  - `trg_carros_push_vendedor` (AFTER INSERT/UPDATE OF estado_venda, em_estoque, proposito, preco_original):
    filtra o óbvio e chama `POST /api/v1/internal/push` via pg_net com o token interno (`token_cron_finalizacao`,
    conferido por `fn_cron_token_valido`). Bloco `exception` — falha no disparo NUNCA barra a gravação do carro.
    Só dispara se houver inscrição e `internal.app_settings.push_vendedor_ativo = 'true'`.
  - `revoke execute` da função SECURITY DEFINER.
- Domínio: `lib/domain/push/eventos.ts` (puro): `classificarEventoPush(antes, depois)` — "novo" = entrou na vitrine
  (DISPONÍVEL/NOVO + em estoque + VENDA) vindo de fora dela, exceto de RESERVADO/VENDIDO (reserva desfeita não é
  carro novo); "preco" = preço mudou com o carro na vitrine. `mensagemPush` monta título/corpo/URL/tag.
- `lib/domain/push/service.ts`: inscrição validada (`parseInscricao`, endpoint só de serviços de push reais —
  Google/Mozilla/Apple/Microsoft — porque o servidor faz POST nele: evita SSRF), envio com web-push (404/410 apaga
  o aparelho), filtro por usuário aprovado.
- Rotas: `GET/POST/DELETE /api/v1/vendedor/push` (VENDEDOR+, só os próprios aparelhos), `POST .../push/teste`
  (teste só para os próprios aparelhos), `POST /api/v1/internal/push` (trigger).
- PWA: `public/vendedor.webmanifest`, `public/vendedor-sw.js` (escopo `/vendedor`, header `Service-Worker-Allowed`
  no `next.config.ts`), `public/vendedor-offline.html`, ícones em `public/icons/` (gerados do `logo-branca.png`
  sobre `#0b0d12`; maskable com margem; badge = "R" monocromático). Manifest/SW/ícones ficam FORA do matcher do
  middleware (`/vendedor/:path*` manda para o login e o navegador baixa o manifest sem cookie).
- UI: `components/vendedor/pwa/*` — registro do SW no `VendedorShell`, botão "Instalar app" na tarja (só quando o
  navegador oferece), card "App do vendedor" no Perfil do vendedor (instalar, ligar/desligar, enviar teste, lista de
  aparelhos). `ProfilePage` ganhou o encaixe `extra`.
- SW não guarda dados da API em cache (preço/cliente/documentos são sensíveis); só a página offline e ícones.

## Verificação
- Unitários: `lib/domain/push/__tests__` (regra dos eventos, mensagens, validação de inscrição/hosts) — 11 verdes.
- E2E `tests/e2e/vendedor-pwa.spec.ts` (Chromium completo): manifest sem erros, SW ativo com escopo `/vendedor`,
  push entregue ao SW vira notificação com título/corpo/tag/URL certos; manifest/ícones/SW abrem sem login.
- Banco: trigger criada, RLS ligado, `anon` sem execução na função.
- Chaves VAPID: requisição de push assinada e cifrada gerada localmente (web-push).

## Riscos e rollback
- Desligar envios: `update internal.app_settings set value = 'false' where key = 'push_vendedor_ativo';`
- Remover de vez: `drop trigger trg_carros_push_vendedor on public.carros; drop function public.fn_carros_push_vendedor(); drop table public.push_inscricoes;`
- Atualização em massa de preços gera um push por carro (sem agrupamento) — aceitável hoje; agrupar se incomodar.
- A trigger aponta para `https://rn-gestor.vercel.app` (banco único): edições feitas em dev também notificam.
- iPhone só recebe push com o app instalado na tela inicial (iOS 16.4+).

## Pendente
- Confirmar no aparelho real (Android e iPhone): instalar, ligar notificações e "Enviar teste".
- `web-push` fixado em 3.6.7 (a 4.0.0 é major de 2026-11-06); revisar junto com os outros majors.
