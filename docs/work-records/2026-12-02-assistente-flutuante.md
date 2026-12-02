# 2026-12-02 — Assistente flutuante, desconfirmar, documentos e contexto do preço

## Pedido
- "O pop-up do assistente deve ser flutuante, e se der, deve viajar entre as páginas, sem impedir o usuário de
  interagir no site, e deve deixar claro que o usuário estará confirmando uma pendência, podendo só clicar
  novamente para desconfirmar! O assistente deve ser capaz de trazer os documentos e links direto pelo chat com
  botão de download ou copiar/compartilhar link!"
- "No caso de preços divergentes, deve mostrar contexto caso o preço divergente tenha o seu contexto!"

## O que mudou
- Banco: nada (sem migration).
- Casca: `FocusDialog` ganhou `floating` (solto num canto, arrasta pelo cabeçalho, recolhe, não cobre a página,
  não prende o foco; qualquer diálogo abre por cima). No celular fica na metade de baixo, acima das abas.
- O painel mora no layout raiz (`AssistenteFlutuante`) e o estado em `assistente-store.ts`, na memória da aba:
  a conversa continua ao trocar de página; trocar de usuário ou cargo limpa. Recarregar a página também limpa.
- Pendência: botão único "Confirmar pendência" ↔ "Confirmada, toque para desconfirmar", na lista e na conversa.
  Retida = "Com o administrador". Foto não se confirma à mão (só reconfere a pasta), então não tem volta.
- Desconfirmar (`POST /api/v1/vendedor/assistente/desfazer`): só quem confirmou, até 24 h e se nada mudou depois.
  O valor que volta vem do banco (`price_change_contexts` da própria confirmação), nunca da tela. Envelope: sai a
  linha que a própria pessoa registrou (autoria lida em `log_alteracoes`; a auditoria guarda a exclusão).
- Documentos e links (`documentos.ts`): CRLV, notas, perícia, procuração, fotos, galeria, catálogo e o Word da venda,
  com Baixar, Abrir, Copiar link e Compartilhar (quando o aparelho tem). Com a placa no texto não passa pela IA; sem
  placa, a IA só diz QUAL documento e de qual carro. Mesma leitura da ficha do `/vendedor`.
- Contexto: o motivo registrado para o valor que está valendo (tabela e anúncio), com autor e data, na lista e na
  proposta. Contexto automático e "." (só para salvar) não aparecem.
- Backup: `assistente_revisoes`, `ia_consumo` e `metricas_api` (painel) ficam FORA do espelho da planilha, como a
  telemetria e o registro do bot. O teste do registro do backup reprovou no CI do painel por causa delas.

## Verificação
- Unitários de domínio tocados: passaram (desfazer por outra pessoa, depois de 24 h, valor mudado, linha automática…).
- IA real, 2 rodadas com as 16 frases de antes e 5 novas: as 5 novas certas nas duas. "o manual do gol tá com o dono
  antigo" variou entre nada e manual = não (as duas exigem confirmação).
- Tela no servidor local com leitura do banco real (desktop e celular): contextos reais, documentos e fotos reais,
  copiar link, arrastar, trocar de página, recolher, sem rolagem horizontal. Confirmar e desfazer foram simulados
  no navegador: o banco é o de produção. **Gravação e desfazer no banco real ainda não foram exercitados.**
- E2E na nuvem: `tests/e2e/vendedor-assistente.spec.ts`.

## Riscos e rollback
- O contexto do preço passa a ser visto por quem vê a pendência (VENDEDOR+); a API de contextos segue GERENTE+.
- Link de documento é assinado e vale 30 min para quem o tiver.
- Rollback: reverter o commit (sem dado a desfazer).
