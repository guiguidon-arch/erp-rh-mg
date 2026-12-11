import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { formatarCpf } from '../../lib/cpf'
import { formatarData } from '../../lib/formatters'
import { categoriaLabel, nomeSeguroParaStorage, statusVencimento } from '../../lib/documentos'
import { EPIS_PADRAO } from '../../lib/episPadrao'
import { gerarBlobPdf, gerarEAbrirPdf, type ModelosPdf } from '../../lib/gerarPdf'
import {
  copiarDocumentosParaSharePoint,
  enviarParaAssinatura,
  sincronizarAssinaturas,
  telefoneParaWhatsapp,
  type Signatario,
} from '../../lib/autentique'
import { EMPRESA } from '../../lib/empresa'
import {
  ArrowLeft,
  Briefcase,
  Download,
  FileSignature,
  FolderOpen,
  HardHat,
  Heart,
  History,
  IdCard,
  Landmark,
  ListChecks,
  Mail,
  PackageCheck,
  Paperclip,
  Pencil,
  Phone,
  Trash2,
  Undo2,
  User,
  Users,
} from 'lucide-react'
import { CampoArquivo } from '../../components/CampoArquivo'
import { classeStatus, iniciais as calcularIniciais, obraEhEscritorio, statusLabel } from '../../lib/funcionarioUi'
import { cpfValido } from '../../lib/cpf'
import { registrarAcesso } from '../../lib/auditoria'
import { admissaoRecente, alertasDoFuncionario, checklistAdmissao, hojeISO } from '../../lib/prazos'
import { AbaAdmissao } from './AbaAdmissao'
import { AbaContrato } from './AbaContrato'
import type {
  CategoriaDocumento,
  Dependente,
  DocumentoFuncionario,
  EnvioAssinatura,
  EpiFuncionario,
  FeriasFuncionario,
  FuncionarioComObra,
  HistoricoFuncionario,
  TipoDocumentoAssinatura,
} from '../../lib/types'
import { tipoChavePixLabel, tipoDesligamentoLabel } from '../../lib/types'

const tipoDocumentoLabel: Record<TipoDocumentoAssinatura, string> = {
  ficha_registro: 'Ficha de Cadastro de Empregado',
  contrato_experiencia: 'Contrato de Experiência',
  contrato_prestacao: 'Contrato de Prestação de Serviços',
  ficha_epi: 'Ficha de EPI',
  recibo_pagamento: 'Recibo de Pagamento',
}

const statusAssinaturaLabel: Record<EnvioAssinatura['status'], string> = {
  enviado: 'Aguardando assinatura',
  assinado: 'Assinado',
  rejeitado: 'Rejeitado',
}

type Aba = 'dados' | 'admissao' | 'documentos' | 'contrato' | 'dependentes' | 'epis' | 'historico'
const ABAS_VALIDAS: Aba[] = ['dados', 'admissao', 'documentos', 'contrato', 'dependentes', 'epis', 'historico']

const tipoHistoricoLabel: Record<HistoricoFuncionario['tipo'], string> = {
  promocao: 'Mudança de função',
  reajuste_salarial: 'Reajuste salarial',
  mudanca_obra: 'Mudança de obra',
  mudanca_status: 'Mudança de status',
  mudanca_tipo_contrato: 'Mudança de tipo de contrato',
  outro: 'Outro',
}

