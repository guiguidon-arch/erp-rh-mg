import { chamadaComChaveSecreta, exigirUsuarioLogado } from './_auth.js'
import { enviarArquivoSharePoint, subpastasFuncionario } from './_sharepoint.js'
import { clienteAdmin } from './_sincronizar.js'

export const maxDuration = 60

/**
 * Manda ao SharePoint uma cópia dos documentos anexados manualmente na seção
 * "Documentos" do funcionário (RG, CPF, comprovantes, atestados...), na mesma
 * pasta dos documentos assinados: Funcionários/<Obra>/<Nome>.
 *
 * O servidor baixa o arquivo direto do Storage do ERP (não passa pelo
 * navegador), então fotos e PDFs grandes não esbarram no limite da Vercel.
 *
 * Quem pode chamar:
 *  - usuário logado, com { documentoIds: [...] } (o app chama logo após anexar)
 *  - manutenção com a chave CRON_SECRET e { todos: true }: envia todos os
 *    documentos anexados manualmente (usado uma vez, para os que já existiam)
 */

const categoriaLabel: Record<string, string> = {
  contrato: 'Contrato',
  rg_cpf: 'RG-CPF',
  atestado: 'Atestado',
  comprovante: 'Comprovante',
  aso: 'ASO',
  cnh: 'CNH',
  ficha_registro: 'Ficha de cadastro de empregado',
  contrato_experiencia: 'Contrato de experiência',
  contrato_prestacao_servicos: 'Contrato de prestação de serviços',
  ficha_epi: 'Ficha de EPI',
  recibo_pagamento: 'Recibo de pagamento',
  outro: 'Outro',
}

const tiposPorExtensao: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  webp: 'image/webp',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

interface Documento {
  id: string
  categoria: string
  nome_arquivo: string
  storage_path: string
  funcionario: { nome: string; obra: { nome: string } | null } | null
}

export default async function handler(
  req: {
    method?: string
    body?: { documentoIds?: unknown; todos?: unknown }
    query?: Record<string, string | string[] | undefined>
    headers?: Record<string, string | string[] | undefined>
  },
  res: any
) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido.' })
    return
  }

  const manutencao = chamadaComChaveSecreta(req) && req.body?.todos === true
  let ids: string[] = []
  if (!manutencao) {
    if (!(await exigirUsuarioLogado(req, res))) return
    const recebidos = req.body?.documentoIds
    ids = Array.isArray(recebidos) ? recebidos.filter((x): x is string => typeof x === 'string').slice(0, 20) : []
    if (ids.length === 0) {
      res.status(400).json({ error: 'documentoIds é obrigatório.' })
      return
    }
  }

  try {
    const supabase = clienteAdmin()
    let consulta = supabase
      .from('documentos_funcionario')
      .select('id, categoria, nome_arquivo, storage_path, funcionario:funcionarios(nome, obra:obras(nome))')
    if (!manutencao) consulta = consulta.in('id', ids)
    const { data, error } = await consulta
    if (error) throw new Error(`Erro ao ler documentos: ${error.message}`)

    const resultados: Array<{ documentoId: string; arquivo: string; enviado: boolean; erro: string | null }> = []
    for (const doc of (data ?? []) as unknown as Documento[]) {
      // Os assinados já são enviados pela sincronização da Autentique
      if (manutencao && doc.nome_arquivo.endsWith('(assinado).pdf')) continue

      const nomePessoa = doc.funcionario?.nome ?? 'Sem nome'
      const nomeFinal = `${categoriaLabel[doc.categoria] ?? 'Documento'} - ${doc.nome_arquivo}`
      try {
        const { data: arquivo, error: erroDownload } = await supabase.storage
          .from('documentos-funcionarios')
          .download(doc.storage_path)
        if (erroDownload || !arquivo) throw new Error(erroDownload?.message ?? 'arquivo não encontrado no ERP')

        const extensao = doc.nome_arquivo.split('.').pop()?.toLowerCase() ?? ''
        const sp = await enviarArquivoSharePoint(
          nomeFinal,
          Buffer.from(await arquivo.arrayBuffer()),
          subpastasFuncionario(nomePessoa, doc.funcionario?.obra?.nome),
          tiposPorExtensao[extensao] ?? 'application/octet-stream'
        )
        if (!sp.configurado) {
          res.status(200).json({ configurado: false, resultados: [] })
          return
        }
        resultados.push({ documentoId: doc.id, arquivo: nomeFinal, enviado: true, erro: null })
      } catch (erro) {
        resultados.push({
          documentoId: doc.id,
          arquivo: nomeFinal,
          enviado: false,
          erro: erro instanceof Error ? erro.message : 'erro desconhecido',
        })
      }
    }

    res.status(200).json({ configurado: true, resultados })
  } catch (erro) {
    res.status(500).json({ error: erro instanceof Error ? erro.message : 'Erro ao enviar ao SharePoint.' })
  }
}
