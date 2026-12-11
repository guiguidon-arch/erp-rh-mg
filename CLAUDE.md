# ERP de Recursos Humanos — Especificação do Projeto

## Contexto
Sistema de RH para empresa brasileira com 11–50 funcionários. O responsável pelo projeto não é desenvolvedor profissional, mas está disposto a aprender — **explique as decisões técnicas em linguagem acessível e em português.**

## Stack (já decidida)
- **Frontend:** React + Vite, hospedado na Vercel (plano gratuito)
- **Backend/Banco/Auth/Storage:** Supabase (plano gratuito)
- **Idioma da interface:** Português (Brasil)
- Priorizar simplicidade de manutenção sobre sofisticação técnica

## Módulos da primeira versão (nesta ordem)

### 1. Cadastro de funcionários
- Dados pessoais (nome, CPF, RG, data de nascimento, endereço, contatos, dependentes)
- Dados contratuais (cargo, departamento, salário, data de admissão, tipo de contrato, jornada)
- Status (ativo, afastado, férias, desligado)
- Histórico de alterações (promoções, reajustes)

### 2. Gestão de documentos
- Upload de documentos por funcionário (contrato, RG/CPF, atestados, comprovantes)
- Organização por categoria e funcionário
- Armazenamento no Supabase Storage com controle de acesso
- Alerta de documentos vencidos/pendentes (ex.: ASO, CNH)

### 3. Geração de documentos para assinatura
- Modelos de documentos (contrato de trabalho, aditivo, advertência, aviso de férias)
  preenchidos automaticamente com dados do funcionário
