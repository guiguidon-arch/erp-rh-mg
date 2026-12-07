import { cpfValido } from './cpf'
import type { TipoContrato } from './types'

/**
 * PIS/PASEP/NIT: 11 dígitos, o último é verificador (pesos 3,2,9,8,7,6,5,4,3,2).
 * Pega a maioria dos erros de digitação.
 */
export function pisValido(valor: string): boolean {
  const d = valor.replace(/\D/g, '')
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
  const pesos = [3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const soma = pesos.reduce((s, p, i) => s + p * Number(d[i]), 0)
  const resto = 11 - (soma % 11)
  const dv = resto >= 10 ? 0 : resto
  return dv === Number(d[10])
}

function idadeEm(nascimento: string, data: string): number {
  const [an, mn, dn] = nascimento.split('-').map(Number)
  const [a, m, d] = data.split('-').map(Number)
  return a - an - (m < mn || (m === mn && d < dn) ? 1 : 0)
}

export interface DadosParaValidar {
  nome: string
  cpf: string
  pis: string
  tipo_contrato: TipoContrato | ''
  data_admissao: string
  data_nascimento: string
  cargo: string
  salario: string
  jornada: string
  conjuge_cpf: string
  email: string
}

/**
 * Confere o cadastro antes de salvar. Devolve a lista de problemas
 * (vazia = pode salvar). As exigências mudam conforme o tipo de contrato,
 * porque cada um gera documentos diferentes.
 */
export function validarFuncionario(f: DadosParaValidar): string[] {
  const erros: string[] = []

  if (!f.nome.trim()) erros.push('Informe o nome.')
  if (!cpfValido(f.cpf)) erros.push('CPF inválido. Confira os números digitados.')
  if (f.pis.trim() && !pisValido(f.pis)) erros.push('PIS/PASEP inválido (o dígito verificador não confere).')
  if (f.conjuge_cpf.trim() && !cpfValido(f.conjuge_cpf)) erros.push('CPF do cônjuge inválido.')
  if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) erros.push('E-mail inválido.')

  if (!f.tipo_contrato) erros.push('Escolha o tipo de contrato.')

  const faltando: string[] = []
  if (f.tipo_contrato === 'CLT' || f.tipo_contrato === 'Diarista') {
    // Usados no contrato de experiência e na ficha de cadastro
    if (!f.data_admissao) faltando.push('data de admissão')
    if (!f.cargo.trim()) faltando.push('função')
    if (!f.salario) faltando.push('salário')
    if (!f.jornada.trim()) faltando.push('jornada')
  } else if (f.tipo_contrato === 'Estágio') {
    if (!f.data_admissao) faltando.push('data de início')
    if (!f.cargo.trim()) faltando.push('função/área do estágio')
  } else if (f.tipo_contrato === 'Empreita') {
    if (!f.cargo.trim()) faltando.push('serviço/função')
  }
  if (faltando.length > 0) {
    erros.push(`Para contrato ${f.tipo_contrato}, preencha: ${faltando.join(', ')}.`)
  }

  if (f.salario && Number(f.salario) <= 0) erros.push('Salário deve ser maior que zero.')

  if (f.data_nascimento) {
    const referencia = f.data_admissao || new Date().toISOString().slice(0, 10)
    const idade = idadeEm(f.data_nascimento, referencia)
    if (idade < 14) erros.push('Data de nascimento: a pessoa teria menos de 14 anos na admissão. Confira a data.')
    else if (idade < 16 && f.tipo_contrato !== 'Estágio')
      erros.push('Menor de 16 anos só pode trabalhar como aprendiz (a partir de 14). Confira a data de nascimento.')
    if (idade > 100) erros.push('Data de nascimento parece errada (mais de 100 anos).')
  }

  return erros
}
