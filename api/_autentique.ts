// Ajudante (não é endpoint): consulta um documento na Autentique.

const QUERY = `
  query GetDocument($id: UUID!) {
    document(id: $id) {
      id
      files { signed }
      signatures {
        public_id
        name
        email
        action { name }
        signed { created_at }
        rejected { created_at }
      }
    }
  }
`

export type StatusAssinatura = 'enviado' | 'assinado' | 'rejeitado'

export interface ResultadoDocumento {
  status: StatusAssinatura
  linkDocumento: string | null
  arquivoBase64: string | null
  assinaturas: Array<{ nome: string | null; email: string | null; acao: string | null; assinou: boolean; rejeitou: boolean }>
}

export async function consultarDocumento(documentId: string, incluirArquivo: boolean): Promise<ResultadoDocumento> {
  const token = process.env.AUTENTIQUE_API_TOKEN
  if (!token) throw new Error('AUTENTIQUE_API_TOKEN não configurado no servidor.')

  const resposta = await fetch('https://api.autentique.com.br/v2/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: QUERY, variables: { id: documentId } }),
  })

  const dados = (await resposta.json()) as {
    errors?: Array<{ message: string }>
    data?: {
      document: {
        files?: { signed?: string }
        signatures: Array<{
          name: string | null
          email: string | null
          action: { name: string } | null
          signed: unknown
          rejected: unknown
        }>
      } | null
    }
  }

  const naoEncontrado =
    'não existe mais na Autentique (provavelmente foi excluído lá). Use "Excluir envio" para tirá-lo do histórico.'
  if (dados.errors?.length) {
    const mensagem = dados.errors.map((e) => e.message).join('; ')
    throw new Error(/not_found|not found/i.test(mensagem) ? naoEncontrado : mensagem)
  }
  const documento = dados.data?.document
  if (!documento) throw new Error(naoEncontrado)

  // A conta dona do token (a M&G) aparece na lista de todo documento como
  // criadora, com action = null, e nunca "assina" nesse papel. Só contam
  // as entradas que têm uma ação (SIGN etc.).
  const comAcao = documento.signatures.filter((a) => a.action)
  const assinaturas = comAcao.length > 0 ? comAcao : documento.signatures

  let status: StatusAssinatura = 'enviado'
  if (assinaturas.some((a) => a.rejected)) {
    status = 'rejeitado'
  } else if (assinaturas.length > 0 && assinaturas.every((a) => a.signed)) {
    status = 'assinado'
  }

  let arquivoBase64: string | null = null
  if (incluirArquivo && status === 'assinado' && documento.files?.signed) {
    const arquivo = await fetch(documento.files.signed)
    if (arquivo.ok) {
      arquivoBase64 = Buffer.from(await arquivo.arrayBuffer()).toString('base64')
    }
  }

  return {
    status,
    linkDocumento: documento.files?.signed ?? null,
    arquivoBase64,
    assinaturas: documento.signatures.map((a) => ({
      nome: a.name,
      email: a.email,
      acao: a.action?.name ?? null,
      assinou: Boolean(a.signed),
      rejeitou: Boolean(a.rejected),
    })),
  }
}
