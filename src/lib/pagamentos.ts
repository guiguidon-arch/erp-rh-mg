// Pagamentos semanais: tipos, categorias de lançamento e cálculos.
// Tabelas na migration 0014_pagamentos.sql.

import type { Funcionario, TipoChavePix } from './types'
import { tipoChavePixLabel } from './types'
import { formatarData } from './formatters'

export type StatusFolha = 'aberta' | 'fechada'
export type FormaPagamento = 'pix' | 'conta' | 'dinheiro'
export type TipoItem = 'provento' | 'desconto'

export interface FolhaPagamento {
  id: string
  semana_inicio: string
  semana_fim: string
  data_pagamento: string | null
  status: StatusFolha
  observacao: string | null
  fechada_em: string | null
  created_at: string
}

export interface ItemPagamento {
  id: string
  pagamento_id: string
  tipo: TipoItem
  categoria: string
  descricao: string | null
  quantidade: number
  valor_unitario: number
  valor: number
  emprestimo_id: string | null
  ordem: number
}

export interface PagamentoFolha {
  id: string
  folha_id: string
  funcionario_id: string | null
  obra_id: string | null
  nome: string
  documento: string | null
  funcao: string | null
  forma_pagamento: FormaPagamento
  pix_tipo: string | null
  pix_chave: string | null
  banco: string | null
  agencia: string | null
  conta: string | null
  favorecido: string | null
  observacao: string | null
  ordem: number
  recibo_assinado_path: string | null
  itens: ItemPagamento[]
}

export interface Emprestimo {
  id: string
  funcionario_id: string
  data: string
  descricao: string
  valor_total: number
  parcela_sugerida: number | null
  quitado: boolean
  total_descontado: number
  saldo: number
}

/** Campo do cadastro que guarda o valor-padrão da categoria */
type CampoValorPadrao = 'valor_diaria' | 'valor_hora_extra' | 'valor_bonus_dia' | 'valor_vt_dia'

export interface CategoriaItem {
  id: string
  rotulo: string
  tipo: TipoItem
  /** Unidade mostrada ao lado da quantidade (dias, horas...) */
  unidade: string
  valorPadrao?: CampoValorPadrao
  /** Entra no resumo para a contabilidade (pode ter reflexo na folha) */
  contabilidade?: boolean
}

export const CATEGORIAS: CategoriaItem[] = [
  { id: 'salario', rotulo: 'Salário', tipo: 'provento', unidade: '' },
  { id: 'diaria', rotulo: 'Diárias', tipo: 'provento', unidade: 'dias', valorPadrao: 'valor_diaria' },
  { id: 'hora_extra', rotulo: 'Horas extras', tipo: 'provento', unidade: 'horas', valorPadrao: 'valor_hora_extra', contabilidade: true },
  { id: 'bonus', rotulo: 'Bônus', tipo: 'provento', unidade: 'dias', valorPadrao: 'valor_bonus_dia', contabilidade: true },
  { id: 'feriado', rotulo: 'Feriado trabalhado', tipo: 'provento', unidade: 'dias', contabilidade: true },
  { id: 'sabado', rotulo: 'Sábado trabalhado', tipo: 'provento', unidade: 'dias', contabilidade: true },
  { id: 'domingo', rotulo: 'Domingo trabalhado', tipo: 'provento', unidade: 'dias', contabilidade: true },
  { id: 'vt', rotulo: 'Vale-transporte', tipo: 'provento', unidade: 'dias', valorPadrao: 'valor_vt_dia' },
  { id: 'vr', rotulo: 'Vale-refeição', tipo: 'provento', unidade: 'dias' },
  { id: 'combustivel', rotulo: 'Combustível', tipo: 'provento', unidade: 'dias' },
  { id: 'reembolso', rotulo: 'Reembolso', tipo: 'provento', unidade: '' },
  { id: 'servico', rotulo: 'Serviço / fornecimento', tipo: 'provento', unidade: '' },
  { id: 'outro_provento', rotulo: 'Outro provento', tipo: 'provento', unidade: '' },
  { id: 'vale', rotulo: 'Vale / adiantamento', tipo: 'desconto', unidade: '' },
  { id: 'emprestimo', rotulo: 'Parcela de empréstimo', tipo: 'desconto', unidade: '' },
  { id: 'marmitex', rotulo: 'Marmitex', tipo: 'desconto', unidade: '' },
  { id: 'falta', rotulo: 'Falta', tipo: 'desconto', unidade: 'dias', valorPadrao: 'valor_diaria' },
  { id: 'outro_desconto', rotulo: 'Outro desconto', tipo: 'desconto', unidade: '' },
]

export const categoriaPorId: Record<string, CategoriaItem> = Object.fromEntries(CATEGORIAS.map((c) => [c.id, c]))