- Geração de PDF
- **Integração com a API da Autentique** para envio para assinatura eletrônica
  (plano gratuito: até ~10–20 docs/mês; docs da API: https://docs.autentique.com.br)
- Sempre manter botão de "Baixar PDF" como alternativa manual (caso o limite
  gratuito estoure)

### 4. Importação de ponto
- **O ponto oficial é feito por empresa terceirizada certificada (Portaria 671/2021).
  Este sistema NÃO registra ponto — apenas importa e exibe relatórios.**
- Formato de exportação da empresa de ponto ainda não confirmado. Construir
  importador flexível: suportar AFD/AEJ (formatos padronizados da Portaria 671)
  e CSV/Excel genérico com mapeamento de colunas configurável
- Exibir por funcionário/período: horas trabalhadas, faltas, atrasos, horas extras

## Segurança e LGPD (obrigatório)
- Autenticação obrigatória (Supabase Auth), sem acesso público a nenhum dado
- Perfis de acesso: **Admin/RH** (tudo) e **Funcionário** (só os próprios dados) —
  o perfil de funcionário pode ficar para uma segunda fase
- Row Level Security (RLS) habilitado em TODAS as tabelas do Supabase desde o início
- Documentos no Storage com políticas de acesso restritas (nunca buckets públicos)
- Registrar log de quem acessou/alterou dados sensíveis

## Roadmap sugerido
1. Setup do projeto (Vite + React + Supabase) e autenticação
2. Modelo de dados + módulo de funcionários (CRUD completo)
3. Módulo de documentos (upload/organização)
4. Geração de PDFs a partir de modelos
5. Integração Autentique
6. Importador de ponto
7. Deploy na Vercel + testes com dados reais

## Convenções de trabalho
- Commits pequenos e frequentes, com mensagens em português
- Antes de cada módulo novo, explicar o plano em termos simples e confirmar
- Ao final de cada sessão, atualizar a seção "Status atual" abaixo

## Status atual
- [x] Item 1 do roadmap concluído: projeto Vite + React + TypeScript criado,
  cliente Supabase configurado (`src/lib/supabase.ts`), autenticação por
  e-mail/senha funcionando (`AuthContext`, tela de `Login`, `ProtectedRoute`),
  Git local inicializado com commit inicial. Testado no navegador: tentativa de
  login chega ao Supabase e retorna erro de credenciais corretamente (ainda não
  há usuários cadastrados no projeto Supabase).
- [x] Primeiro usuário Admin/RH criado no Supabase Auth (guilherme@mgemp.com) e
  login testado com sucesso pelo usuário
- [x] Item 2 do roadmap (parcial): módulo de funcionários completo — tabelas
  `obras`, `funcionarios`, `dependentes`, `historico_funcionario` (migrations em
  `supabase/migrations/0001_funcionarios.sql` e `0002_tipo_contrato.sql`), CRUD
  de obras e funcionários, filtro por obra e status, cadastro de dependentes,
  histórico automático de mudanças de função/salário/obra/status. Testado e
  aprovado pelo usuário no navegador.
- [x] Módulo de documentos (item 2 do roadmap): upload de documentos por
  funcionário com categoria e data de vencimento (aviso visual de
  vencido/vencendo em breve), armazenado no Supabase Storage (bucket privado
  `documentos-funcionarios`, RLS restrita a usuários autenticados). Migration em
  `supabase/migrations/0003_documentos.sql`. Testado e aprovado pelo usuário.
- [x] Histórico de alterações corrigido para também registrar mudança de tipo
  de contrato (bug encontrado pelo usuário em teste manual). Migration
  `0004_historico_tipo_contrato.sql`.
- [x] Logo da empresa (M&G Empreendimentos) adicionada em `public/logo.png`,
  aparece no cabeçalho (Layout) e na tela de login
- [x] Redesign visual: fundo de página distinto dos cartões de conteúdo, cores
  da marca (dourado) substituindo o roxo padrão do template Vite
- [x] Repositório GitHub conectado e código enviado:
  github.com/guiguidon-arch/erp-rh-mg (GitHub estava fora do ar em
  2026-08-06, voltou em 2026-08-07)
- [x] Deploy em produção na Vercel: **https://erp-rh-mg.vercel.app** — feito
  para o usuário coletar feedback de um funcionário antes de continuar o
  roadmap (adianta parte do item 7). Variáveis de ambiente
  (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) configuradas no painel da
  Vercel. Todo push para `main` no GitHub deve disparar redeploy automático.
- [x] Bug de login em produção resolvido (2026-08-11): o valor de
  `VITE_SUPABASE_ANON_KEY` salvo na Vercel estava corrompido — os primeiros 8
  caracteres corretos seguidos de sinais de "•" mascarados, provavelmente por
  copiar a chave de um texto que exibia o valor mascarado em vez do valor
  real. Corrigido copiando a chave direto do Supabase (Project Settings → API
  → botão de copiar), não do chat nem do painel da Vercel. Login testado e
  funcionando em produção.
- [x] Datas exibidas no formato dd/mm/aaaa em toda a tela de detalhes do
  funcionário (`src/lib/formatters.ts`)
- [x] Usuário enviou os 4 modelos de documento + uma ficha de registro
  admissional real preenchida (formato .xlsx, usada por 7 funcionários
  diferentes na mesma planilha — cada aba é um funcionário). Comparei os
  campos da ficha com o cadastro do ERP e faltavam vários: CTPS, PIS/PASEP,
  título de eleitor, CNH (número/categoria/órgão/UF/datas), dados bancários
  (banco/agência/conta/tipo), vale-transporte, escolaridade, local de
  nascimento, raça/cor, estado civil, sexo, nome da mãe/pai, dados do cônjuge
  (CPF/nascimento/trabalha/dependente IR), e nos dependentes: CPF e
  "dependente de IR". Todos adicionados ao cadastro (migration
  `0005_dados_admissionais.sql`). Ficou de fora, por decisão do usuário:
  horário de trabalho detalhado por dia da semana (mantido o campo simples
  "Jornada") e os campos de aposentadoria/imóvel-FGTS da ficha (raramente
  usados, específicos da Caixa Econômica).
- [x] Item 3 do roadmap concluído: geração automática de PDF (biblioteca
  `@react-pdf/renderer`, 100% client-side, sem backend) para os 4 documentos —
  Ficha de Registro, Contrato de Experiência, Ficha de EPI, e Contrato de
  Prestação de Serviços/Empreitada (duas versões: pessoa física, gerada do
  cadastro de funcionário com tipo "Empreita"/"PJ"; e pessoa jurídica, gerada
  do cadastro de Prestador/CNPJ — os dois casos acontecem na empresa).
  Templates em `src/pdf/`. Timbre completo (logo + linha no topo, dados da
  empresa + numeração "Página X de Y" no rodapé) repetido em todas as páginas
  de cada PDF, replicando os modelos profissionais que o usuário mandou
  (`MODELO - CT/Ficha ... .pdf` em Downloads). Dados fixos da empresa
  (CNPJ, CNAE, CREA, dados completos do sócio administrador, registro na
  JUCESP) centralizados em `src/lib/empresa.ts`.
- [x] Cadastro de EPIs entregues por funcionário (`epis_funcionario`,
  migration `0006`) e cadastro de Prestadores/CNPJ + Contratos de empreitada
  (`prestadores` e `contratos_prestador`, migration `0007`), com telas de
  CRUD completas.
- [x] Campos `nacionalidade` e `rg_orgao_emissor` adicionados ao funcionário
  (migration `0008`), exigidos pelo modelo novo de contrato.
- [x] Bug de posicionamento corrigido: elementos fixos (rodapé) no
  `@react-pdf/renderer` não funcionam com `position: 'absolute', bottom: N`
  — é preciso usar `top` calculado a partir da altura da página (A4 = 841pt).
  Documentado em `src/pdf/styles.ts`.
- [x] Migrations 0001-0008 confirmadas aplicadas no banco (usuário não tinha
  certeza do que já tinha rodado; verifiquei via consulta direta ao schema
  usando a anon key, sem precisar de acesso admin)
- [x] Sessão inválida (erro "JWT issued at future" que o usuário encontrou)
  agora é tratada automaticamente: `src/lib/supabase.ts` intercepta respostas
  401 com mensagem de JWT, desloga o usuário sozinho e `Login.tsx` mostra
  "Sua sessão expirou. Faça login novamente." em vez do erro técnico cru.
- [ ] Sugerido ao usuário: criar um usuário Supabase Auth separado para o
  funcionário que vai testar (em vez de compartilhar a própria senha)
- [x] Item 5 do roadmap concluído (código pronto, falta configuração do
  usuário): Integração com a Autentique para envio de documentos gerados para
  assinatura eletrônica. Como o token da API da Autentique é uma credencial
  privada (diferente da anon key do Supabase, não pode ficar exposta no
  bundle do site), a integração passa por duas Vercel Functions
  (`api/autentique-enviar.ts` e `api/autentique-status.ts`) que guardam o
  token no servidor (env var `AUTENTIQUE_API_TOKEN`, sem prefixo `VITE_`).
  Botão "Enviar p/ assinatura" ao lado de cada "Baixar PDF" (mantido como
  alternativa manual, conforme o CLAUDE.md original pede) nas páginas de
  funcionário e de prestador. Histórico de envios em nova tabela
  `envios_assinatura` (migration `0009_envios_assinatura.sql`), com botão
  "Verificar status" que consulta a Autentique sob demanda (sem webhook).
  Signatários: funcionário/prestador + Guilherme (representante da empresa,
  e-mail fixo em `src/lib/empresa.ts`), exceto na Ficha de EPI (só o
  funcionário assina). Testemunhas não entram no fluxo digital por enquanto.
  **Pendente do usuário**: criar conta na Autentique, gerar API key, e
  configurar `AUTENTIQUE_API_TOKEN` nas variáveis de ambiente da Vercel — não
  testado de ponta a ponta ainda (não tenho a chave real).
- [x] Envio do link de assinatura por WhatsApp (pedido do usuário): a
  Autentique aceita signatário por telefone (`phone` no formato +55... com
  `delivery_method: DELIVERY_METHOD_WHATSAPP`). Seletor na página do
  funcionário escolhe E-mail ou WhatsApp para o colaborador (padrão:
  WhatsApp quando há telefone válido no cadastro); o representante da
  empresa sempre assina por e-mail. Conversão de telefone livre para formato
  internacional em `telefoneParaWhatsapp()` (`src/lib/autentique.ts`).
  Token da Autentique confirmado funcionando em produção (testado via
  chamada à function com ID falso — a Autentique respondeu, provando que o
  token está configurado corretamente na Vercel).
- [x] Repasse dos tipos de contratação com o usuário (migration
  `0010_tipos_contrato_enxutos.sql`): tipos agora são só CLT, Estágio,
  Diarista e Empreita. "Temporário" foi absorvido por "Diarista" (dados
  convertidos na migration). "PJ" foi removido de funcionários — pessoa
  jurídica é sempre cadastrada em Prestadores (funcionários que estavam como
  PJ tiveram o tipo zerado; recadastrar como prestador se necessário).
  "Ficha de Registro" renomeada para "Ficha de Cadastro de Empregado" em
  toda a interface (valor interno `ficha_registro` mantido no banco).
  Documentos por tipo: CLT e Diarista = ficha de cadastro + contrato de
  experiência + ficha de EPI; Estágio = SÓ ficha de cadastro (contrato vem
  da instituição de ensino, e sem ficha de EPI por decisão do usuário);
  Empreita = ficha de cadastro + contrato de prestação de serviços (PF) +
  ficha de EPI. Trava de jornada "Não se aplica" agora só para Empreita.
- [x] Arquivamento automático dos PDFs assinados (migration
  `0011_arquivo_assinado.sql`): ao clicar "Verificar status" e o documento
  estar assinado, o sistema baixa o PDF assinado da Autentique (via
  `api/autentique-status.ts` com `incluirArquivo`), salva no bucket
  `documentos-funcionarios` (funcionário: também aparece na seção Documentos
  como "(assinado)"; prestador: caminho guardado em
  `envios_assinatura.storage_path_assinado`). "Baixar assinado" prefere a
  cópia arquivada no sistema.
- [x] Integração opcional com SharePoint Online (`api/sharepoint-upload.ts`,
  via Microsoft Graph com client credentials): quando configurada, toda
  cópia assinada arquivada também sobe para uma pasta do SharePoint da
  empresa. Variáveis na Vercel: `SHAREPOINT_TENANT_ID`,
  `SHAREPOINT_CLIENT_ID`, `SHAREPOINT_CLIENT_SECRET`, `SHAREPOINT_SITE_URL`
  (ex.: https://mgemp.sharepoint.com/sites/NomeDoSite) e opcional
  `SHAREPOINT_PASTA` (padrão "ERP RH"). Sem as variáveis, a integração fica
  dormente (endpoint responde `configurado: false` e o app segue normal).
  Requer registro de aplicativo no Microsoft Entra (Azure) com permissão de
  aplicação Sites.ReadWrite.All + consentimento de admin — o usuário ainda
  vai fazer essa configuração.
- [x] Projeto Supabase foi pausado automaticamente por inatividade (plano
  gratuito pausa após ~7 dias sem uso) e o site em produção ficou fora do ar.
  Restaurado pelo usuário em 2026-12-07 pelo painel ("Restore project"); dados
  preservados. Para não repetir: workflow do GitHub Actions
  `.github/workflows/supabase-keepalive.yml` consulta o banco a cada 3 dias
  (também pode ser rodado manualmente na aba Actions). Precisa dos secrets
  `SUPABASE_URL` e `SUPABASE_ANON_KEY` no repositório do GitHub. A chave do
  projeto agora é do formato novo `sb_publishable_...` (funciona com o
  supabase-js atual) e vai só no header `apikey`. Atenção: a URL no `.env`
  deve ser só o endereço base, sem `/rest/v1/` no final.
- [x] Corrigido 404 em produção ao abrir link direto ou dar F5 em rotas como
  `/funcionarios` (a Vercel não sabia que é um app de página única):
  `vercel.json` redireciona tudo, exceto `/api/*`, para `index.html`.
- [x] Liberação para outras pessoas do RH/escritório (decisão do usuário em
  2026-12-07: por enquanto SÓ RH/escritório, que veem tudo; funcionários NÃO
  devem receber login até existir o perfil "Funcionário" com RLS restrita).
  Usuários são criados manualmente no Supabase (Authentication → Users → Add
  user, com Auto Confirm). Nova tela `/trocar-senha` (`src/pages/TrocarSenha.tsx`,
  link no cabeçalho) para a pessoa trocar a senha provisória.
- [x] **Falha de segurança corrigida (2026-12-07)**: as funções em `api/`
  (Autentique e SharePoint) aceitavam chamadas de qualquer pessoa na
  internet, sem login. Agora todas passam por `exigirUsuarioLogado()`
  (`api/_auth.ts`), que valida o token da sessão do Supabase enviado pelo
  app no cabeçalho `Authorization` (`chamarApi()` em `src/lib/autentique.ts`).
  Chamada sem login → HTTP 401 (verificado em produção). Toda função nova em
  `api/` DEVE chamar `exigirUsuarioLogado` logo no início.
- [x] SharePoint: envio agora organizado em subpastas
  (`ERP RH/Funcionários/<nome>/` e `ERP RH/Prestadores/<razão social>/`;
  o SharePoint cria as pastas sozinho). `POST /api/sharepoint-upload` com
  `{ "teste": true }` só testa a conexão (login Microsoft + acesso ao site),
  sem gravar arquivo. Sem as variáveis, responde `configurado: false` e
  lista quais estão `faltando`. Destino preferido: `SHAREPOINT_PASTA_URL` =
  endereço da pasta copiado da barra do navegador (resolvido pelo Graph via
  `/shares/u!<base64url>/driveItem`); os arquivos vão direto para dentro
  dela. O jeito antigo (`SHAREPOINT_SITE_URL` + `SHAREPOINT_PASTA`) continua
  aceito. Destino escolhido pelo usuário: a BIBLIOTECA de documentos "05
  Recursos Humanos" do site `/sites/megempreendimentos.gestaodocumental`
  (não é uma pasta — por isso o endereço precisa do `/sites/...`; o código
  aceita o endereço com `/Forms/AllItems.aspx` e tem fallback que procura a
  biblioteca entre os drives do site). App "ERP RH M&G" registrado no Entra
  com Sites.ReadWrite.All + consentimento de admin; as 4 variáveis
  `SHAREPOINT_*` configuradas na Vercel. Teste de conexão OK em produção em
  2026-12-07. O client secret do Entra vence em 24 meses (~dez/2028).
- [x] Convites por e-mail (Supabase → Authentication → Users → Invite user)
  e "Esqueci minha senha" na tela de login: `src/lib/supabase.ts` lê o
  `#type=invite|recovery` do link ANTES de criar o cliente (o supabase-js
  apaga o hash) e marca `DEFINIR_SENHA_KEY`; `ProtectedRoute` obriga a ir para
  `/trocar-senha` ("Defina sua senha") até criar a senha. Link
  expirado/inválido (`#error=...`) mostra aviso em português no login.
  Requer no Supabase → Authentication → URL Configuration: Site URL =
  https://erp-rh-mg.vercel.app e Redirect URLs com
  https://erp-rh-mg.vercel.app/** e http://localhost:5173/** (o padrão era
  localhost, o que fazia o convite abrir "localhost" e falhar).
- [x] Chave PIX no cadastro do funcionário (migration `0012_pix.sql`):
  `pix_tipo` (telefone/cpf/email/aleatoria/agencia_conta) + `pix_chave`. Com
  "Agência e conta", a chave fica travada (não é gravada) e agência + conta
  passam a ser obrigatórias (no formulário e por constraint no banco).
  Ainda NÃO incluída nos PDFs (ficha de cadastro segue o modelo do usuário).
  Regra: publicar código que usa coluna nova só DEPOIS de rodar a migration
  no Supabase — senão o formulário de funcionário quebra ao salvar.
- [x] Primeiro uso real da Autentique (colaboradora Thiara, 2026-12-07).
  Descobertas: (1) a conta dona do token (guilherme@mgemp.com) aparece em
  TODO documento como criadora, com `action = null` — `api/autentique-status.ts`
  agora só considera assinaturas com ação (antes, nenhum documento chegaria a
  "assinado"); (2) como o representante da empresa é o MESMO e-mail da conta
  Autentique, ele NÃO recebe e-mail/WhatsApp — precisa assinar pelo painel da
  Autentique (documentos pendentes). A resposta do status agora inclui a
  lista `assinaturas` (quem já assinou). Status é verificado automaticamente
  ao abrir a página do funcionário/prestador (documentos pendentes), além do
  botão "Verificar status".
- [x] Automação total das assinaturas (2026-12-07): todo o processo (consultar
  Autentique → arquivar PDF no Storage + seção Documentos → cópia no
  SharePoint) agora roda NO SERVIDOR (`api/_sincronizar.ts`, com a chave
  `SUPABASE_SERVICE_ROLE_KEY`), pelo endpoint `api/autentique-sincronizar.ts`.
  Ele é chamado por: (1) webhook da Autentique
  (`https://erp-rh-mg.vercel.app/api/autentique-sincronizar?chave=<CRON_SECRET>`;
  o corpo do webhook é ignorado, o servidor sempre reconsulta a Autentique);
  (2) cron diário da Vercel (`vercel.json`, 11:00 UTC = 08:00 Brasília, envia
  `Bearer CRON_SECRET`); (3) o app, ao abrir a página ou clicar "Verificar
  status" (usuário logado). Arquivamento é idempotente (update condicional em
  `storage_path_assinado is null`). Lógica compartilhada em `api/_autentique.ts`
  e `api/_sharepoint.ts`. Variáveis novas na Vercel: `SUPABASE_SERVICE_ROLE_KEY`
  e `CRON_SECRET`. Testado em produção com os documentos da Thiara (OK).
  Pastas no SharePoint: `Funcionários/<Obra>/<Nome>` (sem obra vinculada,
  ex.: escritório/ADM → `Funcionários/<Nome>`) e `Prestadores/<Razão social>`;
  a obra usada é a atual do funcionário no momento do arquivamento. Uma
  obra cujo nome começa com "Escritório" (pessoal ADM) conta como SEM obra:
  pasta direta `Funcionários/<Nome>` e Ficha de EPI travada.
