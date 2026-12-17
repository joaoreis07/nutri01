# Neon — ambiente de homologação

Este guia prepara somente um banco vazio de homologação. Não use a URL do Supabase nem a conexão de produção.

## Recursos necessários

1. Criar um projeto Neon separado para homologação, no plano autorizado.
2. Guardar a string de conexão em um cofre/gerenciador de segredos; não inserir em `.env`, Git ou chat.
3. Usar a URL de conexão com TLS e pooler do Neon quando disponível. O driver limita cada instância da Function a uma conexão (`PG_POOL_MAX=1` por padrão).
4. A partir de uma sessão SQL conectada **ao banco de homologação**, revisar e aplicar `netlify/functions/schema-neon.sql`. O script cria tabelas e um registro de configuração de exemplo; não importa pacientes nem agenda real.
5. O usuário PostgreSQL da aplicação deve ter somente permissões necessárias para ler/inserir/alterar/apagar as tabelas da aplicação e gerir as tabelas de sessão. Não usar papel owner/superuser em runtime.

## Validação local

Configure `DATABASE_URL` apenas no ambiente local seguro ou no contexto de deploy de preview da Netlify. Em seguida, inicie a aplicação pela Netlify CLI para executar Functions e redirects; o Vite sozinho não serve `/api/*`.

Não execute `schema-neon.sql` até conferir visualmente que a sessão SQL aponta ao Neon de homologação. Nenhum script deste projeto deve ser aplicado ao Supabase nesta preparação.

## Observações

- O schema é compatível com os scripts versionados, mas ainda precisa ser reconciliado com o catálogo real de produção antes de qualquer migração de dados.
- A primeira configuração usa serviços ilustrativos herdados do setup versionado. Confirme valores e regras antes de usar o painel de homologação.
- Não há replicação nem escrita dual. Até a virada autorizada, o site em produção deve continuar com seu backend atual.
