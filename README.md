# Tourinho 🐂 — carteira de investimentos

Site para acompanhar carteiras de investimentos, com contas de clientes (e-mail, Google ou Facebook). Roda na Cloudflare Pages (publicado por uma automação do GitHub), com login e banco de dados no Supabase (plano gratuito).

## Importar do Status Invest

Em **Importar → Importar do Status Invest**, arraste o botão "Enviar para o Tourinho" para a barra de favoritos. Abra o Status Invest logado e clique no favorito: o script lê suas transações, proventos, renda fixa e patrimônio (com o seu login, no seu navegador) e envia para este site, que mostra um resumo antes de gravar. Pode repetir quando quiser: nada é duplicado.

## Modo local

Sem as secrets do Supabase, o site funciona em modo local: sem login, com os dados guardados só no navegador em que você usa. Para ter login e acessar de qualquer aparelho, configure o Supabase (abaixo) e restaure um backup feito em Configurações.

## O que tem

| Área | Funcionalidades |
|---|---|
| **Início** | Patrimônio total, valor aplicado, valorização, lucro total (valorização + proventos + vendas), proventos dos últimos 12 meses, composição por classe, evolução do patrimônio, maiores altas e baixas do dia, CDI do período |
| **Análise diária** | Onde você mais ganha e mais perde: resultado de cada ativo = valorização + lucro nas vendas + proventos recebidos (amortizações ficam de fora porque já reduzem o preço médio). Ativos "salvos pelos proventos", resultado de hoje em R$, resultado por categoria |
| **Clientes** (admin) | Lista de contas, como entraram, último acesso, situação (teste, ativo, bloqueado), prazo do teste e papel |
| **Carteira** | Posições agrupadas por classe (Ação, FII, ETF, BDR, Fiagro, Cripto…), preço médio, cotação, variação do dia, rentabilidade, proventos e yield on cost, % na classe e na carteira. Classe e preço manual editáveis |
| **Lançamentos** | Compras, vendas, desdobramentos, grupamentos e bonificações, com taxas e corretora. Filtros, edição e exclusão em lote |
| **Renda fixa** | CDB, LCI, LCA, Tesouro, debêntures etc. Prefixado, % do CDI, CDI + taxa, IPCA + taxa e Selic + taxa. Saldo bruto, IR regressivo e líquido estimados. Resgates e valor manual |
| **Proventos** | Dividendos, JCP, rendimentos e amortizações por mês, por ano e por ativo. Lançamento manual |
| **Importar B3** | Importa os extratos de **Negociação** e **Movimentação** baixados da Área do Investidor (Excel). Linhas repetidas são ignoradas |
| **Imposto de renda** | Apuração mensal (isenção de R$ 20 mil em ações, 15% e 20% para FII, compensação de prejuízo, DARF), bens e direitos em 31/12 pelo custo, rendimentos isentos e JCP |
| **Rebalancear** | Metas por classe e por ativo, e sugestão de como dividir um aporte |
| **Configurações** | Token de cotações, backup e restauração em JSON, sair |

### Sobre a "integração automática" com a B3
A API da Área do Investidor da B3 só é liberada para empresas que contratam a licença (é o que sites como o Status Invest pagam e repassam na assinatura). Uma pessoa física não consegue usá-la. Por isso o site importa os **arquivos Excel que você baixa na Área do Investidor** em 1 minuto: a cada mês, baixe os extratos e envie em *Importar B3*.

## Como publicar (uma vez só)

### 1. Supabase (login + banco)
1. Crie uma conta e um projeto em <https://supabase.com> (plano Free).
2. Em **SQL Editor → New query**, cole o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e clique em **Run**.
3. Em **Authentication → Sign In / Providers**, deixe **Allow new users to sign up** ligado (os clientes criam a própria conta) e, em **Email**, deixe **Confirm email** ligado.
4. Crie a sua conta pelo próprio site e depois, no SQL Editor, torne-se administrador:
   ```sql
   update public.profiles set role = 'admin', status = 'ativo' where email = 'seu-email@exemplo.com';
   ```
   Contas novas começam **em teste por 14 dias**. Na página **Clientes** você muda a situação para *Ativo* quando o cliente pagar, ou *Bloqueado*. Com o teste vencido o cliente ainda entra e baixa os próprios dados, mas o banco recusa gravações.
