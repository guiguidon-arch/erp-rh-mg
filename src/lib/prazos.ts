// Prazos trabalhistas calculados a partir do cadastro: contrato de experiência,
// férias, checklist de admissão e desligamento. Tudo aqui é cálculo puro
// (sem banco), para ser usado tanto na ficha do funcionário quanto no Início.

import { obraEhEscritorio } from './funcionarioUi'
import type { CategoriaDocumento, FeriasFuncionario, Funcionario, TipoDocumentoAssinatura } from './types'

// ---------- datas (sempre "aaaa-mm-dd", sem fuso horário) ----------

export function hojeISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function paraData(iso: string): Date {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d))
}

function paraIso(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function somarDias(iso: string, dias: number): string {
  const d = paraData(iso)
  d.setUTCDate(d.getUTCDate() + dias)
  return paraIso(d)
}

function somarAnos(iso: string, anos: number): string {
  const d = paraData(iso)
  const dia = d.getUTCDate()
  d.setUTCFullYear(d.getUTCFullYear() + anos)
  // 29/02 + 1 ano vira 28/02 (e não 01/03)
  if (d.getUTCDate() !== dia) d.setUTCDate(0)
  return paraIso(d)
}

export function diasEntre(deIso: string, ateIso: string): number {
  return Math.round((paraData(ateIso).getTime() - paraData(deIso).getTime()) / 86_400_000)
}

// Quem tem experiência e férias CLT no cadastro da empresa
export function ehCltOuDiarista(f: Pick<Funcionario, 'tipo_contrato'>): boolean {
  return f.tipo_contrato === 'CLT' || f.tipo_contrato === 'Diarista'
}

// ---------- contrato de experiência ----------
// 45 dias contados a partir da admissão (o dia da admissão é o 1º dia),
// prorrogável uma única vez por mais 45 (total de 90 — art. 445 da CLT).

export const DIAS_EXPERIENCIA = 45
export const AVISO_EXPERIENCIA_DIAS = 10

export type SituacaoExperiencia =
  | { tipo: 'nao_se_aplica' }
  | { tipo: 'efetivado'; desde: string; automatico: boolean }
  | { tipo: 'em_curso'; fim: string; prorrogada: boolean; diasRestantes: number; podeProrrogar: boolean }
  | { tipo: 'vencida_sem_decisao'; fim: string; diasDesdeFim: number }

export function situacaoExperiencia(
  f: Pick<Funcionario, 'tipo_contrato' | 'data_admissao' | 'status' | 'experiencia_prorrogada' | 'experiencia_efetivado_em'>,
  hoje = hojeISO()
): SituacaoExperiencia {
  if (!ehCltOuDiarista(f) || !f.data_admissao || f.status === 'desligado') return { tipo: 'nao_se_aplica' }
  if (f.experiencia_efetivado_em) return { tipo: 'efetivado', desde: f.experiencia_efetivado_em, automatico: false }

  const fim1 = somarDias(f.data_admissao, DIAS_EXPERIENCIA - 1)
  const fim2 = somarDias(f.data_admissao, DIAS_EXPERIENCIA * 2 - 1)

  // Passou de 90 dias: de qualquer forma já é contrato por prazo indeterminado
  if (hoje > fim2) return { tipo: 'efetivado', desde: somarDias(fim2, 1), automatico: true }

  if (f.experiencia_prorrogada) {
    return { tipo: 'em_curso', fim: fim2, prorrogada: true, diasRestantes: diasEntre(hoje, fim2), podeProrrogar: false }
  }
  if (hoje <= fim1) {
    return { tipo: 'em_curso', fim: fim1, prorrogada: false, diasRestantes: diasEntre(hoje, fim1), podeProrrogar: true }
  }
  // Fim dos 45 dias passou sem prorrogação: se continuou trabalhando, o
  // contrato já virou por prazo indeterminado — falta só confirmar no sistema
  return { tipo: 'vencida_sem_decisao', fim: fim1, diasDesdeFim: diasEntre(fim1, hoje) }
}

// ---------- férias ----------
// A cada 12 meses de trabalho (período aquisitivo) nascem 30 dias de férias,
// que devem ser gozados nos 12 meses seguintes (período concessivo, art. 134).
// Dias gozados depois desse prazo são pagos em dobro (art. 137).

export const AVISO_FERIAS_DIAS = 60

export type SituacaoPeriodo = 'em_aquisicao' | 'quitado' | 'a_vencer' | 'vence_em_breve' | 'vencido'

export interface PeriodoFerias {
  inicio: string
  fim: string
  /** Último dia para as férias terminarem sem pagamento em dobro */
  limite: string
  gozados: number
  saldo: number
  /** Último dia para começar a gozar o saldo inteiro dentro do prazo */
  iniciarAte: string
  situacao: SituacaoPeriodo
}

export function periodosFerias(
  f: Pick<Funcionario, 'tipo_contrato' | 'data_admissao' | 'status' | 'desligamento_data'>,
  ferias: Pick<FeriasFuncionario, 'periodo_aquisitivo_inicio' | 'dias'>[],
  hoje = hojeISO()
): PeriodoFerias[] {
  if (!ehCltOuDiarista(f) || !f.data_admissao) return []
  const ate = f.status === 'desligado' && f.desligamento_data ? f.desligamento_data : hoje

  const periodos: PeriodoFerias[] = []
  for (let i = 0; i < 60; i++) {
    const inicio = somarAnos(f.data_admissao, i)
    if (inicio > ate) break
    const fim = somarDias(somarAnos(f.data_admissao, i + 1), -1)
    const limite = somarDias(somarAnos(f.data_admissao, i + 2), -1)
    const gozados = ferias.filter((x) => x.periodo_aquisitivo_inicio === inicio).reduce((s, x) => s + x.dias, 0)
    const saldo = Math.max(0, 30 - gozados)

    let situacao: SituacaoPeriodo
    if (fim >= hoje) situacao = 'em_aquisicao'
    else if (saldo === 0) situacao = 'quitado'
    else if (limite < hoje) situacao = 'vencido'
    else if (diasEntre(hoje, limite) <= AVISO_FERIAS_DIAS) situacao = 'vence_em_breve'
    else situacao = 'a_vencer'

    periodos.push({ inicio, fim, limite, gozados, saldo, iniciarAte: somarDias(limite, -(saldo - 1)), situacao })
  }
  return periodos
}

// ---------- desligamento ----------
// As verbas rescisórias devem ser pagas em até 10 dias contados do término
// do contrato (art. 477, §6º da CLT). Com aviso trabalhado, o término é o
// último dia do aviso — por isso a data registrada é o último dia de trabalho.

export function prazoPagamentoRescisao(dataTermino: string): string {
  return somarDias(dataTermino, 10)
}

// ---------- checklists ----------

/** O checklist de admissão só "cobra" (selo/alerta) quem entrou nos últimos 6 meses */
export const DIAS_COBRAR_ADMISSAO = 180

export function admissaoRecente(f: Pick<Funcionario, 'data_admissao' | 'status'>, hoje = hojeISO()): boolean {
  return f.status !== 'desligado' && Boolean(f.data_admissao) && diasEntre(f.data_admissao!, hoje) <= DIAS_COBRAR_ADMISSAO
}

export interface ItemChecklist {
  chave: string
  rotulo: string
  ok: boolean
  dica?: string
  /** Aba da ficha onde se resolve o item */
  aba?: 'dados' | 'documentos' | 'epis' | 'contrato' | 'admissao'
}

type DocResumo = { categoria: CategoriaDocumento }
type EnvioResumo = { tipo_documento: TipoDocumentoAssinatura; status: string }

/**
 * Documento conta como pronto se foi assinado pela Autentique OU se a via
 * assinada em papel foi anexada na categoria correspondente.
 */
function assinado(tipo: TipoDocumentoAssinatura, documentos: DocResumo[], envios: EnvioResumo[]): boolean {
  const categoria: Record<TipoDocumentoAssinatura, CategoriaDocumento> = {
    ficha_registro: 'ficha_registro',
    contrato_experiencia: 'contrato_experiencia',
    contrato_prestacao: 'contrato_prestacao_servicos',
    ficha_epi: 'ficha_epi',
    recibo_pagamento: 'recibo_pagamento',
  }
  return (
    envios.some((e) => e.tipo_documento === tipo && e.status === 'assinado') ||
    documentos.some((d) => d.categoria === categoria[tipo])
  )
}

export function checklistAdmissao(
  f: Funcionario & { obra?: { nome: string } | null },
  documentos: DocResumo[],
  envios: EnvioResumo[]
): ItemChecklist[] {
  const tem = (c: CategoriaDocumento) => documentos.some((d) => d.categoria === c)
  const clt = ehCltOuDiarista(f)
  const emObra = Boolean(f.obra_id) && !obraEhEscritorio(f.obra?.nome)
  const dicaAssinatura = 'Assine pela Autentique ou anexe a via assinada em papel'
  const itens: ItemChecklist[] = [
    {
      chave: 'ficha',
      rotulo: 'Ficha de cadastro assinada',
      ok: assinado('ficha_registro', documentos, envios),
      dica: dicaAssinatura,
      aba: 'documentos',
    },
  ]

  if (clt) {
    itens.push({
      chave: 'contrato',
      rotulo: 'Contrato de experiência assinado',
      ok: assinado('contrato_experiencia', documentos, envios),
      dica: dicaAssinatura,
      aba: 'documentos',
    })
  } else if (f.tipo_contrato === 'Empreita') {
    itens.push({
      chave: 'contrato',
      rotulo: 'Contrato de prestação de serviços assinado',
      ok: assinado('contrato_prestacao', documentos, envios),
      dica: dicaAssinatura,
      aba: 'documentos',
    })
  } else if (f.tipo_contrato === 'Estágio') {
    itens.push({
      chave: 'contrato',
      rotulo: 'Termo de compromisso de estágio anexado',
      ok: tem('contrato'),
      dica: 'Anexe na categoria "Contrato"',
      aba: 'documentos',
    })
  }

  if (emObra && f.tipo_contrato !== 'Estágio') {
    itens.push({
      chave: 'epi',
      rotulo: 'Ficha de EPI assinada',
      ok: assinado('ficha_epi', documentos, envios),
      dica: 'Cadastre os EPIs entregues e envie a ficha para assinatura',
      aba: 'documentos',
    })
  }

  itens.push(
    { chave: 'rg_cpf', rotulo: 'RG e CPF anexados', ok: tem('rg_cpf'), dica: 'Categoria "RG/CPF"', aba: 'documentos' },
    {
      chave: 'comprovante',
      rotulo: 'Comprovante de residência anexado',
      ok: tem('comprovante'),
      dica: 'Categoria "Comprovante"',
      aba: 'documentos',
    }
  )

  if (clt) {
    itens.push(
      { chave: 'aso', rotulo: 'ASO admissional anexado', ok: tem('aso'), dica: 'Categoria "ASO"', aba: 'documentos' },
      {
        chave: 'ctps_pis',
        rotulo: 'CTPS e PIS informados',
        ok: Boolean(f.ctps_numero && f.pis),
        dica: 'Preencha em Editar → Documentos',
        aba: 'dados',
      }
    )
  }

  itens.push(
    {
      chave: 'banco',
      rotulo: 'Dados bancários ou PIX',
      ok: Boolean((f.banco && f.agencia && f.conta) || (f.pix_tipo && (f.pix_chave || f.pix_tipo === 'agencia_conta'))),
      dica: 'Preencha em Editar → Dados bancários',
      aba: 'dados',
    },
    {
      chave: 'contabilidade',
      rotulo: 'Enviado à contabilidade',
      ok: Boolean(f.enviado_contabilidade_em),
      dica: 'Use "Ver prévia do e-mail" logo abaixo',
      aba: 'admissao',
    }
  )
  return itens
}

export function checklistDesligamento(
  f: Funcionario,
  epis: Array<{ data_devolucao: string | null }>
): ItemChecklist[] {
  const itens: ItemChecklist[] = [
    {
      chave: 'verbas',
      rotulo: 'Verbas rescisórias pagas',
      ok: Boolean(f.desligamento_verbas_pagas_em),
      dica: f.desligamento_data ? `Prazo: ${prazoPagamentoRescisao(f.desligamento_data)}` : undefined,
    },
    { chave: 'aso', rotulo: 'ASO demissional feito', ok: f.desligamento_aso_ok },
  ]
  if (epis.length > 0) {
    const pendentes = epis.filter((e) => !e.data_devolucao).length
    itens.push({
      chave: 'epi',
      rotulo: 'EPIs devolvidos',
      ok: pendentes === 0,
      dica: pendentes > 0 ? `${pendentes} item(ns) sem devolução registrada` : undefined,
      aba: 'epis',
    })
  }
  itens.push({
    chave: 'contabilidade',
    rotulo: 'Desligamento enviado à contabilidade',
    ok: Boolean(f.desligamento_enviado_contabilidade_em),
  })
  return itens
}

// ---------- alertas para o Início ----------

export interface AlertaPrazo {
  chave: string
  titulo: string
  data: string
  vencido: boolean
  aba: 'contrato' | 'admissao'
}

export function alertasDoFuncionario(
  f: Funcionario,
  ferias: Pick<FeriasFuncionario, 'periodo_aquisitivo_inicio' | 'dias'>[],
  hoje = hojeISO()
): AlertaPrazo[] {
  const alertas: AlertaPrazo[] = []

  const exp = situacaoExperiencia(f, hoje)
  if (exp.tipo === 'em_curso' && exp.diasRestantes <= AVISO_EXPERIENCIA_DIAS) {
    alertas.push({
      chave: `exp-${f.id}`,
      titulo: exp.prorrogada ? 'Fim da experiência (prorrogada)' : 'Fim dos 45 dias de experiência',
      data: exp.fim,
      vencido: false,
      aba: 'contrato',
    })
  } else if (exp.tipo === 'vencida_sem_decisao') {
    alertas.push({
      chave: `exp-${f.id}`,
      titulo:
        f.tipo_contrato === 'Diarista'
          ? 'Experiência terminou: efetivar ou passar para empreita'
          : 'Experiência terminou: confirmar efetivação',
      data: exp.fim,
      vencido: true,
      aba: 'contrato',
    })
  }

  if (f.status !== 'desligado') {
    const periodos = periodosFerias(f, ferias, hoje)
    // Vencidos viram um alerta só (cadastros antigos podem ter vários sem registro)
    const vencidos = periodos.filter((p) => p.situacao === 'vencido')
    if (vencidos.length > 0) {
      alertas.push({
        chave: `ferias-vencidas-${f.id}`,
        titulo:
          vencidos.length === 1
            ? `Férias vencidas sem registro (${vencidos[0].saldo} dias)`
            : `Férias vencidas sem registro (${vencidos.length} períodos)`,
        data: vencidos[0].limite,
        vencido: true,
        aba: 'contrato',
      })
    }
    for (const p of periodos.filter((x) => x.situacao === 'vence_em_breve')) {
      alertas.push({
        chave: `ferias-${f.id}-${p.inicio}`,
        titulo: `Férias: iniciar ${p.saldo} dias até`,
        data: p.iniciarAte,
        vencido: false,
        aba: 'contrato',
      })
    }
  }

  if (f.status === 'desligado' && f.desligamento_data && !f.desligamento_verbas_pagas_em) {
    const prazo = prazoPagamentoRescisao(f.desligamento_data)
    alertas.push({
      chave: `resc-${f.id}`,
      titulo: 'Pagar verbas rescisórias',
      data: prazo,
      vencido: prazo < hoje,
      aba: 'contrato',
    })
  }

  return alertas
}
