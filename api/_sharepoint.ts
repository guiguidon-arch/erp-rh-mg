// Ajudante (não é endpoint): envio de arquivos ao SharePoint via Microsoft Graph.

async function obterToken(tenantId: string, clientId: string, clientSecret: string): Promise<string> {
  const resposta = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    }),
  })

  const dados = (await resposta.json()) as { access_token?: string; error_description?: string }
  if (!resposta.ok || !dados.access_token) {
    throw new Error(`Falha ao autenticar na Microsoft: ${dados.error_description ?? 'verifique TENANT_ID, CLIENT_ID e CLIENT_SECRET'}`)
  }
  return dados.access_token
}

// Remove caracteres que o SharePoint não aceita em nomes de arquivo/pasta
function sanitizarNome(nome: string): string {
  return nome
    .replace(/["*:<>?/\\|#%~&{}]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 150)
}

interface Destino {
  /** Caminho no Graph até a pasta onde os arquivos serão gravados */
  base: string
  descricao: string
  webUrl: string | null
}

/**
 * Descobre a pasta a partir do endereço copiado do navegador. O Graph aceita
 * qualquer link de arquivo/pasta do SharePoint no formato "u!" + base64url.
 */
/**
 * Endereços copiados da barra do navegador com a pasta aberta costumam vir
 * assim: .../Forms/AllItems.aspx?id=%2Fsites%2FSite%2FDocumentos%2FPasta&viewid=...
 * O caminho real da pasta está no parâmetro "id"; montamos o endereço direto.
 */
function normalizarEnderecoPasta(endereco: string): string {
  const texto = endereco.trim()
  try {
    const url = new URL(texto)
    const id = url.searchParams.get('id') || url.searchParams.get('RootFolder')
    if (id && id.startsWith('/')) {
      return `${url.origin}${id.split('/').map(encodeURIComponent).join('/')}`
    }
    return `${url.origin}${url.pathname.replace(/\/Forms\/[^/]+\.aspx$/i, '').replace(/\/+$/, '')}`
  } catch {
    return texto
  }
}

async function resolverPasta(enderecoOriginal: string, token: string): Promise<Destino> {
  const endereco = normalizarEnderecoPasta(enderecoOriginal)
  const codificado = 'u!' + Buffer.from(endereco).toString('base64url')
  const resposta = await fetch(
    `https://graph.microsoft.com/v1.0/shares/${codificado}/driveItem?$select=id,name,webUrl,folder,parentReference`,
    { headers: { Authorization: `Bearer ${token}` } }
  )
  const item = (await resposta.json()) as {
    id?: string
    name?: string
    webUrl?: string
    folder?: unknown
    parentReference?: { driveId?: string }
    error?: { message: string }
  }
  if (!resposta.ok || !item.id || !item.parentReference?.driveId) {
    // Pode ser a raiz de uma biblioteca de documentos: procura entre as
    // bibliotecas do site uma cujo endereço seja exatamente este
    const biblioteca = await resolverBiblioteca(endereco, token)
    if (biblioteca) return biblioteca
    throw new Error(
      `Pasta do SharePoint não encontrada ou sem permissão (${endereco}): ${item.error?.message ?? 'verifique SHAREPOINT_PASTA_URL e a permissão do aplicativo'}`
    )
  }
  if (!item.folder) {
    throw new Error(`O endereço em SHAREPOINT_PASTA_URL aponta para um arquivo ("${item.name}"), não para uma pasta.`)
  }
  return {
    base: `drives/${item.parentReference.driveId}/items/${item.id}`,
    descricao: `pasta "${item.name}"`,
    webUrl: item.webUrl ?? null,
  }
}

/**
 * Para endereços de biblioteca (ex.: .../sites/Site/05%20Recursos%20Humanos):
 * acha o site pelo trecho "/sites/<nome>" e compara com as bibliotecas dele.
 */
async function resolverBiblioteca(endereco: string, token: string): Promise<Destino | null> {
  try {
    const url = new URL(endereco)
    const site = url.pathname.match(/^\/(sites|teams)\/[^/]+/i)?.[0] ?? ''
    const respostaSite = await fetch(`https://graph.microsoft.com/v1.0/sites/${url.hostname}:${site || '/'}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const dadosSite = (await respostaSite.json()) as { id?: string }
    if (!respostaSite.ok || !dadosSite.id) return null

    const respostaDrives = await fetch(`https://graph.microsoft.com/v1.0/sites/${dadosSite.id}/drives?$select=id,name,webUrl`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const dadosDrives = (await respostaDrives.json()) as { value?: Array<{ id: string; name: string; webUrl: string }> }
    const normalizar = (u: string) => decodeURIComponent(u).replace(/\/+$/, '').toLowerCase()
    const alvo = normalizar(endereco)
    const drive = dadosDrives.value?.find((d) => normalizar(d.webUrl) === alvo)
    if (!drive) return null

    return { base: `drives/${drive.id}/root`, descricao: `biblioteca "${drive.name}"`, webUrl: drive.webUrl }
  } catch {
    return null
  }
}

/** Forma antiga: endereço de um site → biblioteca "Documentos" do site */
async function resolverSite(siteUrl: string, token: string): Promise<Destino> {
  const url = new URL(siteUrl)
  const caminhoSite = url.pathname.replace(/\/+$/, '')
  const resposta = await fetch(`https://graph.microsoft.com/v1.0/sites/${url.hostname}:${caminhoSite}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const site = (await resposta.json()) as { id?: string; displayName?: string; webUrl?: string; error?: { message: string } }
  if (!resposta.ok || !site.id) {
    throw new Error(
      `Site do SharePoint não encontrado ou sem permissão (${siteUrl}): ${site.error?.message ?? 'verifique SHAREPOINT_SITE_URL e a permissão do aplicativo'}`
    )
  }
  return { base: `sites/${site.id}/drive/root`, descricao: `site "${site.displayName}"`, webUrl: site.webUrl ?? null }
}

interface ConfigSharePoint {
  tenantId: string
  clientId: string
  clientSecret: string
  pastaUrl?: string
  siteUrl?: string
  pasta: string
}

/** Lê as variáveis SHAREPOINT_*. Retorna a lista do que falta quando incompleto. */
export function lerConfigSharePoint(): { config: ConfigSharePoint | null; faltando: string[] } {
  const tenantId = process.env.SHAREPOINT_TENANT_ID
  const clientId = process.env.SHAREPOINT_CLIENT_ID
  const clientSecret = process.env.SHAREPOINT_CLIENT_SECRET
  // Duas formas de dizer onde salvar:
  //  - SHAREPOINT_PASTA_URL: endereço de uma pasta/biblioteca, copiado da barra do navegador
  //    (preferido — os arquivos vão direto para dentro dela)
  //  - SHAREPOINT_SITE_URL: endereço de um site; os arquivos vão para a
  //    biblioteca "Documentos" do site, dentro da pasta SHAREPOINT_PASTA
  const pastaUrl = process.env.SHAREPOINT_PASTA_URL
  const siteUrl = process.env.SHAREPOINT_SITE_URL
  const pasta = process.env.SHAREPOINT_PASTA || (pastaUrl ? '' : 'ERP RH')

  const faltando = [
    !tenantId && 'SHAREPOINT_TENANT_ID',
    !clientId && 'SHAREPOINT_CLIENT_ID',
    !clientSecret && 'SHAREPOINT_CLIENT_SECRET',
    !pastaUrl && !siteUrl && 'SHAREPOINT_PASTA_URL',
  ].filter((x): x is string => Boolean(x))

  if (faltando.length > 0) return { config: null, faltando }
  return { config: { tenantId: tenantId!, clientId: clientId!, clientSecret: clientSecret!, pastaUrl, siteUrl, pasta }, faltando }
}

/**
 * Token da Microsoft com o mesmo aplicativo do Entra (usado também para enviar
 * e-mail pelo Graph, que precisa da permissão Mail.Send).
 */
export async function tokenMicrosoft(): Promise<string | null> {
  const tenantId = process.env.SHAREPOINT_TENANT_ID
  const clientId = process.env.SHAREPOINT_CLIENT_ID
  const clientSecret = process.env.SHAREPOINT_CLIENT_SECRET
  if (!tenantId || !clientId || !clientSecret) return null
  return obterToken(tenantId, clientId, clientSecret)
}

async function conectar(config: ConfigSharePoint) {
  const token = await obterToken(config.tenantId, config.clientId, config.clientSecret)
  const destino = config.pastaUrl ? await resolverPasta(config.pastaUrl, token) : await resolverSite(config.siteUrl!, token)
  return { token, destino }
}

/** Só testa a conexão (login na Microsoft + acesso ao destino), sem gravar arquivo. */
export async function testarSharePoint(config: ConfigSharePoint) {
  const { destino } = await conectar(config)
  return { destino: destino.descricao, webUrl: destino.webUrl, subpasta: config.pasta || null }
}

/**
 * Pasta do funcionário no SharePoint: Funcionários/<Obra>/<Nome>, ou
 * Funcionários/<Nome> quando não está alocado em obra (escritório/ADM).
 */
export function subpastasFuncionario(nome: string, obra: string | null | undefined): string[] {
  const obraLimpa = obra?.trim()
  const usarPastaDaObra = obraLimpa && !obraEhEscritorio(obraLimpa)
  return ['Funcionários', ...(usarPastaDaObra ? [obraLimpa] : []), nome]
}

/** A "obra" Escritório agrupa o pessoal administrativo — conta como sem obra. */
function obraEhEscritorio(nome: string): boolean {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
    .startsWith('escritorio')
}

/**
 * Grava um arquivo no SharePoint. `conteudo` pode ser texto em base64 ou os
 * bytes do arquivo. Retorna { configurado: false } quando a integração não
 * está configurada (as variáveis são opcionais).
 */
export async function enviarArquivoSharePoint(
  nomeArquivo: string,
  conteudo: string | Buffer,
  subpastas: string[] = [],
  tipoConteudo = 'application/pdf'
): Promise<{ configurado: boolean; webUrl: string | null }> {
  const { config } = lerConfigSharePoint()
  if (!config) return { configurado: false, webUrl: null }

  const { token, destino } = await conectar(config)
  const partes = [config.pasta, ...subpastas, nomeArquivo].map(sanitizarNome).filter(Boolean)
  const caminhoArquivo = partes.map(encodeURIComponent).join('/')

  // O SharePoint cria automaticamente as pastas que ainda não existirem
  const respostaUpload = await fetch(`https://graph.microsoft.com/v1.0/${destino.base}:/${caminhoArquivo}:/content`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': tipoConteudo },
    body: new Uint8Array(typeof conteudo === 'string' ? Buffer.from(conteudo, 'base64') : conteudo),
  })

  const item = (await respostaUpload.json()) as { webUrl?: string; error?: { message: string } }
  if (!respostaUpload.ok) {
    throw new Error(item.error?.message ?? 'Falha ao enviar arquivo para o SharePoint.')
  }
  return { configurado: true, webUrl: item.webUrl ?? null }
}
