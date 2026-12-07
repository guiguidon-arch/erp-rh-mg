import { exigirUsuarioLogado } from './_auth.js'

interface RequestBody {
  nomeArquivo?: string
  pdfBase64?: string
  /** Subpastas dentro da pasta principal, ex.: ["Funcionários", "João da Silva"] */
  subpastas?: string[]
  /** Só testa a conexão (login na Microsoft + acesso ao site), sem enviar arquivo */
  teste?: boolean
}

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

export default async function handler(
  req: { method?: string; body: RequestBody; headers?: Record<string, string | string[] | undefined> },
  res: any
) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido.' })
    return
  }

  if (!(await exigirUsuarioLogado(req, res))) return

  const tenantId = process.env.SHAREPOINT_TENANT_ID
  const clientId = process.env.SHAREPOINT_CLIENT_ID
  const clientSecret = process.env.SHAREPOINT_CLIENT_SECRET
  // Duas formas de dizer onde salvar:
  //  - SHAREPOINT_PASTA_URL: endereço de uma pasta, copiado da barra do navegador
  //    (preferido — os arquivos vão direto para dentro dela)
  //  - SHAREPOINT_SITE_URL: endereço de um site; os arquivos vão para a
  //    biblioteca "Documentos" do site, dentro da pasta SHAREPOINT_PASTA
  const pastaUrl = process.env.SHAREPOINT_PASTA_URL
  const siteUrl = process.env.SHAREPOINT_SITE_URL
  const pasta = process.env.SHAREPOINT_PASTA || (pastaUrl ? '' : 'ERP RH')

  // Integração opcional: sem as variáveis configuradas, avisa o app para seguir sem SharePoint
  if (!tenantId || !clientId || !clientSecret || (!pastaUrl && !siteUrl)) {
    const faltando = [
      !tenantId && 'SHAREPOINT_TENANT_ID',
      !clientId && 'SHAREPOINT_CLIENT_ID',
      !clientSecret && 'SHAREPOINT_CLIENT_SECRET',
      !pastaUrl && !siteUrl && 'SHAREPOINT_PASTA_URL',
    ].filter(Boolean)
    res.status(200).json({ configurado: false, faltando })
    return
  }

  const { nomeArquivo, pdfBase64, subpastas, teste } = req.body ?? {}
  if (!teste && (!nomeArquivo || !pdfBase64)) {
    res.status(400).json({ error: 'nomeArquivo e pdfBase64 são obrigatórios.' })
    return
  }

  try {
    const token = await obterToken(tenantId, clientId, clientSecret)
    const destino = pastaUrl ? await resolverPasta(pastaUrl, token) : await resolverSite(siteUrl!, token)

    if (teste) {
      res.status(200).json({
        configurado: true,
        teste: 'ok',
        destino: destino.descricao,
        webUrl: destino.webUrl,
        subpasta: pasta || null,
      })
      return
    }

    const partes = [pasta, ...(subpastas ?? []), nomeArquivo!].map(sanitizarNome).filter(Boolean)
    const caminhoArquivo = partes.map(encodeURIComponent).join('/')

    // O SharePoint cria automaticamente as pastas que ainda não existirem
    const respostaUpload = await fetch(
      `https://graph.microsoft.com/v1.0/${destino.base}:/${caminhoArquivo}:/content`,
      {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/pdf' },
        body: Buffer.from(pdfBase64!, 'base64'),
      }
    )

    const item = (await respostaUpload.json()) as { webUrl?: string; error?: { message: string } }
    if (!respostaUpload.ok) {
      throw new Error(item.error?.message ?? 'Falha ao enviar arquivo para o SharePoint.')
    }

    res.status(200).json({ configurado: true, webUrl: item.webUrl ?? null })
  } catch (erro) {
    res.status(500).json({ error: erro instanceof Error ? erro.message : 'Erro ao enviar para o SharePoint.' })
  }
}
