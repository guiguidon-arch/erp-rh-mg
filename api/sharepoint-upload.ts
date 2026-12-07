import { exigirUsuarioLogado } from './_auth.js'
import { enviarArquivoSharePoint, lerConfigSharePoint, testarSharePoint } from './_sharepoint.js'

interface RequestBody {
  nomeArquivo?: string
  pdfBase64?: string
  /** Subpastas dentro da pasta principal, ex.: ["Funcionários", "João da Silva"] */
  subpastas?: string[]
  /** Só testa a conexão (login na Microsoft + acesso ao destino), sem enviar arquivo */
  teste?: boolean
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

  // Integração opcional: sem as variáveis configuradas, avisa o app para seguir sem SharePoint
  const { config, faltando } = lerConfigSharePoint()
  if (!config) {
    res.status(200).json({ configurado: false, faltando })
    return
  }

  const { nomeArquivo, pdfBase64, subpastas, teste } = req.body ?? {}

  try {
    if (teste) {
      res.status(200).json({ configurado: true, teste: 'ok', ...(await testarSharePoint(config)) })
      return
    }

    if (!nomeArquivo || !pdfBase64) {
      res.status(400).json({ error: 'nomeArquivo e pdfBase64 são obrigatórios.' })
      return
    }

    res.status(200).json(await enviarArquivoSharePoint(nomeArquivo, pdfBase64, subpastas ?? []))
  } catch (erro) {
    res.status(500).json({ error: erro instanceof Error ? erro.message : 'Erro ao enviar para o SharePoint.' })
  }
}