- [x] Visual (2026-12-07): botões em 3 níveis (padrão/`.primary`/`.danger`,
  mais `.icon-btn` para ações em listas), ícones `lucide-react`, campo de
  arquivo `CampoArquivo` (arrastar ou escolher), selos coloridos
  (`.badge.ok/aviso/perigo/info/marca`). Ficha do funcionário com cabeçalho
  (iniciais, função, obra, contatos) e abas guardadas na URL (`?aba=`).
  Próximas ideias de visual: lista de funcionários com busca/filtros, tela
  inicial com resumo, ficha do prestador no mesmo padrão, formulários.
  Documentos anexados manualmente (RG, CPF, comprovantes...) também vão
  para a pasta do colaborador no SharePoint, como "<Categoria> - <arquivo>":
  o app chama `api/sharepoint-documento.ts` logo após anexar (o servidor
  baixa do Storage com a service key, sem limite de tamanho do navegador).
  Com a chave CRON_SECRET e `{ "todos": true }` reenvia todos os anexos
  manuais (usado uma vez em 2026-12-07 para os 3 que já existiam). Excluir
  um documento no ERP NÃO apaga a cópia do SharePoint (fica como arquivo).
  Botão "Excluir envio" no histórico de assinaturas (só para envios ainda sem
  PDF assinado arquivado; não apaga nada na Autentique).
