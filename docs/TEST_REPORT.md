# Relatório de validação local

**Branch:** `migracao-neon`
**Base:** `main` em `de65084b4e53479932f521fd310c8bc034791552`
**Dados:** somente fixtures fictícias; sem `DATABASE_URL` e sem conexão a bancos.

## Resultados

- `npm test`: **11 passaram, 0 falharam**.
- `npm run build`: **passou** (Vite `6.4.6`).
- `node --check` em Netlify Functions e utilitário de senha: **passou**.
- `git diff --check`: **passou**.
- Busca por cliente Supabase, `localStorage` e React Router não utilizado em `src`, `netlify/functions` e `package.json`: sem ocorrências.
- `npm audit --omit=dev`: **zero vulnerabilidades de produção**.
- `npm audit` completo: **um alerta alto restante**, pacote `tar` usado somente em dependência de desenvolvimento de `@tailwindcss/oxide`. A correção automática não o atualiza dentro das restrições da dependência pai; nenhum override arriscado foi forçado.

## O que os testes cobrem

Validação de booking fictício, disponibilidade e conflito em `America/Sao_Paulo`, rejeição de entrada inválida, recusa de endpoint administrativo sem sessão, bloqueio de origem externa no login, hash scrypt, cookie HttpOnly/SameSite/Secure, origem configurada, expiração de token de notificação e escape de HTML no e-mail.

## O que não foi testado

Nenhum banco Neon estava configurado. Conexão TLS, SQL/DDL, sessão persistida, limitação de tentativas, concorrência real na constraint, criação/cancelamento no Postgres, execução real do Resend e deploy preview ainda precisam de uma homologação Neon/Netlify. Nenhum dado real ou sistema de produção foi acessado.
