import { supabase } from './supabase'

/**
 * Chama uma das funções do servidor (pasta api/) enviando o token da sessão,
 * para o servidor confirmar que quem está chamando está logado no ERP.
 */
export async function chamarApi(caminho: string, corpo: unknown): Promise<Response> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token

  return fetch(caminho, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(corpo),
  })
}

function blobParaBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve((reader.result as string).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

export interface Signatario {
  name?: string
  email?: string
  phone?: string
  delivery_method?: 'DELIVERY_METHOD_WHATSAPP'
}

/**
 * Converte um telefone digitado livremente (ex.: "15 98813-7394") para o
 * formato internacional exigido pela Autentique (ex.: "+5515988137394").
 * Retorna null se o número não parecer um celular brasileiro válido.
 */
export function telefoneParaWhatsapp(telefone: string | null): string | null {
  if (!telefone) return null

  let digitos = telefone.replace(/\D/g, '').replace(/^0+/, '')

  if (digitos.length === 10 || digitos.length === 11) {
    digitos = '55' + digitos
  }

  if (digitos.length === 12 || digitos.length === 13) {
    return '+' + digitos
  }

  return null
}

export async function enviarParaAssinatura(pdfBlob: Blob, nomeDocumento: string, signatarios: Signatario[]) {
  const pdfBase64 = await blobParaBase64(pdfBlob)

  const resposta = await chamarApi('/api/autentique-enviar', { nomeDocumento, pdfBase64, signatarios })

  const dados = await resposta.json().catch(() => ({}))

  if (!resposta.ok) {
    if (resposta.status === 413) throw new Error('O PDF ficou grande demais para enviar pelo sistema. Use "Baixar PDF".')
    throw new Error(dados.error || `Erro ao enviar para assinatura (HTTP ${resposta.status}).`)
  }

  return dados as { documentId: string; signatures: Array<{ email: string; link: { short_link: string } | null }> }
}

export async function verificarStatusAssinatura(documentId: string, incluirArquivo = false) {
  const resposta = await chamarApi('/api/autentique-status', { documentId, incluirArquivo })

  const dados = await resposta.json()

  if (!resposta.ok) {
    throw new Error(dados.error || 'Erro ao verificar status.')
  }

  return dados as {
    status: 'enviado' | 'assinado' | 'rejeitado'
    linkDocumento: string | null
    arquivoBase64: string | null
  }
}

export interface ResultadoSincronizacao {
  envioId: string
  documento: string
  status: string
  arquivado: boolean
  sharepoint: 'enviado' | 'nao_configurado' | null
  erro: string | null
}

/**
 * Pede ao servidor para conferir na Autentique os envios informados e, se
 * assinados, arquivar o PDF no ERP e no SharePoint. É o mesmo processo que o
 * webhook da Autentique e o cron diário disparam sozinhos.
 */
export async function sincronizarAssinaturas(envioIds: string[]): Promise<ResultadoSincronizacao[]> {
  const resposta = await chamarApi('/api/autentique-sincronizar', { envioIds })

  const dados = await resposta.json().catch(() => ({}))

  if (!resposta.ok) {
    throw new Error(dados.error || 'Erro ao sincronizar assinaturas.')
  }

  return dados.resultados as ResultadoSincronizacao[]
}

/**
 * Manda ao SharePoint a cópia de documentos anexados na seção "Documentos"
 * do funcionário. Retorna a lista de erros (vazia = tudo certo ou integração
 * não configurada).
 */
export async function copiarDocumentosParaSharePoint(documentoIds: string[]): Promise<string[]> {
  const resposta = await chamarApi('/api/sharepoint-documento', { documentoIds })
  const dados = await resposta.json().catch(() => ({}))
  if (!resposta.ok) throw new Error(dados.error || 'Erro ao enviar ao SharePoint.')
  return ((dados.resultados ?? []) as Array<{ arquivo: string; erro: string | null }>)
    .filter((r) => r.erro)
    .map((r) => `${r.arquivo}: ${r.erro}`)
}

export async function base64ParaBlob(base64: string): Promise<Blob> {
  const resposta = await fetch(`data:application/pdf;base64,${base64}`)
  return resposta.blob()
}

/**
 * Envia um PDF ao SharePoint da empresa (integração opcional).
 * Retorna false se a integração não estiver configurada no servidor.
 */
export async function enviarParaSharePoint(
  pdfBase64: string,
  nomeArquivo: string,
  subpastas: string[] = []
): Promise<boolean> {
  const resposta = await chamarApi('/api/sharepoint-upload', { nomeArquivo, pdfBase64, subpastas })

  const dados = await resposta.json()

  if (!resposta.ok) {
    throw new Error(dados.error || 'Erro ao enviar para o SharePoint.')
  }

  return dados.configurado === true
}
