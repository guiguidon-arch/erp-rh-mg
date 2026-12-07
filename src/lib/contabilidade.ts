import { chamarApi } from './autentique'

export type TipoEnvioContabilidade = 'admissao' | 'desligamento'

export interface AnexoContabilidade {
  nome: string
  tamanhoKb: number
  incluido: boolean
  motivo?: string
}

export interface RespostaContabilidade {
  configurado: boolean
  faltando: string[]
  para: string[]
  copia: string[]
  assunto: string
  html: string
  anexos: AnexoContabilidade[]
  enviado: boolean
  enviadoEm?: string
}

/**
 * Monta (e, com enviar=true, envia) o e-mail para a contabilidade com os dados
 * do funcionário e os documentos anexados. Sem enviar, só devolve a prévia.
 */
export async function emailContabilidade(
  funcionarioId: string,
  tipo: TipoEnvioContabilidade,
  enviar: boolean
): Promise<RespostaContabilidade> {
  const resposta = await chamarApi('/api/contabilidade-enviar', { funcionarioId, tipo, enviar })
  const dados = await resposta.json().catch(() => ({}))
  if (!resposta.ok) throw new Error(dados.error || 'Erro ao montar o e-mail para a contabilidade.')
  return dados as RespostaContabilidade
}