export function rotuloCategoria(id: string) {
  return categoriaPorId[id]?.rotulo ?? id
}

export function valorPadraoCategoria(categoria: string, f: Partial<Funcionario> | null | undefined): number {
  const campo = categoriaPorId[categoria]?.valorPadrao
  if (!campo || !f) return 0
  return Number(f[campo] ?? 0)
}

export function arred(v: number) {
  return Math.round(v * 100) / 100
}

export function valorItem(i: Pick<ItemPagamento, 'quantidade' | 'valor_unitario'>) {
  return arred(Number(i.quantidade) * Number(i.valor_unitario))
}

export function totaisPagamento(p: Pick<PagamentoFolha, 'itens'>) {
  let proventos = 0
  let descontos = 0
  for (const i of p.itens) {
    if (i.tipo === 'provento') proventos += valorItem(i)
    else descontos += valorItem(i)
  }
  proventos = arred(proventos)
  descontos = arred(descontos)
  return { proventos, descontos, liquido: arred(proventos - descontos) }
}

/** Descrição curta do item: "5 dias × R$ 160,00" ou só o valor */
export function detalheItem(i: Pick<ItemPagamento, 'categoria' | 'descricao' | 'quantidade' | 'valor_unitario'>) {
  const cat = categoriaPorId[i.categoria]
  const q = Number(i.quantidade)
  const partes: string[] = []
  if (q !== 1 || cat?.unidade) {
    const unidade = cat?.unidade ? ` ${q === 1 ? cat.unidade.replace(/s$/, '') : cat.unidade}` : ''
    partes.push(`${formatarNumero(q)}${unidade} × ${formatarMoeda(i.valor_unitario)}`)
  }
  if (i.descricao) partes.push(i.descricao)
  return partes.join(' — ')
}

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export function formatarMoeda(v: number | null | undefined) {
  return moeda.format(Number(v ?? 0))
}

export function formatarNumero(v: number) {
  return Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 })
}

/** "R$ 1.234,56" / "1234,56" / "1234.56" → 1234.56 */
export function lerValor(texto: string): number {
  const limpo = texto.replace(/[R$\s]/g, '')
  if (!limpo) return 0
  const normal = limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo
  const n = Number(normal)
  return Number.isFinite(n) ? n : 0
}

export function periodoFolha(f: Pick<FolhaPagamento, 'semana_inicio' | 'semana_fim'>) {
  return `${formatarData(f.semana_inicio)} a ${formatarData(f.semana_fim)}`
}

export const formaPagamentoLabel: Record<FormaPagamento, string> = {
  pix: 'PIX',
  conta: 'Conta bancária',
  dinheiro: 'Dinheiro',
}

/** Texto da forma de pagamento para relação e recibo */
export function descreverPagamento(p: PagamentoFolha) {
  if (p.forma_pagamento === 'dinheiro') return 'Dinheiro'
  if (p.forma_pagamento === 'conta') {
    return [p.banco, p.agencia && `Ag. ${p.agencia}`, p.conta && `C/C ${p.conta}`].filter(Boolean).join(' · ') || 'Conta (sem dados)'
  }
  const tipo = p.pix_tipo ? rotuloTipoPix(p.pix_tipo) : 'PIX'
  return p.pix_chave ? `PIX ${tipo}: ${p.pix_chave}` : 'PIX (sem chave)'
}

/** Dados de pagamento copiados do cadastro do funcionário */
export function dadosPagamentoDoCadastro(f: Funcionario) {
  const temPix = !!f.pix_tipo && f.pix_tipo !== 'agencia_conta' && !!f.pix_chave
  const temConta = !!f.banco && !!f.conta
  return {
    forma_pagamento: (temPix ? 'pix' : temConta ? 'conta' : 'pix') as FormaPagamento,
    pix_tipo: temPix ? f.pix_tipo : null,
    pix_chave: temPix ? f.pix_chave : null,
    banco: f.banco,
    agencia: f.agencia,
    conta: f.conta,
    favorecido: f.pagamento_favorecido ?? null,
  }
}

// ---------- Valor por extenso ----------

const UNIDADES = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze',
  'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove']
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos',
  'oitocentos', 'novecentos']

function ate999(n: number): string {
  if (n === 0) return ''
  if (n === 100) return 'cem'
  const c = Math.floor(n / 100)
  const resto = n % 100
  const partes: string[] = []
  if (c) partes.push(CENTENAS[c])
  if (resto) {
    if (resto < 20) partes.push(UNIDADES[resto])
    else {
      const d = Math.floor(resto / 10)
      const u = resto % 10
      partes.push(u ? `${DEZENAS[d]} e ${UNIDADES[u]}` : DEZENAS[d])
    }
  }
  return partes.join(' e ')
}

