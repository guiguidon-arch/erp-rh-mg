import { exigirUsuarioLogado } from './_auth.js'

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

export default async function handler(
  req: {
    method?: string
    body: { documentId?: string; incluirArquivo?: boolean }
    headers?: Record<string, string | string[] | undefined>
  },
  res: any
) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido.' })
    return
  }

  if (!(await exigirUsuarioLogado(req, res))) return

  const token = process.env.AUTENTIQUE_API_TOKEN
  if (!token) {
    res.status(500).json({ error: 'AUTENTIQUE_API_TOKEN não configurado no servidor.' })
    return
  }

  const documentId = req.body?.documentId

  if (!documentId) {
    res.status(400).json({ error: 'documentId é obrigatório.' })
    return
  }

  try {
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
        }
      }
    }

    if (dados.errors?.length) {
      res.status(422).json({ error: dados.errors.map((e) => e.message).join('; ') })
      return
    }

    const documento = dados.data!.document
    // A conta dona do token (a M&G) aparece na lista de todo documento como
    // criadora, com action = null, e nunca "assina" nesse papel. Só contam
    // as entradas que têm uma ação (SIGN etc.).
    const comAcao = documento.signatures.filter((a) => a.action)
    const assinaturas = comAcao.length > 0 ? comAcao : documento.signatures

    let status: 'enviado' | 'assinado' | 'rejeitado' = 'enviado'
    if (assinaturas.some((a) => a.rejected)) {
      status = 'rejeitado'
    } else if (assinaturas.length > 0 && assinaturas.every((a) => a.signed)) {
      status = 'assinado'
    }

    // Quando pedido, baixa o PDF assinado para o app arquivar no Storage do sistema
    let arquivoBase64: string | null = null
    if (req.body?.incluirArquivo && status === 'assinado' && documento.files?.signed) {
      const arquivo = await fetch(documento.files.signed)
      if (arquivo.ok) {
        arquivoBase64 = Buffer.from(await arquivo.arrayBuffer()).toString('base64')
      }
    }

    res.status(200).json({
      status,
      linkDocumento: documento.files?.signed ?? null,
      arquivoBase64,
      // Quem está na lista do documento e se já assinou (ajuda a entender um "aguardando")
      assinaturas: documento.signatures.map((a) => ({
        nome: a.name,
        email: a.email,
        acao: a.action?.name ?? null,
        assinou: Boolean(a.signed),
        rejeitou: Boolean(a.rejected),
      })),
    })
  } catch (erro) {
    res.status(500).json({ error: erro instanceof Error ? erro.message : 'Erro ao consultar status na Autentique.' })
  }
}
