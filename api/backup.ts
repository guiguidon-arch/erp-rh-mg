import { chamadaComChaveSecreta, exigirUsuarioLogado } from './_auth.js'
import { enviarArquivoSharePoint } from './_sharepoint.js'
import { clienteAdmin } from './_sincronizar.js'

export const maxDuration = 60

/**
 * Backup do banco: exporta todas as tabelas em um arquivo JSON e grava na
 * pasta "Backups" do SharePoint (mesmo destino dos documentos).
 *
 * Chamado pelo cron semanal da Vercel (chave CRON_SECRET) ou pelo botão
 * "Fazer backup agora" na tela de Auditoria (usuário logado).
 *
 * Os arquivos (PDFs, fotos) não entram: os assinados e os anexos já ficam
 * copiados no SharePoint. O plano gratuito do Supabase não tem backup
 * automático, por isso este arquivo é a cópia de segurança dos dados.
 */

const TABELAS = [
  'obras',
  'funcionarios',
  'dependentes',
  'historico_funcionario',
  'documentos_funcionario',
  'epis_funcionario',
  'ferias_funcionario',
  'prestadores',
  'contratos_prestador',
  'envios_assinatura',
  'auditoria',
]

const POR_PAGINA = 1000

export default async function handler(
  req: {
    method?: string
    query?: Record<string, string | string[] | undefined>
    headers?: Record<string, string | string[] | undefined>
  },
  res: any
) {
  const automatico = chamadaComChaveSecreta(req)
  let usuarioEmail: string | null = null
  if (!automatico) {
    const usuario = await exigirUsuarioLogado(req, res)
    if (!usuario) return
    usuarioEmail = usuario.email
  }

  try {
    const supabase = clienteAdmin()
    const tabelas: Record<string, unknown[]> = {}
    const avisos: string[] = []
    let registros = 0

    for (const tabela of TABELAS) {
      const linhas: unknown[] = []
      for (let inicio = 0; ; inicio += POR_PAGINA) {
        const { data, error } = await supabase
          .from(tabela)
          .select('*')
          .range(inicio, inicio + POR_PAGINA - 1)
        if (error) {
          avisos.push(`${tabela}: ${error.message}`)
          break
        }
        linhas.push(...(data ?? []))
        if (!data || data.length < POR_PAGINA) break
      }
      tabelas[tabela] = linhas
      registros += linhas.length
    }

    const agora = new Date()
    const dataBr = new Date(agora.getTime() - 3 * 3600_000).toISOString().slice(0, 10)
    const arquivo = `backup-erp-rh-${dataBr}.json`
    const conteudo = JSON.stringify(
      { geradoEm: agora.toISOString(), origem: automatico ? 'cron semanal' : usuarioEmail, avisos, tabelas },
      null,
      1
    )

    const sp = await enviarArquivoSharePoint(arquivo, Buffer.from(conteudo, 'utf8'), ['Backups'], 'application/json')
    if (!sp.configurado) {
      res.status(200).json({ configurado: false, arquivo, registros, avisos })
      return
    }

    // Registro na auditoria (o próprio backup fica no histórico)
    await supabase.from('auditoria').insert({
      usuario_email: usuarioEmail,
      acao: 'backup',
      descricao: `${arquivo} (${registros} registros, ${Math.ceil(conteudo.length / 1024)} KB)`,
    })

    res.status(200).json({ configurado: true, arquivo, registros, avisos, webUrl: sp.webUrl })
  } catch (erro) {
    res.status(500).json({ error: erro instanceof Error ? erro.message : 'Erro ao fazer o backup.' })
  }
}