function inteiroPorExtenso(n: number): string {
  if (n === 0) return 'zero'
  const milhoes = Math.floor(n / 1_000_000)
  const milhares = Math.floor((n % 1_000_000) / 1000)
  const resto = n % 1000
  const partes: string[] = []
  if (milhoes) partes.push(milhoes === 1 ? 'um milhão' : `${ate999(milhoes)} milhões`)
  if (milhares) partes.push(milhares === 1 ? 'mil' : `${ate999(milhares)} mil`)
  if (resto) partes.push(ate999(resto))
  if (partes.length === 1) return partes[0]
  // "e" antes do último grupo quando ele é < 100 ou centena redonda (ex.: mil e duzentos)
  const ultimo = partes.pop()!
  const usaE = resto > 0 && (resto < 100 || resto % 100 === 0)
  return `${partes.join(' ')}${usaE ? ' e ' : ' '}${ultimo}`
}

export function valorPorExtenso(valor: number): string {
  const total = Math.round(Math.abs(valor) * 100)
  const reais = Math.floor(total / 100)
  const centavos = total % 100
  const partes: string[] = []
  if (reais > 0 || centavos === 0) {
    const ext = inteiroPorExtenso(reais)
    const deReais = reais > 0 && reais % 1_000_000 === 0 ? ' de' : ''
    partes.push(`${ext}${deReais} ${reais === 1 ? 'real' : 'reais'}`)
  }
  if (centavos > 0) partes.push(`${inteiroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`)
  return partes.join(' e ')
}

// ---------- Planilha (CSV que abre no Excel) ----------

function celula(v: string | number | null | undefined) {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'number' ? v.toFixed(2).replace('.', ',') : String(v)
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function gerarCsvRelacao(
  folha: FolhaPagamento,
  grupos: Array<{ obra: string; pagamentos: PagamentoFolha[] }>
): Blob {
  const linhas: string[] = []
  linhas.push(celula(`Relação de pagamentos — semana ${periodoFolha(folha)}`))
  linhas.push(
    ['Obra', 'Nome', 'Função', 'CPF/CNPJ', 'Proventos', 'Descontos', 'Líquido', 'Forma', 'Tipo PIX', 'Chave PIX',
      'Banco', 'Agência', 'Conta', 'Favorecido', 'Detalhamento', 'Observação'].join(';')
  )
  for (const g of grupos) {
    for (const p of g.pagamentos) {
      const t = totaisPagamento(p)
      const detalhe = p.itens
        .map((i) => { const d = detalheItem(i); return `${i.tipo === 'desconto' ? '(-) ' : ''}${rotuloCategoria(i.categoria)}${d ? ` (${d})` : ''} = ${formatarMoeda(valorItem(i))}` })
        .join(' | ')
      linhas.push(
        [g.obra, p.nome, p.funcao, formatarDocumento(p.documento), t.proventos, t.descontos, t.liquido, formaPagamentoLabel[p.forma_pagamento],
          rotuloTipoPix(p.pix_tipo), p.pix_chave, p.banco, p.agencia,
          p.conta, p.favorecido, detalhe, p.observacao]
          .map(celula)
          .join(';')
      )
    }
    const sub = arred(g.pagamentos.reduce((s, p) => s + totaisPagamento(p).liquido, 0))
    linhas.push(['', `SUBTOTAL ${g.obra}`, '', '', '', '', sub].map(celula).join(';'))
  }
  const total = arred(grupos.flatMap((g) => g.pagamentos).reduce((s, p) => s + totaisPagamento(p).liquido, 0))
  linhas.push(['', 'TOTAL GERAL', '', '', '', '', total].map(celula).join(';'))
  // BOM para o Excel reconhecer acentos
  return new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' })
}

export function baixarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

// ---------- Usados pela tela e pelos PDFs ----------

export interface GrupoObra {
  obra: string
  pagamentos: PagamentoFolha[]
}

export interface LinhaResumoContabil {
  nome: string
  obra: string
  tipoContrato: string
  quantidades: Record<string, { quantidade: number; valor: number }>
}

/** Categorias que podem ter reflexo na folha (resumo para a contabilidade) */
export const CATEGORIAS_CONTABEIS = CATEGORIAS.filter((c) => c.contabilidade)

/** CPF (11 dígitos) ou CNPJ (14) com pontuação; outros formatos ficam como estão */
export function formatarDocumento(doc: string | null | undefined): string {
  if (!doc) return ''
  const d = doc.replace(/\D/g, '')
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
  return doc
}

export function rotuloTipoPix(tipo: string | null | undefined): string {
  if (!tipo) return ''
  return tipoChavePixLabel[tipo as TipoChavePix] ?? tipo.toUpperCase()
}
