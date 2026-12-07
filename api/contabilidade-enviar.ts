import { exigirUsuarioLogado } from './_auth.js'
import { tokenMicrosoft } from './_sharepoint.js'
import { clienteAdmin } from './_sincronizar.js'

export const maxDuration = 60

/**
 * E-mail para a contabilidade com os dados do funcionário (admissão ou
 * desligamento) e, na admissão, os documentos anexados no ERP.
 *
 * { funcionarioId, tipo: 'admissao' | 'desligamento', enviar: false } → só a prévia
 * { ..., enviar: true } → envia pelo Microsoft Graph (conta EMAIL_REMETENTE)
 *
 * Variáveis na Vercel:
 *   EMAIL_REMETENTE      caixa de e-mail da empresa que envia (ex.: rh@empresa.com.br)
 *   EMAIL_CONTABILIDADE  destinatário(s), separados por vírgula
 *   EMAIL_COPIA          (opcional) cópia, separados por vírgula
 * O aplicativo do Entra (o mesmo do SharePoint) precisa da permissão de
 * aplicativo Mail.Send com consentimento de administrador.
 */

// O Graph aceita até ~4 MB por mensagem; base64 aumenta 1/3 → limite de 2,8 MB em arquivos
const LIMITE_ANEXOS_BYTES = 2_800_000

const categoriaLabel: Record<string, string> = {
  contrato: 'Contrato',
  rg_cpf: 'RG-CPF',
  atestado: 'Atestado',
  comprovante: 'Comprovante de residência',
  aso: 'ASO',
  cnh: 'CNH',
  ficha_registro: 'Ficha de cadastro',
  contrato_experiencia: 'Contrato de experiência',
  contrato_prestacao_servicos: 'Contrato de prestação de serviços',
  ficha_epi: 'Ficha de EPI',
  outro: 'Outro',
}
// Ordem de prioridade dos anexos (se não couber tudo, ficam os primeiros)
const ordemCategorias = [
  'ficha_registro',
  'contrato_experiencia',
  'contrato_prestacao_servicos',
  'contrato',
  'rg_cpf',
  'comprovante',
  'aso',
  'cnh',
  'ficha_epi',
  'atestado',
  'outro',
]

const tiposPorExtensao: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  webp: 'image/webp',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

const tipoDesligamentoLabel: Record<string, string> = {
  pedido: 'Pedido de demissão',
  sem_justa_causa: 'Dispensa sem justa causa',
  justa_causa: 'Dispensa por justa causa',
  termino_experiencia: 'Término do contrato de experiência',
  acordo: 'Acordo entre as partes (art. 484-A)',
}
const avisoLabel: Record<string, string> = {
  trabalhado: 'Trabalhado',
  indenizado: 'Indenizado',
  dispensado: 'Dispensado / não se aplica',
}