- [x] Pacote "especialista de RH" (2026-12-07, migration
  `0013_prazos_desligamento_auditoria.sql`):
  - **Experiência** (CLT/Diarista): 45 dias + prorrogação de 45 (cálculos em
    `src/lib/prazos.ts`). Botões Prorrogar / Efetivar / Encerrar ao fim. Passou
    dos 45 sem decisão → alerta "confirmar efetivação"; passou de 90 → efetivado
    automático (sem alerta, para não poluir cadastros antigos).
  - **Férias**: tabela `ferias_funcionario` (data_inicio vazia = período antigo
    quitado sem data). Períodos aquisitivo/concessivo calculados da admissão;
    alerta 60 dias antes do limite e quando vence (dobra, art. 137). Vários
    vencidos viram UM alerta, com botão "Marcar N períodos como quitados" (para
    cadastros antigos). A contabilidade continua calculando/pagando — é só aviso.
  - **Checklist de admissão** (aba "Admissão"): calculado do que já existe
    (assinaturas Autentique OU via em papel anexada na categoria, RG/CPF,
    comprovante, ASO, CTPS/PIS, banco/PIX, envio à contabilidade). Selo
    "Admissão X/Y" só para admitidos nos últimos 180 dias.
  - **Desligamento** (aba "Contrato e férias"): tipo, aviso prévio, último dia;
    prazo de pagamento = último dia + 10 (art. 477 §6º) com alerta no Início;
    checklist verbas pagas / ASO demissional / EPIs devolvidos (aba EPIs ganhou
    botão de devolução por item) / envio à contabilidade. Muda status para
    desligado e grava histórico. "Cancelar desligamento" volta para ativo.
  - **E-mail para a contabilidade** (`api/contabilidade-enviar.ts`): prévia
    (destinatários, corpo, anexos) e envio via Microsoft Graph `sendMail` com o
    mesmo app do Entra. Anexa os documentos do ERP até ~2,8 MB (limite do
    Graph); o resto fica citado como "está no SharePoint". Requer permissão de
    aplicativo **Mail.Send** + consentimento de admin e as variáveis
    `EMAIL_REMETENTE`, `EMAIL_CONTABILIDADE` (vírgulas) e opcional `EMAIL_COPIA`.
    Grava `enviado_contabilidade_em` / `desligamento_enviado_contabilidade_em`.
  - **Auditoria** (tabela `auditoria`, tela `/auditoria`): triggers gravam
    inclusões/alterações (só campos que mudaram)/exclusões das tabelas
    sensíveis; o app grava aberturas de ficha, downloads e PDFs gerados
    (`src/lib/auditoria.ts`). Sem update/delete para ninguém do app. Ações do
    servidor aparecem como "Sistema".
  - **Backup semanal** (`api/backup.ts`, cron domingo 09:00 UTC): exporta
    todas as tabelas em JSON para `Backups/` no SharePoint. Botão "Fazer backup
    agora" na tela de Auditoria. Arquivos (PDFs/fotos) não entram.
  - **Validações** (`src/lib/validacoes.ts`): CPF/PIS (dígito verificador),
    CPF do cônjuge e dependente, e-mail, campos obrigatórios por tipo de
    contrato, idade mínima; CPF duplicado mostra link para o cadastro existente.
  - **Desempenho**: telas carregadas sob demanda (`React.lazy`) e gerador de
    PDF só baixado ao gerar (`src/pdf/modelos.ts` + `gerarBlobPdf((m) => ...)`).
    Abertura do sistema caiu de ~1,8 MB para ~460 KB.
  - **Tela branca**: `ErrorBoundary` mostra mensagem + "Recarregar"; erro de
    arquivo antigo após publicação recarrega sozinho uma vez (`vite:preloadError`).
