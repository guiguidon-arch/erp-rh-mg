import { timingSafeEqual } from 'node:crypto'
import { exigirUsuarioLogado } from './_auth.js'
import { sincronizarEnvios } from './_sincronizar.js'

// Dá tempo de processar vários documentos (baixar PDF, Storage, SharePoint)
export const maxDuration = 60

/**
 * Confere na Autentique os documentos pendentes e arquiva os assinados
 * (ERP + SharePoint). Quem pode chamar:
 *  - o webhook da Autentique: .../api/autentique-sincronizar?chave=<CRON_SECRET>
 *    (o conteúdo enviado pela Autentique é ignorado — o sistema sempre
 *    consulta a própria Autentique para saber a verdade)
 *  - o cron diário da Vercel (envia "Authorization: Bearer <CRON_SECRET>")
 *  - um usuário logado no ERP (botão "Verificar status" / abrir a página),
 *    opcionalmente informando quais envios conferir em { envioIds: [...] }
 */
function chaveSecretaConfere(recebida: string | undefined | null): boolean {
  const esperada = process.env.CRON_SECRET
  if (!esperada || !recebida) return false
  const a = Buffer.from(recebida)
  const b = Buffer.from(esperada)
  return a.length === b.length && timingSafeEqual(a, b)
}

export default async function handler(
  req: {
    method?: string
    body?: { envioIds?: unknown }
    query?: Record<string, string | string[] | undefined>
    headers?: Record<string, string | string[] | undefined>
  },
  res: any
) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.status(405).json({ error: 'Método não permitido.' })
    return
  }

  const chaveQuery = Array.isArray(req.query?.chave) ? req.query?.chave[0] : req.query?.chave
  const cabecalho = req.headers?.authorization
  const bearer = (Array.isArray(cabecalho) ? cabecalho[0] : cabecalho)?.replace(/^Bearer\s+/i, '')
  const chamadaAutomatica = chaveSecretaConfere(chaveQuery) || chaveSecretaConfere(bearer)

  let envioIds: string[] | undefined
  if (!chamadaAutomatica) {
    if (!(await exigirUsuarioLogado(req, res))) return
    const ids = req.body?.envioIds
    if (Array.isArray(ids)) envioIds = ids.filter((x): x is string => typeof x === 'string').slice(0, 50)
  }

  try {
    const resultados = await sincronizarEnvios(envioIds)
    res.status(200).json({ resultados })
  } catch (erro) {
    res.status(500).json({ error: erro instanceof Error ? erro.message : 'Erro ao sincronizar assinaturas.' })
  }
}