export default function FuncionarioDetalhes() {
  const { id } = useParams()
  const navigate = useNavigate()

  // A aba fica no endereço (?aba=documentos), então F5 e "voltar" mantêm a aba aberta
  const [parametros, setParametros] = useSearchParams()
  const abaUrl = parametros.get('aba') as Aba | null
  const aba: Aba = abaUrl && ABAS_VALIDAS.includes(abaUrl) ? abaUrl : 'dados'
  function trocarAba(nova: Aba) {
    setParametros(nova === 'dados' ? {} : { aba: nova }, { replace: true })
  }

  const [funcionario, setFuncionario] = useState<FuncionarioComObra | null>(null)
  const [dependentes, setDependentes] = useState<Dependente[]>([])
  const [documentos, setDocumentos] = useState<DocumentoFuncionario[]>([])
  const [epis, setEpis] = useState<EpiFuncionario[]>([])
  const [historico, setHistorico] = useState<HistoricoFuncionario[]>([])
  const [envios, setEnvios] = useState<EnvioAssinatura[]>([])
  const [ferias, setFerias] = useState<FeriasFuncionario[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [gerandoPdf, setGerandoPdf] = useState<string | null>(null)
  const [enviandoAssinatura, setEnviandoAssinatura] = useState<string | null>(null)
  const [conferindo, setConferindo] = useState(false)
  // Aviso da seção de assinaturas (não usa setError, que trocaria a página toda pela mensagem)
  const [avisoAssinatura, setAvisoAssinatura] = useState<string | null>(null)
  const [meioEnvio, setMeioEnvio] = useState<'email' | 'whatsapp'>('email')

  const [novoEpiTipo, setNovoEpiTipo] = useState('')
  const [novoEpiQuantidade, setNovoEpiQuantidade] = useState('1')
  const [novoEpiCa, setNovoEpiCa] = useState('')
  const [novoEpiFabricante, setNovoEpiFabricante] = useState('')
  const [novoEpiEntrega, setNovoEpiEntrega] = useState(() => new Date().toISOString().slice(0, 10))
  const [adicionandoEpisPadrao, setAdicionandoEpisPadrao] = useState(false)
  const [mostrarListaPadrao, setMostrarListaPadrao] = useState(false)
  const [episPadraoMarcados, setEpisPadraoMarcados] = useState<Set<number>>(new Set())

  const [novoDependenteNome, setNovoDependenteNome] = useState('')
  const [novoDependenteParentesco, setNovoDependenteParentesco] = useState('')
  const [novoDependenteNascimento, setNovoDependenteNascimento] = useState('')
  const [novoDependenteCpf, setNovoDependenteCpf] = useState('')
  const [novoDependenteIr, setNovoDependenteIr] = useState<'' | 'sim' | 'nao'>('')
  const [avisoDependente, setAvisoDependente] = useState<string | null>(null)

  const [categoriaUpload, setCategoriaUpload] = useState<CategoriaDocumento | ''>('')
  const [vencimentoUpload, setVencimentoUpload] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [avisoDocumento, setAvisoDocumento] = useState<string | null>(null)
  const [arquivoUpload, setArquivoUpload] = useState<File | null>(null)

  useEffect(() => {
    carregar()
  }, [id])

  // mostrarCarregando=false atualiza os dados sem trocar a página por "Carregando..."
  async function carregar(mostrarCarregando = true) {
    if (mostrarCarregando) setLoading(true)
    if (mostrarCarregando) setError(null)

    const [
      { data: func, error: erroFunc },
      { data: deps },
      { data: docs },
      { data: episData },
      { data: hist },
      { data: enviosData },
      { data: feriasData },
    ] = await Promise.all([
      supabase.from('funcionarios').select('*, obra:obras(id, nome)').eq('id', id).single(),
      supabase.from('dependentes').select('*').eq('funcionario_id', id).order('nome'),
      supabase.from('documentos_funcionario').select('*').eq('funcionario_id', id).order('created_at', { ascending: false }),
      supabase.from('epis_funcionario').select('*').eq('funcionario_id', id).order('data_entrega', { ascending: false }),
      supabase.from('historico_funcionario').select('*').eq('funcionario_id', id).order('data', { ascending: false }),
      supabase.from('envios_assinatura').select('*').eq('funcionario_id', id).order('created_at', { ascending: false }),
      supabase.from('ferias_funcionario').select('*').eq('funcionario_id', id).order('periodo_aquisitivo_inicio'),
    ])

    if (erroFunc) {
      setError(erroFunc.message)
    } else {
      const funcCarregado = func as unknown as FuncionarioComObra
      if (!funcionario) {
        setMeioEnvio(telefoneParaWhatsapp(funcCarregado.telefone) ? 'whatsapp' : 'email')
      }
      setFuncionario(funcCarregado)
      setDependentes(deps ?? [])
      setDocumentos(docs ?? [])
      setEpis(episData ?? [])
      setHistorico(hist ?? [])
      setEnvios(enviosData ?? [])
      setFerias(feriasData ?? [])
      registrarAcesso('visualizar', {
        tabela: 'funcionarios',
        registroId: funcCarregado.id,
        funcionarioId: funcCarregado.id,
        descricao: funcCarregado.nome,
      })
    }
    setLoading(false)
  }

  async function adicionarEpi(event: FormEvent) {
    event.preventDefault()
    if (!novoEpiTipo.trim()) return

    const { error } = await supabase.from('epis_funcionario').insert({
      funcionario_id: id,
      tipo_epi: novoEpiTipo,
      quantidade: Number(novoEpiQuantidade) || 1,
      numero_ca: novoEpiCa || null,
      fabricante: novoEpiFabricante || null,
      data_entrega: novoEpiEntrega,
    })

    if (error) {
      setError(error.message)
      return
    }

    setNovoEpiTipo('')
    setNovoEpiQuantidade('1')
    setNovoEpiCa('')
    setNovoEpiFabricante('')
    setNovoEpiEntrega(new Date().toISOString().slice(0, 10))
    carregar()
  }

  async function removerEpi(epiId: string) {
    await supabase.from('epis_funcionario').delete().eq('id', epiId)
    carregar()
  }

  async function registrarDevolucaoEpi(epi: EpiFuncionario) {
    const { error } = await supabase
      .from('epis_funcionario')
      .update({ data_devolucao: epi.data_devolucao ? null : hojeISO() })
      .eq('id', epi.id)
    if (error) setError(error.message)
    else carregar(false)
  }

  // Só os itens da lista padrão que foram marcados (o que o funcionário recebeu de fato)
  async function adicionarEpisPadrao() {
    const escolhidos = EPIS_PADRAO.filter((_, i) => episPadraoMarcados.has(i))
    if (escolhidos.length === 0) return
    setAdicionandoEpisPadrao(true)

    const { error } = await supabase.from('epis_funcionario').insert(
      escolhidos.map((epi) => ({
        funcionario_id: id,
        tipo_epi: epi.tipo_epi,
        quantidade: epi.quantidade,
        numero_ca: epi.numero_ca,
        data_entrega: novoEpiEntrega || hojeISO(),
      }))
    )

    setAdicionandoEpisPadrao(false)

    if (error) {
      setError(error.message)
      return
    }

    setMostrarListaPadrao(false)
    setEpisPadraoMarcados(new Set())
    carregar(false)
  }

  function alternarEpiPadrao(i: number) {
    setEpisPadraoMarcados((atual) => {
      const novo = new Set(atual)
      if (novo.has(i)) novo.delete(i)
      else novo.add(i)
      return novo
    })
  }

  async function editarCaEpi(epi: EpiFuncionario) {
    const novo = window.prompt(`Número do CA de "${epi.tipo_epi}":`, epi.numero_ca ?? '')
    if (novo === null) return
    const { error } = await supabase
      .from('epis_funcionario')
      .update({ numero_ca: novo.trim() || null })
      .eq('id', epi.id)
    if (error) setError(error.message)
    else carregar(false)
  }

  // Os modelos de PDF chegam por "m" (carregados só na hora de gerar)
  function montarDocumento(tipo: TipoDocumentoAssinatura, f: FuncionarioComObra) {
    return (m: ModelosPdf) => {
      if (tipo === 'ficha_registro') return <m.FichaRegistro funcionario={f} dependentes={dependentes} />
      if (tipo === 'contrato_experiencia') return <m.ContratoExperiencia funcionario={f} />
      if (tipo === 'contrato_prestacao') return <m.ContratoPrestacaoServicosPF funcionario={f} />
      return <m.FichaEpi funcionario={f} epis={epis} />
    }
  }

  function nomeArquivo(tipo: TipoDocumentoAssinatura) {
    const prefixos: Record<TipoDocumentoAssinatura, string> = {
      ficha_registro: 'ficha-cadastro-empregado',
      contrato_experiencia: 'contrato-experiencia',
      contrato_prestacao: 'contrato-prestacao-servicos',
      ficha_epi: 'ficha-epi',
      recibo_pagamento: 'recibo-pagamento',
    }
    return `${prefixos[tipo]}-${funcionario?.nome}.pdf`
  }

  function signatariosPara(tipo: TipoDocumentoAssinatura): Signatario[] | string {
    if (!funcionario) return 'Funcionário não carregado.'

    let funcionarioSignatario: Signatario
    if (meioEnvio === 'whatsapp') {
      const telefone = telefoneParaWhatsapp(funcionario.telefone)
      if (!telefone) {
        return 'O telefone cadastrado não parece um celular válido (precisa de DDD + número). Corrija o cadastro ou envie por e-mail.'
      }
      funcionarioSignatario = { phone: telefone, delivery_method: 'DELIVERY_METHOD_WHATSAPP' }
    } else {
      if (!funcionario.email) {
        return 'Este funcionário não tem e-mail cadastrado. Adicione um e-mail no cadastro ou envie por WhatsApp.'
      }
      funcionarioSignatario = { name: funcionario.nome, email: funcionario.email }
    }

    const empresaSignatario: Signatario = { name: EMPRESA.representante.nome, email: EMPRESA.representante.email }

    if (tipo === 'ficha_epi') return [funcionarioSignatario]
    return [funcionarioSignatario, empresaSignatario]
  }

  async function gerarPdf(tipo: TipoDocumentoAssinatura) {
    if (!funcionario) return
    setGerandoPdf(tipo)
    try {
      await gerarEAbrirPdf(montarDocumento(tipo, funcionario), nomeArquivo(tipo))
      registrarAcesso('gerar_pdf', { funcionarioId: funcionario.id, descricao: tipoDocumentoLabel[tipo] })
    } catch (e) {
      setAvisoAssinatura(e instanceof Error ? e.message : 'Erro ao gerar PDF.')
    } finally {
      setGerandoPdf(null)
    }
  }

  async function enviarAssinatura(tipo: TipoDocumentoAssinatura) {
    if (!funcionario) return

    const signatarios = signatariosPara(tipo)
    if (typeof signatarios === 'string') {
      setAvisoAssinatura(signatarios)
      return
    }

    setEnviandoAssinatura(tipo)
    setAvisoAssinatura(null)

    try {
      const blob = await gerarBlobPdf(montarDocumento(tipo, funcionario))
      const { documentId } = await enviarParaAssinatura(blob, nomeArquivo(tipo), signatarios)

      const { error: erroInsert } = await supabase.from('envios_assinatura').insert({
        funcionario_id: id,
        tipo_documento: tipo,
        autentique_document_id: documentId,
      })

      if (erroInsert) {
        setAvisoAssinatura(`Enviado à Autentique, mas não registrado no ERP: ${erroInsert.message}`)
        return
      }

      carregar()
    } catch (e) {
      setAvisoAssinatura(e instanceof Error ? e.message : 'Erro ao enviar para assinatura.')
    } finally {
      setEnviandoAssinatura(null)
    }
  }

  // Ao abrir a página, pede ao servidor para conferir os documentos ainda pendentes
  // (uma vez por funcionário aberto). O servidor também faz isso sozinho, pelo
  // webhook da Autentique e por um cron diário — aqui é só para a tela já abrir atualizada.
  const verificacaoAutomaticaFeita = useRef<string | null>(null)
  useEffect(() => {
    if (!funcionario || funcionario.id !== id || verificacaoAutomaticaFeita.current === id) return
    verificacaoAutomaticaFeita.current = id ?? null
    const pendentes = envios.filter((e) => e.status === 'enviado' || (e.status === 'assinado' && !e.storage_path_assinado))
    if (pendentes.length === 0) return
    sincronizar(pendentes.map((e) => e.id))
  }, [funcionario, envios, id])

  async function sincronizar(envioIds: string[]) {
    setConferindo(true)
    try {
      const resultados = await sincronizarAssinaturas(envioIds)
      const erros = resultados.filter((r) => r.erro).map((r) => `${r.documento}: ${r.erro}`)
      setAvisoAssinatura(erros.length > 0 ? erros.join(' | ') : null)
      carregar(false)
    } catch (e) {
      setAvisoAssinatura(e instanceof Error ? e.message : 'Erro ao conferir assinaturas.')
    } finally {
      setConferindo(false)
    }
  }

  // Tira do histórico um envio que não vai mais ser assinado (duplicado,
  // excluído na Autentique etc.). Não mexe no documento lá na Autentique.
  async function excluirEnvio(envio: EnvioAssinatura) {
    const ok = window.confirm(
      `Excluir "${tipoDocumentoLabel[envio.tipo_documento]}" (enviado em ${formatarData(envio.created_at)}) do histórico?\n\n` +
        'Isso só remove o registro do ERP. Se o documento ainda existir na Autentique, exclua-o lá também.'
    )
    if (!ok) return
    const { error } = await supabase.from('envios_assinatura').delete().eq('id', envio.id)
    if (error) setAvisoAssinatura(`Não foi possível excluir: ${error.message}`)
    else setAvisoAssinatura(null)
    carregar(false)
  }

  async function baixarAssinado(envio: EnvioAssinatura) {
    registrarAcesso('baixar', {
      tabela: 'envios_assinatura',
      registroId: envio.id,
      funcionarioId: id,
      descricao: `${tipoDocumentoLabel[envio.tipo_documento]} (assinado)`,
    })
    if (envio.storage_path_assinado) {
      const { data, error } = await supabase.storage
        .from('documentos-funcionarios')
        .createSignedUrl(envio.storage_path_assinado, 60)
      if (data && !error) {
        window.open(data.signedUrl, '_blank')
        return
      }
    }
    if (envio.link_documento) {
      window.open(envio.link_documento, '_blank')
    }
  }

  async function enviarDocumento(event: FormEvent) {
    event.preventDefault()
    const arquivo = arquivoUpload
    if (!arquivo || !categoriaUpload) return

    setEnviando(true)
    setAvisoDocumento(null)

    // O Storage não aceita acentos/símbolos no caminho ("Invalid key"): grava com
    // nome limpo; o nome original continua aparecendo no sistema (nome_arquivo)
    const caminho = `${id}/${Date.now()}-${nomeSeguroParaStorage(arquivo.name)}`

    const { error: erroUpload } = await supabase.storage.from('documentos-funcionarios').upload(caminho, arquivo)

    if (erroUpload) {
      setEnviando(false)
      setAvisoDocumento(`Não foi possível anexar: ${erroUpload.message}`)
      return
    }

    const { data: novoDoc, error: erroInsert } = await supabase
      .from('documentos_funcionario')
      .insert({
        funcionario_id: id,
        categoria: categoriaUpload,
        nome_arquivo: arquivo.name,
        storage_path: caminho,
        data_vencimento: vencimentoUpload || null,
      })
      .select('id')
      .single()

    if (erroInsert) {
      setEnviando(false)
      setAvisoDocumento(`Arquivo enviado, mas não foi registrado: ${erroInsert.message}`)
      return
    }

    // Cópia no SharePoint (mesma pasta dos documentos assinados do colaborador).
    // Se falhar, o documento continua salvo no ERP — só avisa.
    setAvisoDocumento(null)
    try {
      const erros = await copiarDocumentosParaSharePoint([novoDoc.id])
      if (erros.length > 0) setAvisoDocumento(`Salvo no ERP, mas não foi para o SharePoint: ${erros.join(' | ')}`)
    } catch (e) {
      setAvisoDocumento(`Salvo no ERP, mas não foi para o SharePoint: ${e instanceof Error ? e.message : 'erro desconhecido'}`)
    }

    setEnviando(false)
    setCategoriaUpload('')
    setVencimentoUpload('')
    setArquivoUpload(null)
    carregar(false)
  }

  async function baixarDocumento(doc: DocumentoFuncionario) {
    const { data, error } = await supabase.storage
      .from('documentos-funcionarios')
      .createSignedUrl(doc.storage_path, 60)

    if (error || !data) {
      setError(error?.message ?? 'Não foi possível gerar o link de download.')
      return
    }

    window.open(data.signedUrl, '_blank')
    registrarAcesso('baixar', {
      tabela: 'documentos_funcionario',
      registroId: doc.id,
      funcionarioId: id,
      descricao: `${categoriaLabel[doc.categoria]}: ${doc.nome_arquivo}`,
    })
  }

  async function removerDocumento(doc: DocumentoFuncionario) {
    await supabase.storage.from('documentos-funcionarios').remove([doc.storage_path])
    await supabase.from('documentos_funcionario').delete().eq('id', doc.id)
    carregar()
  }

  async function adicionarDependente(event: FormEvent) {
    event.preventDefault()
    if (!novoDependenteNome.trim()) return
    setAvisoDependente(null)
    if (novoDependenteCpf.trim() && !cpfValido(novoDependenteCpf)) {
      setAvisoDependente('CPF do dependente inválido. Confira os números (ou deixe em branco).')
      return
    }

    const { error } = await supabase.from('dependentes').insert({
      funcionario_id: id,
      nome: novoDependenteNome,
      parentesco: novoDependenteParentesco || null,
      data_nascimento: novoDependenteNascimento || null,
      cpf: novoDependenteCpf.replace(/\D/g, '') || null,
      dependente_ir: novoDependenteIr === '' ? null : novoDependenteIr === 'sim',
    })

    if (error) {
      setError(error.message)
      return
    }

    setNovoDependenteNome('')
    setNovoDependenteParentesco('')
    setNovoDependenteNascimento('')
    setNovoDependenteCpf('')
    setNovoDependenteIr('')
    carregar()
  }

  async function removerDependente(dependenteId: string) {
    await supabase.from('dependentes').delete().eq('id', dependenteId)
    carregar()
  }

  if (loading) return <p>Carregando...</p>
  if (error) return <p className="error-text">Erro: {error}</p>
  if (!funcionario) return <p>Funcionário não encontrado.</p>

  const iniciais = calcularIniciais(funcionario.nome)
  const assinaturasPendentes = envios.filter((e) => e.status === 'enviado').length

  const itensAdmissao = checklistAdmissao(funcionario, documentos, envios)
  const admissaoFeitos = itensAdmissao.filter((i) => i.ok).length
  // Cadastros antigos não ficam "cobrando" o checklist (a aba continua disponível)
  const admissaoCompleta = admissaoFeitos === itensAdmissao.length || !admissaoRecente(funcionario)
  const alertasPrazo = alertasDoFuncionario(funcionario, ferias)

  const abas: Array<{ chave: Aba; rotulo: string; contagem?: number; alerta?: boolean }> = [
    { chave: 'dados', rotulo: 'Dados' },
    { chave: 'admissao', rotulo: 'Admissão', alerta: !admissaoCompleta && funcionario.status !== 'desligado' },
    { chave: 'documentos', rotulo: 'Documentos', contagem: documentos.length },
    { chave: 'contrato', rotulo: 'Contrato e férias', alerta: alertasPrazo.length > 0 },
    { chave: 'dependentes', rotulo: 'Dependentes', contagem: dependentes.length },
    { chave: 'epis', rotulo: 'EPIs', contagem: epis.length },
    { chave: 'historico', rotulo: 'Histórico', contagem: historico.length },
  ]

  return (
    <div>
      <div className="ficha-topo">
        <div className="avatar" aria-hidden="true">
          {iniciais || '?'}
        </div>
        <div style={{ flex: 1, minWidth: 260 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: 24 }}>{funcionario.nome}</h1>
            <span className={`badge ${classeStatus[funcionario.status]}`}>{statusLabel[funcionario.status]}</span>
            {funcionario.tipo_contrato && <span className="badge marca">{funcionario.tipo_contrato}</span>}
            {assinaturasPendentes > 0 && (
              <span className="badge aviso">
                {assinaturasPendentes} assinatura{assinaturasPendentes > 1 ? 's' : ''} pendente{assinaturasPendentes > 1 ? 's' : ''}
              </span>
            )}
            {!admissaoCompleta && funcionario.status !== 'desligado' && (
              <button type="button" className="badge aviso badge-btn" onClick={() => trocarAba('admissao')}>
                Admissão {admissaoFeitos}/{itensAdmissao.length}
              </button>
            )}
            {alertasPrazo.map((a) => (
              <button
                key={a.chave}
                type="button"
                className={`badge ${a.vencido ? 'perigo' : 'aviso'} badge-btn`}
                onClick={() => trocarAba(a.aba)}
              >
                {a.titulo} {formatarData(a.data)}
              </button>
            ))}
          </div>
          <div className="subtitulo">
            {funcionario.cargo ?? 'Função não informada'} · {funcionario.obra?.nome ?? 'Escritório / sem obra'}
            {funcionario.data_admissao && ` · desde ${formatarData(funcionario.data_admissao)}`}
            {funcionario.status === 'desligado' &&
              funcionario.desligamento_data &&
              ` · desligado em ${formatarData(funcionario.desligamento_data)}${
                funcionario.desligamento_tipo ? ` (${tipoDesligamentoLabel[funcionario.desligamento_tipo].toLowerCase()})` : ''
              }`}
          </div>
          <div className="ficha-contatos">
            {funcionario.telefone && (
              <span>
                <Phone size={15} /> {funcionario.telefone}
              </span>
            )}
            {funcionario.email && (
              <span>
                <Mail size={15} /> {funcionario.email}
              </span>
            )}
            <span>
              <IdCard size={15} /> CPF {formatarCpf(funcionario.cpf)}
            </span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignSelf: 'flex-start' }}>
          <button type="button" onClick={() => navigate('/funcionarios')}>
            <ArrowLeft size={16} /> Voltar
          </button>
          <Link to={`/funcionarios/${id}/editar`}>
            <button type="button" className="primary">
              <Pencil size={16} /> Editar
            </button>
          </Link>
        </div>
      </div>

      <nav className="abas" aria-label="Seções da ficha">
        {abas.map((a) => (
          <button
            key={a.chave}
            type="button"
            className={aba === a.chave ? 'ativa' : ''}
            aria-current={aba === a.chave ? 'page' : undefined}
            onClick={() => trocarAba(a.chave)}
          >
            {a.rotulo}
            {a.contagem !== undefined && a.contagem > 0 && <span className="contagem">{a.contagem}</span>}
            {a.alerta && <span className="ponto-alerta" aria-label="requer atenção" />}
          </button>
        ))}
      </nav>

      <div className="paineis">
      {aba === 'admissao' && (
        <AbaAdmissao
          funcionarioId={funcionario.id}
          itens={itensAdmissao}
          enviadoContabilidadeEm={funcionario.enviado_contabilidade_em}
          onIrPara={(a) => trocarAba(a)}
          onAtualizar={() => carregar(false)}
        />
      )}

      {aba === 'contrato' && (
        <AbaContrato
          funcionario={funcionario}
          ferias={ferias}
          epis={epis}
          onAtualizar={() => carregar(false)}
          onIrPara={(a) => trocarAba(a)}
        />
      )}

      {aba === 'documentos' && (
      <section className="painel">
        <h2>
          <FileSignature size={18} /> Documentos para assinatura
        </h2>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
          <label htmlFor="meio-envio" style={{ margin: 0 }}>
            O colaborador recebe o link por:
          </label>
          <select
            id="meio-envio"
            style={{ width: 'auto' }}
            value={meioEnvio}
            onChange={(e) => setMeioEnvio(e.target.value as 'email' | 'whatsapp')}
          >
            <option value="email">E-mail {funcionario.email ? `(${funcionario.email})` : '(não cadastrado)'}</option>
            <option value="whatsapp">
              WhatsApp {telefoneParaWhatsapp(funcionario.telefone) ?? '(telefone não cadastrado)'}
            </option>
          </select>
        </div>
        {(
          [
            'ficha_registro',
            ...(funcionario.tipo_contrato !== 'Empreita' && funcionario.tipo_contrato !== 'Estágio'
              ? (['contrato_experiencia'] as const)
              : []),
            ...(funcionario.tipo_contrato === 'Empreita' ? (['contrato_prestacao'] as const) : []),
            ...(funcionario.tipo_contrato !== 'Estágio' ? (['ficha_epi'] as const) : []),
          ] as TipoDocumentoAssinatura[]
        ).map((tipo) => {
          // Ficha de EPI só faz sentido para quem está alocado em obra ("Escritório" não conta)
          const semObra = tipo === 'ficha_epi' && (!funcionario.obra_id || obraEhEscritorio(funcionario.obra?.nome))
          const jaAssinado = envios.some((e) => e.tipo_documento === tipo && e.status === 'assinado')
          return (
            <div key={tipo} style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
              <span style={{ minWidth: 220, color: semObra ? 'var(--text-muted)' : undefined }}>{tipoDocumentoLabel[tipo]}</span>
              <button type="button" disabled={gerandoPdf !== null || semObra} onClick={() => gerarPdf(tipo)}>
                {gerandoPdf === tipo ? 'Gerando...' : 'Baixar PDF'}
              </button>
              <button
                type="button"
                disabled={enviandoAssinatura !== null || semObra || jaAssinado}
                onClick={() => enviarAssinatura(tipo)}
              >
                {enviandoAssinatura === tipo ? 'Enviando...' : 'Enviar p/ assinatura (Autentique)'}
              </button>
              {jaAssinado && <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>✓ Já assinado</span>}
              {semObra && <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>Não se aplica (escritório / sem obra)</span>}
            </div>
          )
        })}

        {avisoAssinatura && (
          <p className="nota" role="alert" style={{ borderLeftColor: 'var(--danger)', color: 'var(--text)' }}>
            {avisoAssinatura}
          </p>
        )}

        {envios.length > 0 && (
          <>
            <h2 style={{ marginTop: 16, fontSize: 15 }}>Histórico de assinaturas</h2>
            {conferindo && (
              <p style={{ color: 'var(--text-muted)', margin: '0 0 8px' }}>Conferindo assinaturas na Autentique...</p>
            )}
            <table>
              <thead>
                <tr>
                  <th>Documento</th>
                  <th>Status</th>
                  <th>Enviado em</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {envios.map((envio) => (
                  <tr key={envio.id}>
                    <td>{envio.titulo ?? tipoDocumentoLabel[envio.tipo_documento]}</td>
                    <td>
                      <span
                        className={`badge ${envio.status === 'assinado' ? 'ok' : envio.status === 'rejeitado' ? 'perigo' : 'aviso'}`}
                      >
                        {statusAssinaturaLabel[envio.status]}
                      </span>
                    </td>
                    <td>{formatarData(envio.created_at)}</td>
                    <td style={{ display: 'flex', gap: 8 }}>
                      {envio.status === 'assinado' && (
                        <button type="button" onClick={() => baixarAssinado(envio)}>
                          Baixar assinado
                        </button>
                      )}
                      {!envio.storage_path_assinado && (
                        <button type="button" className="danger" disabled={conferindo} onClick={() => excluirEnvio(envio)}>
                          Excluir envio
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
      )}

      {aba === 'dados' && (
      <>
      <section className="painel">
        <h2>
          <User size={18} /> Dados pessoais
        </h2>
        <dl className="campos">
          <dt style={{ color: 'var(--text-muted)' }}>CPF</dt>
          <dd style={{ margin: 0 }}>{formatarCpf(funcionario.cpf)}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>RG</dt>
          <dd style={{ margin: 0 }}>
            {funcionario.rg ?? '—'}
            {funcionario.rg_orgao_emissor ? ` — ${funcionario.rg_orgao_emissor}` : ''}
          </dd>
          <dt style={{ color: 'var(--text-muted)' }}>Nacionalidade</dt>
          <dd style={{ margin: 0 }}>{funcionario.nacionalidade ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Nascimento</dt>
          <dd style={{ margin: 0 }}>{formatarData(funcionario.data_nascimento)}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Local de nascimento</dt>
          <dd style={{ margin: 0 }}>{funcionario.local_nascimento ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Telefone</dt>
          <dd style={{ margin: 0 }}>{funcionario.telefone ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>E-mail</dt>
          <dd style={{ margin: 0 }}>{funcionario.email ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Endereço</dt>
          <dd style={{ margin: 0 }}>{funcionario.endereco ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Estado civil</dt>
          <dd style={{ margin: 0 }}>{funcionario.estado_civil ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Sexo</dt>
          <dd style={{ margin: 0 }}>{funcionario.sexo ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Raça/Cor</dt>
          <dd style={{ margin: 0 }}>{funcionario.raca_cor ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Escolaridade</dt>
          <dd style={{ margin: 0 }}>{funcionario.escolaridade ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Nome da mãe</dt>
          <dd style={{ margin: 0 }}>{funcionario.nome_mae ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Nome do pai</dt>
          <dd style={{ margin: 0 }}>{funcionario.nome_pai ?? '—'}</dd>
        </dl>
      </section>

      {(funcionario.estado_civil === 'Casado(a)' || funcionario.estado_civil === 'União Estável') && (
        <section className="painel">
          <h2>
            <Heart size={18} /> Cônjuge
          </h2>
          <dl className="campos">
            <dt style={{ color: 'var(--text-muted)' }}>CPF</dt>
            <dd style={{ margin: 0 }}>{funcionario.conjuge_cpf ? formatarCpf(funcionario.conjuge_cpf) : '—'}</dd>
            <dt style={{ color: 'var(--text-muted)' }}>Nascimento</dt>
            <dd style={{ margin: 0 }}>{formatarData(funcionario.conjuge_data_nascimento)}</dd>
            <dt style={{ color: 'var(--text-muted)' }}>Trabalha?</dt>
            <dd style={{ margin: 0 }}>{funcionario.conjuge_trabalha == null ? '—' : funcionario.conjuge_trabalha ? 'Sim' : 'Não'}</dd>
            <dt style={{ color: 'var(--text-muted)' }}>Dependente de IR?</dt>
            <dd style={{ margin: 0 }}>
              {funcionario.conjuge_dependente_ir == null ? '—' : funcionario.conjuge_dependente_ir ? 'Sim' : 'Não'}
            </dd>
          </dl>
        </section>
      )}

      <section className="painel">
        <h2>
          <IdCard size={18} /> Documentos pessoais
        </h2>
        <dl className="campos">
          <dt style={{ color: 'var(--text-muted)' }}>CTPS</dt>
          <dd style={{ margin: 0 }}>
            {funcionario.ctps_numero
              ? `${funcionario.ctps_numero}${funcionario.ctps_serie ? ' série ' + funcionario.ctps_serie : ''}${funcionario.ctps_uf ? '/' + funcionario.ctps_uf : ''}`
              : '—'}
          </dd>
          <dt style={{ color: 'var(--text-muted)' }}>PIS/PASEP</dt>
          <dd style={{ margin: 0 }}>{funcionario.pis ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Título de eleitor</dt>
          <dd style={{ margin: 0 }}>{funcionario.titulo_eleitor ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>CNH</dt>
          <dd style={{ margin: 0 }}>
            {funcionario.cnh_numero
              ? `${funcionario.cnh_numero}${funcionario.cnh_categoria ? ' cat. ' + funcionario.cnh_categoria : ''} — validade ${formatarData(funcionario.cnh_data_vencimento)}`
              : '—'}
          </dd>
        </dl>
      </section>

      <section className="painel">
        <h2>
          <Landmark size={18} /> Dados bancários e benefícios
        </h2>
        <dl className="campos">
          <dt style={{ color: 'var(--text-muted)' }}>Banco</dt>
          <dd style={{ margin: 0 }}>{funcionario.banco ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Agência / Conta</dt>
          <dd style={{ margin: 0 }}>
            {funcionario.agencia || funcionario.conta ? `${funcionario.agencia ?? '—'} / ${funcionario.conta ?? '—'}` : '—'}
          </dd>
          <dt style={{ color: 'var(--text-muted)' }}>Tipo de conta</dt>
          <dd style={{ margin: 0 }}>
            {funcionario.tipo_conta === 'corrente' && 'Conta corrente'}
            {funcionario.tipo_conta === 'poupanca' && 'Conta poupança'}
            {funcionario.tipo_conta === 'salario' && 'Conta salário'}
            {!funcionario.tipo_conta && '—'}
          </dd>
          <dt style={{ color: 'var(--text-muted)' }}>Chave PIX</dt>
          <dd style={{ margin: 0 }}>
            {!funcionario.pix_tipo
              ? '—'
              : funcionario.pix_tipo === 'agencia_conta'
                ? `Agência e conta (Ag. ${funcionario.agencia ?? '—'} / Conta ${funcionario.conta ?? '—'})`
                : `${tipoChavePixLabel[funcionario.pix_tipo]}: ${funcionario.pix_chave ?? '—'}`}
          </dd>
          <dt style={{ color: 'var(--text-muted)' }}>Vale-transporte</dt>
          <dd style={{ margin: 0 }}>
            {funcionario.vale_transporte == null ? '—' : funcionario.vale_transporte ? `Sim (${funcionario.tipo_transporte ?? 'tipo não informado'})` : 'Não'}
          </dd>
        </dl>
      </section>

      <section className="painel">
        <h2>
          <Briefcase size={18} /> Dados contratuais
        </h2>
        <dl className="campos">
          <dt style={{ color: 'var(--text-muted)' }}>Função</dt>
          <dd style={{ margin: 0 }}>{funcionario.cargo ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Departamento</dt>
          <dd style={{ margin: 0 }}>{funcionario.departamento ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Salário</dt>
          <dd style={{ margin: 0 }}>{funcionario.salario != null ? `R$ ${funcionario.salario.toFixed(2)}` : '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Admissão</dt>
          <dd style={{ margin: 0 }}>{formatarData(funcionario.data_admissao)}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Tipo de contrato</dt>
          <dd style={{ margin: 0 }}>{funcionario.tipo_contrato ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Jornada</dt>
          <dd style={{ margin: 0 }}>{funcionario.jornada ?? '—'}</dd>
          <dt style={{ color: 'var(--text-muted)' }}>Obra atual</dt>
          <dd style={{ margin: 0 }}>{funcionario.obra?.nome ?? 'Sem obra vinculada'}</dd>
        </dl>
      </section>
      </>
      )}

      {aba === 'dependentes' && (
      <section className="painel">
        <h2>
          <Users size={18} /> Dependentes
        </h2>
        {dependentes.length === 0 && <p>Nenhum dependente cadastrado.</p>}
        {dependentes.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Parentesco</th>
                <th>CPF</th>
                <th>Nascimento</th>
                <th>Dep. IR</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {dependentes.map((dep) => (
                <tr key={dep.id}>
                  <td>{dep.nome}</td>
                  <td>{dep.parentesco ?? '—'}</td>
                  <td>{dep.cpf ? formatarCpf(dep.cpf) : '—'}</td>
                  <td>{formatarData(dep.data_nascimento)}</td>
                  <td>{dep.dependente_ir == null ? '—' : dep.dependente_ir ? 'Sim' : 'Não'}</td>
                  <td>
                    <div className="acoes-linha">
                      <button
                        type="button"
                        className="icon-btn danger"
                        title="Remover"
                        aria-label="Remover"
                        onClick={() => removerDependente(dep.id)}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <form onSubmit={adicionarDependente} className="form-row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
          <div>
            <label htmlFor="dep-nome">Nome</label>
            <input id="dep-nome" value={novoDependenteNome} onChange={(e) => setNovoDependenteNome(e.target.value)} />
          </div>
          <div>
            <label htmlFor="dep-parentesco">Parentesco</label>
            <select
              id="dep-parentesco"
              value={novoDependenteParentesco}
              onChange={(e) => setNovoDependenteParentesco(e.target.value)}
            >
              <option value="">Selecione...</option>
              <option value="Cônjuge">Cônjuge</option>
              <option value="Companheiro(a)">Companheiro(a)</option>
              <option value="Filho(a)">Filho(a)</option>
              <option value="Enteado(a)">Enteado(a)</option>
              <option value="Pai">Pai</option>
              <option value="Mãe">Mãe</option>
              <option value="Irmão(a)">Irmão(a)</option>
              <option value="Outro">Outro</option>
            </select>
          </div>
          <div>
            <label htmlFor="dep-cpf">CPF</label>
            <input id="dep-cpf" value={novoDependenteCpf} onChange={(e) => setNovoDependenteCpf(e.target.value)} />
          </div>
          <div>
            <label htmlFor="dep-nascimento">Nascimento</label>
            <input
              id="dep-nascimento"
              type="date"
              value={novoDependenteNascimento}
              onChange={(e) => setNovoDependenteNascimento(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="dep-ir">Dependente de IR?</label>
            <select id="dep-ir" value={novoDependenteIr} onChange={(e) => setNovoDependenteIr(e.target.value as '' | 'sim' | 'nao')}>
              <option value="">Selecione...</option>
              <option value="sim">Sim</option>
              <option value="nao">Não</option>
            </select>
          </div>
          <button type="submit">Adicionar</button>
        </form>
        {avisoDependente && <p className="error-text">{avisoDependente}</p>}
      </section>
      )}

      {aba === 'documentos' && (
      <section className="painel">
        <h2>
          <FolderOpen size={18} /> Documentos anexados
        </h2>
        {avisoDocumento && <p style={{ color: '#b45309', margin: '0 0 8px' }}>{avisoDocumento}</p>}
        {documentos.length === 0 && <p>Nenhum documento anexado ainda.</p>}
        {documentos.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Categoria</th>
                <th>Arquivo</th>
                <th>Vencimento</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {documentos.map((doc) => {
                const vencimento = statusVencimento(doc.data_vencimento)
                return (
                  <tr key={doc.id}>
                    <td>{categoriaLabel[doc.categoria]}</td>
                    <td>{doc.nome_arquivo}</td>
                    <td>
                      {formatarData(doc.data_vencimento)}{' '}
                      {vencimento === 'vencido' && <span className="badge perigo">Vencido</span>}
                      {vencimento === 'vencendo' && <span className="badge aviso">Vence em breve</span>}
                    </td>
                    <td>
                      <div className="acoes-linha">
                        <button type="button" className="icon-btn" title="Baixar" aria-label="Baixar" onClick={() => baixarDocumento(doc)}>
                          <Download size={17} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          title="Remover"
                          aria-label="Remover"
                          onClick={() => removerDocumento(doc)}
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}

        <form onSubmit={enviarDocumento} style={{ marginTop: 16 }}>
          <CampoArquivo id="doc-arquivo" arquivo={arquivoUpload} onChange={setArquivoUpload} />
          <div className="form-row" style={{ marginTop: 4, alignItems: 'flex-end' }}>
          <div>
            <label htmlFor="doc-categoria">Categoria</label>
            <select
              id="doc-categoria"
              value={categoriaUpload}
              onChange={(e) => setCategoriaUpload(e.target.value as CategoriaDocumento)}
              required
            >
              <option value="">Selecione...</option>
              {Object.entries(categoriaLabel).map(([valor, label]) => (
                <option key={valor} value={valor}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="doc-vencimento">Vencimento (opcional)</label>
            <input
              id="doc-vencimento"
              type="date"
              value={vencimentoUpload}
              onChange={(e) => setVencimentoUpload(e.target.value)}
            />
          </div>
          <button type="submit" className="primary" disabled={enviando || !arquivoUpload} style={{ flex: 'none', minWidth: 140 }}>
            <Paperclip size={16} />
            {enviando ? 'Enviando...' : 'Anexar'}
          </button>
          </div>
        </form>
      </section>
      )}

      {aba === 'epis' && (
      <section className="painel">
        <h2>
          <HardHat size={18} /> EPIs entregues
        </h2>
        {epis.length === 0 && !mostrarListaPadrao && <p style={{ marginBottom: 8 }}>Nenhum EPI cadastrado ainda.</p>}
        {!mostrarListaPadrao ? (
          <button type="button" style={{ marginBottom: 12 }} onClick={() => setMostrarListaPadrao(true)}>
            <ListChecks size={16} /> Escolher da lista padrão de EPIs
          </button>
        ) : (
          <div className="lista-padrao-epi">
            <p className="sub" style={{ margin: '0 0 8px' }}>
              Marque o que o funcionário recebeu. Entrega em{' '}
              <input
                type="date"
                aria-label="Data de entrega"
                value={novoEpiEntrega}
                onChange={(e) => setNovoEpiEntrega(e.target.value)}
                style={{ width: 'auto', display: 'inline-block' }}
              />
            </p>
            <div className="lista-padrao-itens">
              {EPIS_PADRAO.map((epi, i) => (
                <label key={epi.tipo_epi} className="check-linha" style={{ marginTop: 0 }}>
                  <input type="checkbox" checked={episPadraoMarcados.has(i)} onChange={() => alternarEpiPadrao(i)} />
                  <span>
                    {epi.quantidade}× {epi.tipo_epi}
                    <span className="sub" style={{ display: 'inline', marginLeft: 6 }}>
                      {epi.numero_ca ? `CA ${epi.numero_ca}` : 'sem CA'}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="primary"
                disabled={adicionandoEpisPadrao || episPadraoMarcados.size === 0}
                onClick={adicionarEpisPadrao}
              >
                {adicionandoEpisPadrao ? 'Adicionando...' : `Adicionar ${episPadraoMarcados.size} marcado(s)`}
              </button>
              <button
                type="button"
                onClick={() =>
                  setEpisPadraoMarcados(
                    episPadraoMarcados.size === EPIS_PADRAO.length ? new Set() : new Set(EPIS_PADRAO.map((_, i) => i))
                  )
                }
              >
                {episPadraoMarcados.size === EPIS_PADRAO.length ? 'Desmarcar todos' : 'Marcar todos'}
              </button>
              <button type="button" onClick={() => setMostrarListaPadrao(false)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
        {epis.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Qtd.</th>
                <th>Tipo</th>
                <th>Nº CA</th>
                <th>Entrega</th>
                <th>Devolução</th>
                <th>Fabricante</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {epis.map((epi) => (
                <tr key={epi.id}>
                  <td>{epi.quantidade}</td>
                  <td>{epi.tipo_epi}</td>
                  <td>
                    <button type="button" className="link-btn" title="Alterar o número do CA" onClick={() => editarCaEpi(epi)}>
                      {epi.numero_ca ?? '—'} <Pencil size={13} />
                    </button>
                  </td>
                  <td>{formatarData(epi.data_entrega)}</td>
                  <td>{formatarData(epi.data_devolucao)}</td>
                  <td>{epi.fabricante ?? '—'}</td>
                  <td>
                    <div className="acoes-linha">
                      <button
                        type="button"
                        className="icon-btn"
                        title={epi.data_devolucao ? 'Desfazer devolução' : 'Registrar devolução hoje'}
                        aria-label={epi.data_devolucao ? 'Desfazer devolução' : 'Registrar devolução hoje'}
                        onClick={() => registrarDevolucaoEpi(epi)}
                      >
                        {epi.data_devolucao ? <Undo2 size={17} /> : <PackageCheck size={17} />}
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger"
                        title="Remover"
                        aria-label="Remover"
                        onClick={() => removerEpi(epi.id)}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <form onSubmit={adicionarEpi} className="form-row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
          <div style={{ maxWidth: 70 }}>
            <label htmlFor="epi-qtd">Qtd.</label>
            <input
              id="epi-qtd"
              type="number"
              min="1"
              value={novoEpiQuantidade}
              onChange={(e) => setNovoEpiQuantidade(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="epi-tipo">Tipo de EPI</label>
            <input
              id="epi-tipo"
              placeholder="Ex.: Capacete, luvas..."
              value={novoEpiTipo}
              onChange={(e) => setNovoEpiTipo(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="epi-ca">Nº CA</label>
            <input id="epi-ca" value={novoEpiCa} onChange={(e) => setNovoEpiCa(e.target.value)} />
          </div>
          <div>
            <label htmlFor="epi-fabricante">Fabricante</label>
            <input id="epi-fabricante" value={novoEpiFabricante} onChange={(e) => setNovoEpiFabricante(e.target.value)} />
          </div>
          <div>
            <label htmlFor="epi-entrega">Data de entrega</label>
            <input id="epi-entrega" type="date" value={novoEpiEntrega} onChange={(e) => setNovoEpiEntrega(e.target.value)} />
          </div>
          <button type="submit">Adicionar</button>
        </form>
      </section>
      )}

      {aba === 'historico' && (
      <section className="painel">
        <h2>
          <History size={18} /> Histórico de alterações
        </h2>
        {historico.length === 0 && <p>Nenhuma alteração registrada ainda.</p>}
        {historico.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Tipo</th>
                <th>De</th>
                <th>Para</th>
              </tr>
            </thead>
            <tbody>
              {historico.map((h) => (
                <tr key={h.id}>
                  <td>{formatarData(h.data)}</td>
                  <td>{tipoHistoricoLabel[h.tipo]}</td>
                  <td>{h.valor_anterior ?? '—'}</td>
                  <td>{h.valor_novo ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      )}
      </div>
    </div>
  )
}
