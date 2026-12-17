# Plano de testes da migração

Os testes usam apenas strings/dados fictícios e não precisam de `DATABASE_URL`.

## Executar

```sh
npm test
npm run build
```

## Cobertura atual

- Validação de payload fictício de agendamento e rejeição de data/e-mail/preço/local inválido.
- Cálculo server-side de disponibilidade em `America/Sao_Paulo`, bloqueio de horário reservado e de data bloqueada.
- Hash de senha scrypt, validação correta/incorreta, flags do cookie, comparação de origem e expiração/amarração do token de notificação.
- Endpoint administrativo recusa requisição sem cookie de sessão.
- Endpoint de login recusa origem externa antes de tentar acessar banco.
- Montagem do e-mail escapa HTML e remove caracteres de controle do assunto.

Última execução local: **11 testes passaram, 0 falharam**; build Vite passou com Vite `6.4.6`; `git diff --check` passou. Consulte `TEST_REPORT.md`.

## Cobertura que exige Neon de homologação

Conexão TLS, criação/listagem/cancelamento de booking, conflito concorrente real, persistência de configuração, sessão persistida/logout, limitação global de tentativas e e-mail Resend. Estes testes ainda não foram executados porque não há banco nem configuração de homologação neste ambiente. Nenhum deles deve apontar ao Supabase.
