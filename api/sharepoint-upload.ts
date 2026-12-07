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
  const siteUrl = process.env.SHAREPOINT_SITE_URL
  const pasta = process.env.SHAREPOINT_PASTA || 'ERP RH'

  // Integração opcional: sem as variáveis configuradas, avisa o app para seguir sem SharePoint
  if (!tenantId || !clientId || !clientSecret || !siteUrl) {
    const faltando = [
      !tenantId && 'SHAREPOINT_TENANT_ID',
      !clientId && 'SHAREPOINT_CLIENT_ID',
      !clientSecret && 'SHAREPOINT_CLIENT_SECRET',
      !siteUrl && 'SHAREPOINT_SITE_URL',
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

    const url = new URL(siteUrl)
    const caminhoSite = url.pathname.replace(/\/+$/, '')
    const respostaSite = await fetch(`https://graph.microsoft.com/v1.0/sites/${url.hostname}:${caminhoSite}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const site = (await respostaSite.json()) as { id?: string; displayName?: string; error?: { message: string } }
    if (!respostaSite.ok || !site.id) {
      throw new Error(
        `Site do SharePoint não encontrado ou sem permissão (${siteUrl}): ${site.error?.message ?? 'verifique SHAREPOINT_SITE_URL e a permissão do aplicativo'}`
      )
    }

    if (teste) {
      res.status(200).json({ configurado: true, teste: 'ok', site: site.displayName ?? null, pasta })
      return
    }

    const partes = [pasta, ...(subpastas ?? []), nomeArquivo!].map(sanitizarNome).filter(Boolean)
    const caminhoArquivo = partes.map(encodeURIComponent).join('/')

    // O SharePoint cria automaticamente as pastas que ainda não existirem
    const respostaUpload = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${site.id}/drive/root:/${caminhoArquivo}:/content`,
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