5. Em **Project Settings → API** (ou *Data API*), copie a **Project URL** e a chave **anon / publishable**.

#### Login com Google
1. Em <https://console.cloud.google.com> → **APIs e serviços → Tela de consentimento OAuth**: tipo *Externo*, nome do app, e-mail de suporte, links da política de privacidade e dos termos. Publique o app.
2. **Credenciais → Criar credenciais → ID do cliente OAuth → Aplicativo da Web**. Em *URIs de redirecionamento autorizados* coloque `https://<seu-projeto>.supabase.co/auth/v1/callback`.
3. No Supabase, **Authentication → Sign In / Providers → Google**: ligue e cole o *Client ID* e o *Client Secret*.

#### Login com Facebook
1. Em <https://developers.facebook.com> → **Meus apps → Criar app** → caso de uso *Autenticar e solicitar dados de usuários com o Login do Facebook*.
2. Em **Login do Facebook → Configurações**, coloque `https://<seu-projeto>.supabase.co/auth/v1/callback` em *URIs de redirecionamento do OAuth válidos*. Em **Casos de uso → Personalizar**, adicione a permissão **email**.
3. Em **Configurações do app → Básico**, preencha a URL da política de privacidade e a de exclusão de dados, e copie o *ID do app* e a *Chave secreta*. Mude o app para o modo **Ativo** (em desenvolvimento só você consegue entrar).
4. No Supabase, **Authentication → Sign In / Providers → Facebook**: ligue e cole o ID e a chave.

### 2. GitHub
1. No repositório: **Settings → Secrets and variables → Actions → New repository secret**, crie:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = chave anon/publishable
2. Hospedagem na **Cloudflare Pages** (grátis e funciona com o repositório privado):
   1. Crie uma conta em <https://dash.cloudflare.com/sign-up>.
   2. Copie o **Account ID** (aparece em *Workers & Pages*, na coluna da direita).
   3. Em **My Profile → API Tokens → Create Token → Create Custom Token**, dê a permissão **Account → Cloudflare Pages → Edit** e crie o token.
   4. No GitHub, crie as secrets `CLOUDFLARE_API_TOKEN` (o token) e `CLOUDFLARE_ACCOUNT_ID` (o Account ID).
   5. **Actions → Publicar o site → Run workflow**. A automação cria o projeto `tourinho` na Cloudflare e publica. O endereço aparece no log (algo como `https://tourinho.pages.dev`; se o nome estiver ocupado, crie a variável `CLOUDFLARE_PROJECT` com outro nome).
   6. Em **Settings → Secrets and variables → Actions → Variables**, crie `SITE_URL` com esse endereço (com `/` no fim) e `GITHUB_PAGES` = `off`.
   7. Os dados do modo local ficam no navegador e são separados por endereço: antes de trocar, baixe um backup em Configurações no endereço antigo e restaure no novo.
3. No Supabase, em **Authentication → URL Configuration**, coloque o endereço do site em **Site URL** e também em **Redirect URLs** (é para onde o Google, o Facebook e os e-mails de confirmação devolvem o usuário).

### 3. Cotações
Crie um token gratuito em <https://brapi.dev> e cole em **Configurações** no site.

## Atualizações automáticas
A automação do GitHub roda todo dia útil às 6h (Brasília): baixa CDI, Selic e IPCA do Banco Central e republica o site. As cotações são buscadas pelo navegador quando você abre o site (cache de 20 minutos).

## Desenvolvimento local
```bash
npm install
npm run dev            # sem .env roda em "modo local" (dados no navegador, sem login)
node scripts/fetch-indices.mjs   # opcional: baixa os índices para public/data
```
Para usar o Supabase localmente, crie um `.env.local` com `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.

## Limitações conhecidas
- Cálculo de renda fixa é estimativa (IPCA sem pró-rata, sem IOF, feriados aproximados quando os índices estão desatualizados). Para Tesouro Direto, você pode informar o valor atual.
- IR: só operações comuns; day trade e opções não são apurados.
- Grupamentos importados da B3 precisam ser lançados à mão (informando o fator).
- O gráfico de evolução se forma a partir do primeiro dia de uso (um registro por dia em que o site é aberto).
