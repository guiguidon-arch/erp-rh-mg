// Arquivos em api/ que começam com "_" não viram endpoints na Vercel —
// este é só um ajudante usado pelas outras funções.

import { timingSafeEqual } from 'node:crypto'

function chaveConfere(recebida: string | undefined | null): boolean {
  const esperada = process.env.CRON_SECRET
  if (!esperada || !recebida) return false
  const a = Buffer.from(recebida)
  const b = Buffer.from(esperada)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * Chamada automática (cron da Vercel, webhook da Autentique ou manutenção):
 * traz a chave CRON_SECRET em "?chave=..." ou em "Authorization: Bearer ...".
 */
export function chamadaComChaveSecreta(req: {
  query?: Record<string, string | string[] | undefined>
  headers?: Record<string, string | string[] | undefined>
}): boolean {
  const chaveQuery = Array.isArray(req.query?.chave) ? req.query?.chave[0] : req.query?.chave
  const cabecalho = req.headers?.authorization
  const bearer = (Array.isArray(cabecalho) ? cabecalho[0] : cabecalho)?.replace(/^Bearer\s+/i, '')
  return chaveConfere(chaveQuery) || chaveConfere(bearer)
}

/**
 * Confere se a requisição veio de um usuário logado no ERP.
 *
 * O app envia o token da sessão do Supabase no cabeçalho
 * "Authorization: Bearer <token>". Aqui perguntamos ao próprio Supabase se o
 * token é válido. Sem isso, qualquer pessoa na internet poderia chamar estas
 * funções e usar as credenciais da empresa (Autentique, SharePoint).
 *
 * Responde 401 e retorna false quando não está autenticado; quando está,
 * retorna o usuário (id e e-mail), usado para registrar na auditoria.
 */
export async function exigirUsuarioLogado(
  req: { headers?: Record<string, string | string[] | undefined> },
  res: any
): Promise<false | { id: string; email: string | null }> {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const supabaseKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseKey) {
    res.status(500).json({ error: 'Variáveis do Supabase não configuradas no servidor.' })
    return false
  }

  const cabecalho = req.headers?.authorization
  const valor = Array.isArray(cabecalho) ? cabecalho[0] : cabecalho
  const token = valor?.startsWith('Bearer ') ? valor.slice(7).trim() : null

  if (!token) {
    res.status(401).json({ error: 'Faça login no sistema para usar esta função.' })
    return false
  }

  try {
    const resposta = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/user`, {
      headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` },
    })
    if (!resposta.ok) {
      res.status(401).json({ error: 'Sua sessão expirou. Faça login novamente.' })
      return false
    }
    const usuario = (await resposta.json().catch(() => ({}))) as { id?: string; email?: string }
    return { id: usuario.id ?? '', email: usuario.email ?? null }
  } catch {
    res.status(502).json({ error: 'Não foi possível confirmar o login com o Supabase.' })
    return false
  }
}
