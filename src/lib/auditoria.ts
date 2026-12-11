import { supabase } from './supabase'

// Inclusões, alterações e exclusões são registradas pelo próprio banco
// (triggers da migration 0013). Aqui ficam só as ações de leitura, que o
// banco não enxerga: abrir a ficha, baixar um documento, gerar um PDF.

export type AcaoAuditoria = 'visualizar' | 'baixar' | 'gerar_pdf' | 'enviar_contabilidade' | 'backup'

export const acaoAuditoriaLabel: Record<string, string> = {
  inserir: 'Incluiu',
  alterar: 'Alterou',
  excluir: 'Excluiu',
  visualizar: 'Abriu a ficha',
  baixar: 'Baixou',
  gerar_pdf: 'Gerou PDF',
  enviar_contabilidade: 'Enviou à contabilidade',
  backup: 'Fez backup',
}

export const tabelaAuditoriaLabel: Record<string, string> = {
  funcionarios: 'Funcionário',
  dependentes: 'Dependente',
  documentos_funcionario: 'Documento',
  epis_funcionario: 'EPI',
  ferias_funcionario: 'Férias',
  envios_assinatura: 'Assinatura',
  prestadores: 'Prestador',
  contratos_prestador: 'Contrato de prestador',
  folhas_pagamento: 'Semana de pagamentos',
  pagamentos_folha: 'Pagamento',
  itens_pagamento: 'Lançamento de pagamento',
  emprestimos_funcionario: 'Empréstimo',
}

const vistosNestaSessao = new Set<string>()

/** Registro "fire and forget": nunca atrapalha a tela se falhar. */
export function registrarAcesso(
  acao: AcaoAuditoria,
  dados: { tabela?: string; registroId?: string; funcionarioId?: string; descricao?: string } = {}
) {
  // Abrir a mesma ficha várias vezes na mesma sessão conta uma vez só
  if (acao === 'visualizar') {
    const chave = `${dados.tabela}:${dados.registroId}`
    if (vistosNestaSessao.has(chave)) return
    vistosNestaSessao.add(chave)
  }
  void supabase
    .from('auditoria')
    .insert({
      acao,
      tabela: dados.tabela ?? null,
      registro_id: dados.registroId ?? null,
      funcionario_id: dados.funcionarioId ?? null,
      descricao: dados.descricao ?? null,
    })
    .then(({ error }) => {
      if (error) console.warn('Auditoria não registrada:', error.message)
    })
}
