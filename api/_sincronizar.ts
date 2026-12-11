// Ajudante (não é endpoint): confere na Autentique os documentos pendentes e,
// quando assinados, arquiva o PDF no ERP e envia uma cópia ao SharePoint.
//
// Roda no servidor com a chave administrativa do Supabase (service role), que
// ignora o RLS — por isso só pode ser chamado pelos endpoints que já
// verificaram quem está chamando (usuário logado, cron da Vercel ou webhook
// com a chave secreta).

import { createClient } from '@supabase/supabase-js'
import { consultarDocumento } from './_autentique.js'
import { enviarArquivoSharePoint, subpastasFuncionario } from './_sharepoint.js'

type TipoDocumento = 'ficha_registro' | 'contrato_experiencia' | 'contrato_prestacao' | 'ficha_epi' | 'recibo_pagamento'

const rotuloDocumento: Record<TipoDocumento, string> = {
  ficha_registro: 'Ficha de Cadastro de Empregado',
  contrato_experiencia: 'Contrato de Experiência',
  contrato_prestacao: 'Contrato de Prestação de Serviços',
  ficha_epi: 'Ficha de EPI',
  recibo_pagamento: 'Recibo de Pagamento',
}

// Categoria na seção "Documentos" do funcionário
const categoriaDocumento: Record<TipoDocumento, string> = {
  ficha_registro: 'ficha_registro',
  contrato_experiencia: 'contrato_experiencia',
  contrato_prestacao: 'contrato_prestacao_servicos',
  ficha_epi: 'ficha_epi',
  recibo_pagamento: 'recibo_pagamento',
}

interface Envio {
  id: string
  tipo_documento: TipoDocumento
  autentique_document_id: string
  status: string
  link_documento: string | null
  storage_path_assinado: string | null
  pagamento_id: string | null
  titulo: string | null
  funcionario_id: string | null
  prestador_id: string | null
  funcionario: { nome: string; obra: { nome: string } | null } | null
  prestador: { razao_social: string } | null
}

export interface ResultadoSincronizacao {
  envioId: string
  documento: string
  status: string
  arquivado: boolean
  sharepoint: 'enviado' | 'nao_configurado' | null
  erro: string | null
}

export function clienteAdmin() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !chave) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY não configurada na Vercel — a sincronização automática precisa dela.')
  }
  return createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } })
}

/**
 * Sincroniza os envios pendentes (status "enviado", ou "assinado" ainda sem
 * PDF arquivado). Com envioIds, só esses; sem, todos os pendentes.
 */
export async function sincronizarEnvios(envioIds?: string[]): Promise<ResultadoSincronizacao[]> {
  const supabase = clienteAdmin()

  let consulta = supabase
    .from('envios_assinatura')
    .select('*, funcionario:funcionarios(nome, obra:obras(nome)), prestador:prestadores(razao_social)')
    .or('status.eq.enviado,and(status.eq.assinado,storage_path_assinado.is.null)')
    .order('created_at', { ascending: true })
    .limit(50)
  if (envioIds && envioIds.length > 0) consulta = consulta.in('id', envioIds)

  const { data, error } = await consulta
  if (error) throw new Error(`Erro ao ler envios: ${error.message}`)

  const resultados: ResultadoSincronizacao[] = []
  for (const envio of (data ?? []) as Envio[]) {
    resultados.push(await sincronizarUm(supabase, envio))
  }
  return resultados
}

async function sincronizarUm(supabase: ReturnType<typeof clienteAdmin>, envio: Envio): Promise<ResultadoSincronizacao> {
  const nomePessoa = envio.funcionario?.nome ?? envio.prestador?.razao_social ?? 'Sem nome'
  const resultado: ResultadoSincronizacao = {
    envioId: envio.id,
    documento: `${envio.titulo ?? rotuloDocumento[envio.tipo_documento]} - ${nomePessoa}`,
    status: envio.status,
    arquivado: false,
    sharepoint: null,
    erro: null,
  }

  try {
    const doc = await consultarDocumento(envio.autentique_document_id, true)
    resultado.status = doc.status

    if (doc.status !== 'assinado' || !doc.arquivoBase64) {
      if (doc.status !== envio.status || doc.linkDocumento !== envio.link_documento) {
        await supabase
          .from('envios_assinatura')
          .update({ status: doc.status, link_documento: doc.linkDocumento })
          .eq('id', envio.id)
      }
      return resultado
    }

    // Assinado: guarda o PDF no Storage do sistema
    const caminho = envio.funcionario_id
      ? `${envio.funcionario_id}/assinados/${envio.tipo_documento}-${Date.now()}.pdf`
      : `prestadores/${envio.prestador_id}/assinados/contrato-${Date.now()}.pdf`
    const pdf = Buffer.from(doc.arquivoBase64, 'base64')

    const { error: erroUpload } = await supabase.storage
      .from('documentos-funcionarios')
      .upload(caminho, pdf, { contentType: 'application/pdf' })
    if (erroUpload) throw new Error(`Falha ao arquivar o PDF assinado: ${erroUpload.message}`)

    // "Reserva" o envio: só grava se ninguém arquivou antes (evita duplicar
    // quando o webhook e alguém abrindo a página rodam ao mesmo tempo)
    const { data: reservado } = await supabase
      .from('envios_assinatura')
      .update({ status: 'assinado', link_documento: doc.linkDocumento, storage_path_assinado: caminho })
      .eq('id', envio.id)
      .is('storage_path_assinado', null)
      .select('id')
    if (!reservado || reservado.length === 0) {
      await supabase.storage.from('documentos-funcionarios').remove([caminho])
      return resultado
    }
    resultado.arquivado = true

    if (envio.funcionario_id) {
      await supabase.from('documentos_funcionario').insert({
        funcionario_id: envio.funcionario_id,
        categoria: categoriaDocumento[envio.tipo_documento],
        nome_arquivo: `${envio.titulo ?? rotuloDocumento[envio.tipo_documento]} (assinado).pdf`,
        storage_path: caminho,
      })
    }

    // Recibo semanal: marca a linha da semana como "recibo assinado"
    if (envio.pagamento_id) {
      await supabase.from('pagamentos_folha').update({ recibo_assinado_path: caminho }).eq('id', envio.pagamento_id)
    }

    // Cópia no SharePoint (opcional; uma falha aqui não desfaz o arquivamento)
    try {
      const subpastas = envio.funcionario_id
        ? subpastasFuncionario(nomePessoa, envio.funcionario?.obra?.nome)
        : ['Prestadores', nomePessoa]
      const sp = await enviarArquivoSharePoint(`${resultado.documento} (assinado).pdf`, doc.arquivoBase64, subpastas)
      resultado.sharepoint = sp.configurado ? 'enviado' : 'nao_configurado'
    } catch (erroSp) {
      resultado.erro = `Arquivado no ERP, mas falhou o envio ao SharePoint: ${erroSp instanceof Error ? erroSp.message : 'erro desconhecido'}`
    }
  } catch (erro) {
    resultado.erro = erro instanceof Error ? erro.message : 'Erro desconhecido.'
  }

  return resultado
}