- [x] Diarista (decisão do usuário, 2026-12-07): começa com contrato de
  experiência (45 + 45). Ao fim, o painel de experiência oferece duas opções:
  "Efetivar (CLT)" ou "Passar para empreita" (muda `tipo_contrato` para
  Empreita, jornada "Não se aplica", grava histórico, e libera o Contrato de
  Prestação de Serviços PF). Aviso na tela sobre o risco de vínculo CLT se a
  rotina não mudar (usuário foi alertado; pedreiros costumam preferir empreita).
- [ ] Próximo: item 6 do roadmap (importador de ponto) — aguardando o usuário
  conseguir um arquivo de exemplo com a empresa de ponto (AFD/AEJ ou planilha
  do mês); o exemplo .xlsx citado antes não está mais em Downloads
- [x] Correções pedidas pelo RH (2026-12-10):
  - Anexo com acento/símbolos no nome dava "Invalid key" (Supabase Storage só
    aceita ASCII no caminho): caminho agora usa `nomeSeguroParaStorage()`
    (`src/lib/documentos.ts`); o nome original fica em `nome_arquivo`. Erros de
    anexo e de assinatura aparecem na própria seção (não usam `setError`, que
    troca a página toda).
  - CAs da lista padrão de EPIs atualizados (`src/lib/episPadrao.ts`). Na aba
    EPIs, "Escolher da lista padrão" deixa marcar só o que foi entregue; o CA
    de um EPI já cadastrado é editável (clique no número). EPIs antigos no
    banco continuam com os CAs que tinham.
  - Ficha de EPI (PDF) com coluna "Recebido" e caixa para ticar cada item.
  - Autentique: recusa por limite do plano vira mensagem clara sugerindo
    "Baixar PDF" + assinatura em papel (anexar na categoria certa conta no
    checklist de admissão).
