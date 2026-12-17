# Variáveis privadas da Netlify

Configure variáveis no contexto de deploy de branch/preview isolado, nunca em Production nesta etapa. O app não contém valores de exemplo que funcionem como credenciais.

| Nome | Uso |
| --- | --- |
| `DATABASE_URL` | Conexão privada Neon de homologação, TLS obrigatório |
| `ADMIN_EMAIL` | Conta administrativa autorizada para homologação |
| `ADMIN_PASSWORD_HASH` | Hash scrypt criado por `node scripts/create-admin-password-hash.mjs` |
| `SESSION_SECRET` | Segredo aleatório de pelo menos 32 bytes para HMAC de sessões e tokens curtos |
| `APP_ORIGIN` | Origem exata do deploy de homologação, com esquema HTTPS |
| `RESEND_API_KEY` | Opcional em homologação; se não configurada, o agendamento não dispara e-mail |
| `RESEND_FROM` | Opcional; remetente autorizado no Resend |
| `PG_POOL_MAX` | Opcional; máximo por instância da Function, padrão `1` |

Não use prefixo `VITE_` em nenhum segredo. O Vite expõe variáveis `VITE_*` ao browser.

## Gerar o hash da senha

Execute `node scripts/create-admin-password-hash.mjs` em terminal interativo local. A senha é digitada sem eco e o script imprime somente o hash. Copie o hash diretamente para o campo privado da Netlify; não o grave no repositório.

O login recusa serviço se faltarem `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `APP_ORIGIN` ou `SESSION_SECRET`. Não existe senha padrão.

## Preview

O endpoint valida o cabeçalho `Origin` contra `APP_ORIGIN`. Configure a origem exata para o deploy de homologação. Deploy previews com domínios únicos podem precisar de uma configuração de contexto por branch; não afrouxe a comparação para aceitar curingas.

Nenhuma variável de produção da Netlify foi alterada nesta implementação.