function lista(valor: string | undefined): string[] {
  return (valor ?? '')
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function data(v: unknown): string {
  if (!v) return '—'
  const [a, m, d] = String(v).slice(0, 10).split('-')
  return d && m && a ? `${d}/${m}/${a}` : String(v)
}

function cpf(v: unknown): string {
  const d = String(v ?? '').replace(/\D/g, '')
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d || '—'
}

function simNao(v: unknown): string {
  return v === true ? 'Sim' : v === false ? 'Não' : '—'
}

function dinheiro(v: unknown): string {
  return v == null ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

function tabela(titulo: string, linhas: Array<[string, string]>): string {
  const corpo = linhas
    .map(
      ([rotulo, valor]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#6b6375;vertical-align:top;white-space:nowrap">${esc(rotulo)}</td><td style="padding:4px 0">${esc(valor || '—')}</td></tr>`
    )
    .join('')
  return `<h3 style="margin:18px 0 6px;font-size:15px;color:#7a5410">${esc(titulo)}</h3><table style="border-collapse:collapse;font-size:14px">${corpo}</table>`
}

type Func = Record<string, any>

function htmlAdmissao(f: Func, dependentes: Func[], anexos: Array<{ nome: string; incluido: boolean }>): string {
  const pix = !f.pix_tipo ? '—' : f.pix_tipo === 'agencia_conta' ? 'Agência e conta' : `${f.pix_tipo}: ${f.pix_chave ?? '—'}`
  const partes = [
    `<p>Olá,</p><p>Segue a admissão de <strong>${esc(f.nome)}</strong> para registro.</p>`,
    tabela('Dados pessoais', [
      ['Nome', f.nome],
      ['CPF', cpf(f.cpf)],
      ['RG', [f.rg, f.rg_orgao_emissor].filter(Boolean).join(' — ')],
      ['Nascimento', data(f.data_nascimento)],
      ['Local de nascimento', f.local_nascimento],
      ['Nacionalidade', f.nacionalidade],
      ['Sexo', f.sexo],
      ['Estado civil', f.estado_civil],
      ['Raça/cor', f.raca_cor],
      ['Escolaridade', f.escolaridade],
      ['Nome da mãe', f.nome_mae],
      ['Nome do pai', f.nome_pai],
      ['Endereço', f.endereco],
      ['Telefone', f.telefone],
      ['E-mail', f.email],
    ]),
    tabela('Documentos', [
      ['CTPS', [f.ctps_numero, f.ctps_serie && `série ${f.ctps_serie}`, f.ctps_uf].filter(Boolean).join(' ')],
      ['PIS/PASEP', f.pis],
      ['Título de eleitor', f.titulo_eleitor],
      ['CNH', f.cnh_numero ? `${f.cnh_numero} cat. ${f.cnh_categoria ?? '—'} — validade ${data(f.cnh_data_vencimento)}` : ''],
    ]),
    tabela('Contrato', [
      ['Tipo de contrato', f.tipo_contrato],
      ['Admissão', data(f.data_admissao)],
      ['Função', f.cargo],
      ['Departamento', f.departamento],
      ['Salário', dinheiro(f.salario)],
      ['Jornada', f.jornada],
      ['Obra', f.obra?.nome ?? 'Escritório / sem obra'],
      ['Vale-transporte', f.vale_transporte == null ? '—' : f.vale_transporte ? `Sim (${f.tipo_transporte ?? '—'})` : 'Não'],
    ]),
    tabela('Dados bancários', [
      ['Banco', f.banco],
      ['Agência / conta', f.agencia || f.conta ? `${f.agencia ?? '—'} / ${f.conta ?? '—'}` : ''],
      ['Tipo de conta', f.tipo_conta],
      ['PIX', pix],
    ]),
  ]
  if (f.estado_civil === 'Casado(a)' || f.estado_civil === 'União Estável') {
    partes.push(
      tabela('Cônjuge', [
        ['CPF', cpf(f.conjuge_cpf)],
        ['Nascimento', data(f.conjuge_data_nascimento)],
        ['Trabalha', simNao(f.conjuge_trabalha)],
        ['Dependente de IR', simNao(f.conjuge_dependente_ir)],
      ])
    )
  }
  if (dependentes.length > 0) {
    partes.push(
      tabela(
        'Dependentes',
        dependentes.map((d) => [
          d.nome,
          [d.parentesco, `nasc. ${data(d.data_nascimento)}`, d.cpf && `CPF ${cpf(d.cpf)}`, `IR: ${simNao(d.dependente_ir)}`]
            .filter(Boolean)
            .join(' · '),
        ])
      )
    )
  }
  const fora = anexos.filter((a) => !a.incluido)
  partes.push(
    `<p style="margin-top:18px">Documentos em anexo: ${anexos.filter((a) => a.incluido).length}.${
      fora.length > 0
        ? ` Não couberam no e-mail (estão na pasta do colaborador no SharePoint): ${fora.map((a) => esc(a.nome)).join(', ')}.`
        : ''
    }</p>`
  )
  return partes.join('')
}

function htmlDesligamento(f: Func): string {
  const prazo = f.desligamento_data ? data(somarDias(f.desligamento_data, 10)) : '—'
  return [
    `<p>Olá,</p><p>Informamos o desligamento de <strong>${esc(f.nome)}</strong>. Por favor, providenciem o cálculo da rescisão.</p>`,
    tabela('Desligamento', [
      ['Nome', f.nome],
      ['CPF', cpf(f.cpf)],
      ['PIS/PASEP', f.pis],
      ['Função', f.cargo],
      ['Tipo de contrato', f.tipo_contrato],
      ['Admissão', data(f.data_admissao)],
      ['Último dia de contrato', data(f.desligamento_data)],
      ['Tipo de desligamento', tipoDesligamentoLabel[f.desligamento_tipo] ?? '—'],
      ['Aviso prévio', avisoLabel[f.desligamento_aviso] ?? '—'],
      ['Prazo para pagamento das verbas', `${prazo} (art. 477, §6º)`],
      ['Salário atual', dinheiro(f.salario)],
      ['Observação', f.desligamento_observacao],
    ]),
  ].join('')
}

function corpoCompleto(conteudo: string): string {
  return `<!DOCTYPE html><html><body style="font-family:Segoe UI,Arial,sans-serif;color:#1f1d24;line-height:1.45">${conteudo}<p style="margin-top:24px;color:#6b6375;font-size:12px">Enviado pelo ERP RH da M&amp;G.</p></body></html>`
}

export default async function handler(
  req: {
    method?: string
    body?: { funcionarioId?: unknown; tipo?: unknown; enviar?: unknown }
    headers?: Record<string, string | string[] | undefined>
  },
  res: any
) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido.' })
    return
  }
  const usuario = await exigirUsuarioLogado(req, res)
  if (!usuario) return

  const funcionarioId = typeof req.body?.funcionarioId === 'string' ? req.body.funcionarioId : ''
  const tipo = req.body?.tipo === 'desligamento' ? 'desligamento' : req.body?.tipo === 'admissao' ? 'admissao' : null
  const enviar = req.body?.enviar === true
  if (!funcionarioId || !tipo) {
    res.status(400).json({ error: 'funcionarioId e tipo são obrigatórios.' })
    return
  }

  try {
    const supabase = clienteAdmin()
    const { data: f, error } = await supabase.from('funcionarios').select('*, obra:obras(nome)').eq('id', funcionarioId).single()
    if (error || !f) throw new Error(`Funcionário não encontrado: ${error?.message ?? ''}`)
    if (tipo === 'desligamento' && !f.desligamento_data) {
      res.status(400).json({ error: 'Registre o desligamento (tipo e último dia) antes de enviar.' })
      return
    }

    // Anexos (só na admissão)
    const anexos: Array<{ nome: string; tamanhoKb: number; incluido: boolean; motivo?: string }> = []
    const arquivos: Array<{ name: string; contentType: string; contentBytes: string }> = []
    let dependentes: Func[] = []
    if (tipo === 'admissao') {
      const [{ data: docs }, { data: deps }] = await Promise.all([
        supabase.from('documentos_funcionario').select('categoria, nome_arquivo, storage_path').eq('funcionario_id', funcionarioId),
        supabase.from('dependentes').select('*').eq('funcionario_id', funcionarioId).order('nome'),
      ])
      dependentes = deps ?? []
      const ordenados = [...(docs ?? [])].sort(
        (a, b) => ordemCategorias.indexOf(a.categoria) - ordemCategorias.indexOf(b.categoria)
      )
      let total = 0
      for (const doc of ordenados) {
        const nome = `${categoriaLabel[doc.categoria] ?? 'Documento'} - ${doc.nome_arquivo}`
        const { data: arquivo } = await supabase.storage.from('documentos-funcionarios').download(doc.storage_path)
        if (!arquivo) {
          anexos.push({ nome, tamanhoKb: 0, incluido: false, motivo: 'arquivo não encontrado' })
          continue
        }
        const bytes = Buffer.from(await arquivo.arrayBuffer())
        const tamanhoKb = Math.ceil(bytes.length / 1024)
        if (total + bytes.length > LIMITE_ANEXOS_BYTES) {
          anexos.push({ nome, tamanhoKb, incluido: false, motivo: 'não coube no e-mail' })
          continue
        }
        total += bytes.length
        anexos.push({ nome, tamanhoKb, incluido: true })
        const extensao = doc.nome_arquivo.split('.').pop()?.toLowerCase() ?? ''
        arquivos.push({
          name: nome,
          contentType: tiposPorExtensao[extensao] ?? 'application/octet-stream',
          contentBytes: bytes.toString('base64'),
        })
      }
    }

    const assunto =
      tipo === 'admissao'
        ? `Admissão — ${f.nome}${f.data_admissao ? ` (início ${data(f.data_admissao)})` : ''}`
        : `Desligamento — ${f.nome} (último dia ${data(f.desligamento_data)})`
    const html = corpoCompleto(tipo === 'admissao' ? htmlAdmissao(f, dependentes, anexos) : htmlDesligamento(f))

    const para = lista(process.env.EMAIL_CONTABILIDADE)
    const copia = lista(process.env.EMAIL_COPIA)
    const remetente = process.env.EMAIL_REMETENTE
    const faltando = [
      !remetente && 'EMAIL_REMETENTE',
      para.length === 0 && 'EMAIL_CONTABILIDADE',
      !process.env.SHAREPOINT_CLIENT_SECRET && 'SHAREPOINT_CLIENT_SECRET',
    ].filter((x): x is string => Boolean(x))
    const configurado = faltando.length === 0

    if (!enviar) {
      res.status(200).json({ configurado, faltando, para, copia, assunto, html, anexos, enviado: false })
      return
    }
    if (!configurado) {
      res.status(400).json({ error: `Envio de e-mail não configurado. Falta na Vercel: ${faltando.join(', ')}.` })
      return
    }

    const token = await tokenMicrosoft()
    const resposta = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(remetente!)}/sendMail`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          subject: assunto,
          body: { contentType: 'HTML', content: html },
          toRecipients: para.map((address) => ({ emailAddress: { address } })),
          ccRecipients: copia.map((address) => ({ emailAddress: { address } })),
          attachments: arquivos.map((a) => ({ '@odata.type': '#microsoft.graph.fileAttachment', ...a })),
        },
        saveToSentItems: true,
      }),
    })
    if (!resposta.ok) {
      const detalhe = (await resposta.json().catch(() => ({}))) as { error?: { code?: string; message?: string } }
      const semPermissao = resposta.status === 403 || detalhe.error?.code === 'ErrorAccessDenied'
      throw new Error(
        semPermissao
          ? 'A Microsoft recusou o envio: falta a permissão Mail.Send (de aplicativo, com consentimento de admin) no aplicativo do Entra.'
          : `A Microsoft recusou o envio: ${detalhe.error?.message ?? resposta.status}`
      )
    }

    const agora = new Date().toISOString()
    const coluna = tipo === 'admissao' ? 'enviado_contabilidade_em' : 'desligamento_enviado_contabilidade_em'
    await supabase.from('funcionarios').update({ [coluna]: agora }).eq('id', funcionarioId)
    await supabase.from('auditoria').insert({
      usuario_id: usuario.id || null,
      usuario_email: usuario.email,
      acao: 'enviar_contabilidade',
      tabela: 'funcionarios',
      registro_id: funcionarioId,
      funcionario_id: funcionarioId,
      descricao: `${assunto} → ${para.join(', ')} (${arquivos.length} anexo(s))`,
    })

    res.status(200).json({ configurado, faltando, para, copia, assunto, html, anexos, enviado: true, enviadoEm: agora })
  } catch (erro) {
    res.status(500).json({ error: erro instanceof Error ? erro.message : 'Erro ao montar o e-mail.' })
  }
}
