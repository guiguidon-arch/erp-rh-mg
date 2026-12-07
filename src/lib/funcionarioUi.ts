// Pequenas regras de exibição usadas em várias telas de funcionário
import type { StatusFuncionario } from './types'

export const statusLabel: Record<StatusFuncionario, string> = {
  ativo: 'Ativo',
  afastado: 'Afastado',
  ferias: 'Férias',
  desligado: 'Desligado',
}

/** Cor do selo de status (classes .badge.ok/.aviso/.info/.perigo do index.css) */
export const classeStatus: Record<StatusFuncionario, string> = {
  ativo: 'ok',
  afastado: 'aviso',
  ferias: 'info',
  desligado: 'perigo',
}

/** Texto sem acento e em minúsculas, para buscas ("João" acha "joao") */
export function normalizar(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
}

/** Iniciais para o círculo do avatar: "Thiara Andrade dos Santos" → "TA" */
export function iniciais(nome: string): string {
  return (
    nome
      .split(/\s+/)
      .filter((p) => p.length > 2)
      .map((p) => p[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?'
  )
}

/**
 * A "obra" Escritório agrupa o pessoal administrativo — conta como sem obra
 * (sem Ficha de EPI; no SharePoint vai direto para Funcionários/<Nome>).
 */
export function obraEhEscritorio(nome: string | null | undefined): boolean {
  return normalizar(nome).startsWith('escritorio')
}
