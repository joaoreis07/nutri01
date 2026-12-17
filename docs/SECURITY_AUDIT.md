# Notas de segurança — preparação Supabase para Neon

## Alterações feitas nesta branch

- Frontend não inicializa mais o cliente Supabase; chamadas da agenda passam por `/api/*`.
- Conexão PostgreSQL é criada somente na Function por `DATABASE_URL`; TLS exige validação do certificado.
- Endpoints administrativos exigem sessão persistida (token aleatório no cookie; somente HMAC do token no banco), expiração de 8 horas e cookie `HttpOnly`, `SameSite=Strict` e `Secure` quando HTTPS.
- Login usa `scrypt` e variável privada `ADMIN_PASSWORD_HASH`, comparação de hash em tempo constante e limitação de cinco tentativas/15 minutos compartilhada no banco de homologação, guardando um HMAC do endereço de rede confiável em vez do valor cru.
- Mutação administrativa e login exigem `Origin` igual a `APP_ORIGIN`.
- SQL é parametrizado; validações críticas de booking, data, local, serviço, preço, disponibilidade, conflito e payload são feitas no servidor.
- Constraint única de data/horário é mantida no schema de destino como proteção concorrente final.
- Respostas públicas de disponibilidade expõem somente data/hora ocupados. Dados pessoais aparecem somente na lista protegida do painel e no e-mail autorizado.
- Chamada de e-mail recebe token assinado de curta duração e tem trava de duplicidade no banco.
- Removida a dependência Supabase do frontend e removidos os módulos de configuração com referência ao projeto Supabase. SQLs legados permanecem como histórico; não os execute nesta etapa.

## Limites ainda conhecidos

- O schema Neon está baseado nos SQLs versionados; falta comparar com catálogo de produção (read-only) antes de qualquer importação.
- Sessões têm validade absoluta de 8h; ainda não há renovação deslizante.
- Para revogar todas as sessões, apagar linhas de `admin_sessions` no banco de homologação, ou girar credenciais/segredo conforme procedimento operacional.
- A limitação de tentativas é global via banco, mas usa endereço encaminhado pelo runtime Netlify. Confirmar cabeçalho confiável no deploy e configurar monitoramento/limpeza das tabelas.
- O e-mail pode ser enviado no máximo uma vez por agendamento após confirmação do Resend; recuperação automatizada de falhas não foi construída.
- URLs públicas devem ser servidas sempre na mesma origem da API. Não há CORS amplo habilitado.
- O histórico público do Git ainda pode conter a senha administrativa fixa removida do código atual. Rotacione a senha administrativa antes de qualquer publicação desta branch; a rotação em produção não foi executada.
- A auditoria final informa zero vulnerabilidades em dependências de produção. Resta um alerta alto em `tar`, dependência de desenvolvimento trazida por `@tailwindcss/oxide`; `npm audit fix` não consegue elevá-la sem sair da faixa suportada pelo pacote pai. O Vite crítico foi atualizado pontualmente para `6.4.6` e a dependência React Router não utilizada foi removida.
- Antes de produção, revisar políticas de privacidade, retenção de sessões/tentativas, logs e credenciais do papel PostgreSQL de runtime.

## Operações deliberadamente não realizadas

Nenhuma conexão Supabase/Neon foi aberta, nenhum dado real foi lido/copied, nenhuma variável da Netlify foi alterada e não houve deploy.