- [x] Aba **Pagamentos** (2026-12-11, migration `0014_pagamentos.sql`), substitui a
  planilha semanal "PAGAMENTOS dd-mm-aaaa.xlsx" (uma seção por obra, detalhes
  escondidos em comentários). Decisões do usuário: recibos em papel com opção
  de Autentique por pessoa; quem não tem cadastro entra por "Cadastro rápido"
  (nome, CPF, função, obra, PIX, diária); salário de mensalista é digitado
  toda vez (vem da contabilidade); resumo semanal de HE/bônus/feriados/sábados/
  domingos para a contabilidade (risco de "pagamento por fora" foi explicado).
  - Tabelas: `folhas_pagamento` (semana aberta/fechada), `pagamentos_folha`
    (uma linha por pessoa, com CÓPIA dos dados de pagamento; funcionário ou
    "outro" — marmitaria/fornecedor), `itens_pagamento` (proventos/descontos =
    quantidade × valor unitário, coluna `valor` gerada), `emprestimos_funcionario`
    + view `emprestimos_saldo` (saldo = total − descontos lançados).
    Funcionário ganhou `valor_diaria`, `valor_hora_extra`, `valor_bonus_dia`,
    `valor_vt_dia` e `pagamento_favorecido`.
  - Semana fechada é travada por trigger no banco (`bloquear_folha_fechada`);
    só o anexo do recibo assinado pode mudar. Reabrir é permitido (auditado).
  - Categorias e cálculos em `src/lib/pagamentos.ts` (inclui valor por extenso
    e a planilha CSV para Excel). PDFs em `src/pdf/Pagamentos.tsx`: relação
    (paisagem, por obra, detalhamento visível), recibos (2 por A4, com linha de
    corte) e resumo para a contabilidade.
  - Recibo pela Autentique: só com a semana fechada; `envios_assinatura` ganhou
    tipo `recibo_pagamento`, `pagamento_id` e `titulo`. Ao assinar, o servidor
    arquiva na ficha (categoria `recibo_pagamento`) e marca a linha da semana.
    Via em papel: "Anexar recibo assinado" (vai para Documentos + SharePoint).
  - Testado no navegador com dados simulados (sem login); falta o teste real
    depois de rodar a migration.
