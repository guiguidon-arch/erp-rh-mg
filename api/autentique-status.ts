import { exigirUsuarioLogado } from './_auth.js'
import { consultarDocumento } from './_autentique.js'

// Consulta (só leitura) o status de um documento na Autentique.
// O arquivamento dos assinados é feito por /api/autentique-sincronizar.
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

  const documentId = req.body?.documentId
  if (!documentId) {
    res.status(400).json({ error: 'documentId é obrigatório.' })
    return
  }

  try {
    res.status(200).json(await consultarDocumento(documentId, Boolean(req.body?.incluirArquivo)))
  } catch (erro) {
    res.status(500).json({ error: erro instanceof Error ? erro.message : 'Erro ao consultar status na Autentique.' })
  }
}
