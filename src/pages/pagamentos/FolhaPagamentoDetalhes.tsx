import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Lock,
  LockOpen,
  Printer,
  Receipt,
  Trash2,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { Funcionario, Obra, TipoContrato } from '../../lib/types'
import { tipoChavePixLabel } from '../../lib/types'
import { formatarData } from '../../lib/formatters'
import { cpfValido, formatarCpf } from '../../lib/cpf'
import { nomeSeguroParaStorage } from '../../lib/documentos'
import { registrarAcesso } from '../../lib/auditoria'
import { gerarBlobPdf, gerarEAbrirPdf } from '../../lib/gerarPdf'
import {
  copiarDocumentosParaSharePoint,
  enviarParaAssinatura,
  sincronizarAssinaturas,
  telefoneParaWhatsapp,
  type Signatario,
} from '../../lib/autentique'
import {
  arred,
  baixarBlob,
  CATEGORIAS_CONTABEIS,
  type GrupoObra,
  type LinhaResumoContabil,
  categoriaPorId,
  dadosPagamentoDoCadastro,
  descreverPagamento,
  formatarMoeda,
  formatarNumero,
  gerarCsvRelacao,
  lerValor,
  periodoFolha,
  totaisPagamento,
  type Emprestimo,
  type FolhaPagamento,
  type PagamentoFolha,
} from '../../lib/pagamentos'
import { PainelPagamento, type StatusRecibo } from './PainelPagamento'

const SEM_OBRA = 'Sem obra'

export default function FolhaPagamentoDetalhes() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [folha, setFolha] = useState<FolhaPagamento | null>(null)
  const [pagamentos, setPagamentos] = useState<PagamentoFolha[]>([])
  const [funcionarios, setFuncionarios] = useState<Funcionario[]>([])
  const [obras, setObras] = useState<Obra[]>([])
  const [emprestimos, setEmprestimos] = useState<Emprestimo[]>([])
  const [envios, setEnvios] = useState<Record<string, StatusRecibo>>({})
  const [loading, setLoading] = useState(true)
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<{ id: string; acao: string } | null>(null)
  const [gerando, setGerando] = useState<string | null>(null)

  const [addFuncionario, setAddFuncionario] = useState('')
  const [formulario, setFormulario] = useState<'rapido' | 'outro' | null>(null)
  const [mostrarResumo, setMostrarResumo] = useState(false)

  const carregar = useCallback(
    async (mostrarCarregando = true) => {
      if (mostrarCarregando) setLoading(true)
      const [rF, rP, rFunc, rO, rE] = await Promise.all([
        supabase.from('folhas_pagamento').select('*').eq('id', id).single(),
        supabase.from('pagamentos_folha').select('*, itens:itens_pagamento(*)').eq('folha_id', id),
        supabase.from('funcionarios').select('*').order('nome'),
        supabase.from('obras').select('*').order('nome'),
        supabase.from('emprestimos_saldo').select('*').order('data'),
      ])
      const erro = rF.error ?? rP.error ?? rFunc.error ?? rO.error ?? rE.error
      if (erro) {
        setErroCarga(erro.message)
        setLoading(false)
        return
      }
      const pags = ((rP.data ?? []) as PagamentoFolha[]).map((p) => ({
        ...p,
        itens: [...p.itens].sort((a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id)),
      }))
      setFolha(rF.data as FolhaPagamento)
      setPagamentos(pags)
      setFuncionarios((rFunc.data ?? []) as Funcionario[])
      setObras((rO.data ?? []) as Obra[])
      setEmprestimos((rE.data ?? []) as Emprestimo[])

      // Situação dos recibos enviados à Autentique
      const ids = pags.map((p) => p.id)
      if (ids.length) {
        const { data: ev } = await supabase
          .from('envios_assinatura')
          .select('id, status, pagamento_id, created_at')
          .in('pagamento_id', ids)
          .order('created_at')
        const mapa: Record<string, StatusRecibo> = {}
        for (const e of ev ?? []) if (e.pagamento_id) mapa[e.pagamento_id] = { status: e.status, envioId: e.id }
        setEnvios(mapa)
        return Object.values(mapa).filter((e) => e.status === 'enviado').map((e) => e.envioId)
      }
      setLoading(false)
      return []
    },
    [id]
  )

  useEffect(() => {
    void (async () => {
      const pendentes = await carregar()
      setLoading(false)
      if (pendentes && pendentes.length) {
        try {
          await sincronizarAssinaturas(pendentes)
          await carregar(false)
        } catch {
          /* a sincronização diária cuida disso */
        }
      }
    })()
    registrarAcesso('visualizar', { tabela: 'folhas_pagamento', registroId: id, descricao: 'Semana de pagamentos' })
  }, [carregar, id])

  const recarregar = useCallback(() => void carregar(false), [carregar])
  const bloqueada = folha?.status === 'fechada'
  const funcPorId = useMemo(() => Object.fromEntries(funcionarios.map((f) => [f.id, f])), [funcionarios])
  const obraPorId = useMemo(() => Object.fromEntries(obras.map((o) => [o.id, o.nome])), [obras])

  const grupos: GrupoObra[] = useMemo(() => {
    const mapa = new Map<string, PagamentoFolha[]>()
    for (const p of pagamentos) {
      const nome = (p.obra_id && obraPorId[p.obra_id]) || SEM_OBRA
      mapa.set(nome, [...(mapa.get(nome) ?? []), p])
    }
    return [...mapa.entries()]
      .sort(([a], [b]) => (a === SEM_OBRA ? 1 : b === SEM_OBRA ? -1 : a.localeCompare(b)))
      .map(([obra, ps]) => ({ obra, pagamentos: ps.sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome)) }))
  }, [pagamentos, obraPorId])

  const total = arred(pagamentos.reduce((t, p) => t + totaisPagamento(p).liquido, 0))
  const naSemana = new Set(pagamentos.map((p) => p.funcionario_id).filter(Boolean))
  const disponiveis = funcionarios.filter((f) => f.status !== 'desligado' && !naSemana.has(f.id))

  const resumoContabil: LinhaResumoContabil[] = useMemo(() => {
    const linhas: LinhaResumoContabil[] = []
    for (const g of grupos) {
      for (const p of g.pagamentos) {
        if (!p.funcionario_id) continue
        const quantidades: LinhaResumoContabil['quantidades'] = {}
        for (const i of p.itens) {
          if (!categoriaPorId[i.categoria]?.contabilidade) continue
          const atual = quantidades[i.categoria] ?? { quantidade: 0, valor: 0 }
          quantidades[i.categoria] = { quantidade: atual.quantidade + Number(i.quantidade), valor: arred(atual.valor + Number(i.valor)) }
        }
        if (Object.keys(quantidades).length) {
          linhas.push({ nome: p.nome, obra: g.obra, tipoContrato: funcPorId[p.funcionario_id]?.tipo_contrato ?? '—', quantidades })
        }
      }
    }
    return linhas
  }, [grupos, funcPorId])

  function erro(msg: string) {
    setAviso(msg)
  }

  // ---------- Pessoas ----------

  async function adicionarFuncionario(f: Funcionario) {
    const { error } = await supabase.from('pagamentos_folha').insert({
      folha_id: id,
      funcionario_id: f.id,
      obra_id: f.obra_id,
      nome: f.nome,
      documento: f.cpf,
      funcao: f.cargo,
      ordem: pagamentos.length,
      ...dadosPagamentoDoCadastro(f),
    })
    if (error) return erro(error.message)
    setAddFuncionario('')
    await carregar(false)
  }

  async function removerPessoa(p: PagamentoFolha) {
    if (!window.confirm(`Tirar ${p.nome} desta semana? Os lançamentos dele(a) nesta semana serão apagados.`)) return
    const { error } = await supabase.from('pagamentos_folha').delete().eq('id', p.id)
    if (error) return erro(error.message)
    setAberto(null)
    recarregar()
  }

  // ---------- Semana ----------

  async function alterarFolha(campos: Partial<FolhaPagamento>) {
    const { error } = await supabase.from('folhas_pagamento').update(campos).eq('id', id)
    if (error) return erro(error.message)
    recarregar()
  }

  async function fecharSemana() {
    const semLancamento = pagamentos.filter((p) => totaisPagamento(p).liquido <= 0).map((p) => p.nome)
    const semChave = pagamentos
      .filter((p) => (p.forma_pagamento === 'pix' && !p.pix_chave) || (p.forma_pagamento === 'conta' && !p.conta))
      .map((p) => p.nome)
    const avisos = [
      semLancamento.length ? `• Valor zerado ou negativo: ${semLancamento.join(', ')}` : '',
      semChave.length ? `• Sem chave PIX / conta: ${semChave.join(', ')}` : '',
    ].filter(Boolean)
    const msg =
      `Fechar a semana ${folha && periodoFolha(folha)}? Total ${formatarMoeda(total)}.\n\n` +
      'Depois de fechada, nada pode ser alterado (a não ser reabrindo) e os recibos podem ir para assinatura.' +
      (avisos.length ? `\n\nAtenção:\n${avisos.join('\n')}` : '')
    if (!window.confirm(msg)) return
    await alterarFolha({ status: 'fechada', fechada_em: new Date().toISOString() })
  }

  async function reabrirSemana() {
    const assinados = Object.values(envios).filter((e) => e.status !== 'rejeitado').length
    const extra = assinados ? `\n\n${assinados} recibo(s) já foram enviados para assinatura: se mudar valores, reenvie esses recibos.` : ''
    if (!window.confirm(`Reabrir a semana para alterações?${extra}`)) return
    await alterarFolha({ status: 'aberta', fechada_em: null })
  }

  async function excluirSemana() {
    if (!window.confirm(`Excluir a semana ${folha && periodoFolha(folha)} e todos os lançamentos? Isto não pode ser desfeito.`)) return
    const { error } = await supabase.from('folhas_pagamento').delete().eq('id', id)
    if (error) return erro(error.message)
    navigate('/pagamentos')
  }

  // ---------- Documentos ----------

  const sufixoArquivo = folha ? `${folha.semana_inicio}_a_${folha.semana_fim}` : ''

  async function pdfRelacao() {
    if (!folha) return
    setGerando('relacao')
    try {
      await gerarEAbrirPdf((m) => <m.RelacaoPagamentos folha={folha} grupos={grupos} />, `relacao-pagamentos-${sufixoArquivo}.pdf`)
      registrarAcesso('gerar_pdf', { descricao: `Relação de pagamentos ${periodoFolha(folha)}` })
    } catch (e) {
      erro(e instanceof Error ? e.message : 'Erro ao gerar o PDF.')
    } finally {
      setGerando(null)
    }
  }

  async function pdfRecibos() {
    if (!folha) return
    const itens = grupos.flatMap((g) =>
      g.pagamentos.filter((p) => p.funcionario_id && totaisPagamento(p).liquido > 0).map((p) => ({ p, obra: g.obra }))
    )
    if (!itens.length) return erro('Nenhum funcionário com valor a receber nesta semana.')
    setGerando('recibos')
    try {
      await gerarEAbrirPdf((m) => <m.RecibosPagamento folha={folha} itens={itens} />, `recibos-${sufixoArquivo}.pdf`)
      registrarAcesso('gerar_pdf', { descricao: `Recibos de pagamento ${periodoFolha(folha)} (${itens.length})` })
    } catch (e) {
      erro(e instanceof Error ? e.message : 'Erro ao gerar os recibos.')
    } finally {
      setGerando(null)
    }
  }

  async function pdfResumo() {
    if (!folha) return
    setGerando('resumo')
    try {
      await gerarEAbrirPdf((m) => <m.ResumoContabilidade folha={folha} linhas={resumoContabil} />, `resumo-contabilidade-${sufixoArquivo}.pdf`)
    } catch (e) {
      erro(e instanceof Error ? e.message : 'Erro ao gerar o resumo.')
    } finally {
      setGerando(null)
    }
  }

  function excel() {
    if (!folha) return
    baixarBlob(gerarCsvRelacao(folha, grupos), `pagamentos-${sufixoArquivo}.csv`)
    registrarAcesso('baixar', { descricao: `Planilha de pagamentos ${periodoFolha(folha)}` })
  }

  function obraDe(p: PagamentoFolha) {
    return (p.obra_id && obraPorId[p.obra_id]) || SEM_OBRA
  }

  async function reciboIndividual(p: PagamentoFolha) {
    if (!folha) return
    setOcupado({ id: p.id, acao: 'recibo' })
    try {
      await gerarEAbrirPdf(
        (m) => <m.RecibosPagamento folha={folha} itens={[{ p, obra: obraDe(p) }]} />,
        `recibo-${sufixoArquivo}-${nomeSeguroParaStorage(p.nome)}.pdf`
      )
    } catch (e) {
      erro(e instanceof Error ? e.message : 'Erro ao gerar o recibo.')
    } finally {
      setOcupado(null)
    }
  }

  async function enviarRecibo(p: PagamentoFolha, meio: 'whatsapp' | 'email') {
    if (!folha || !p.funcionario_id) return
    const f = funcPorId[p.funcionario_id]
    let signatario: Signatario
    if (meio === 'whatsapp') {
      const tel = telefoneParaWhatsapp(f?.telefone ?? null)
      if (!tel) return erro(`${p.nome}: o telefone do cadastro não parece um celular válido. Corrija o cadastro ou envie por e-mail.`)
      signatario = { phone: tel, delivery_method: 'DELIVERY_METHOD_WHATSAPP' }
    } else {
      if (!f?.email) return erro(`${p.nome} não tem e-mail no cadastro.`)
      signatario = { name: p.nome, email: f.email }
    }
    setOcupado({ id: p.id, acao: 'assinatura' })
    setAviso(null)
    try {
      const titulo = `Recibo de Pagamento ${periodoFolha(folha)}`
      const blob = await gerarBlobPdf((m) => <m.RecibosPagamento folha={folha} itens={[{ p, obra: obraDe(p) }]} />)
      const { documentId } = await enviarParaAssinatura(blob, `${titulo} - ${p.nome}`, [signatario])
      const { error } = await supabase.from('envios_assinatura').insert({
        funcionario_id: p.funcionario_id,
        tipo_documento: 'recibo_pagamento',
        autentique_document_id: documentId,
        pagamento_id: p.id,
        titulo,
      })
      if (error) erro(`Enviado à Autentique, mas não registrado no ERP: ${error.message}`)
      recarregar()
    } catch (e) {
      erro(e instanceof Error ? e.message : 'Erro ao enviar para assinatura.')
    } finally {
      setOcupado(null)
    }
  }

  async function anexarRecibo(p: PagamentoFolha, arquivo: File) {
    if (!folha) return
    setOcupado({ id: p.id, acao: 'anexo' })
    setAviso(null)
    try {
      const pasta = p.funcionario_id ? `${p.funcionario_id}/recibos` : `pagamentos/${folha.id}`
      const caminho = `${pasta}/${Date.now()}-${nomeSeguroParaStorage(arquivo.name)}`
      const { error: e1 } = await supabase.storage.from('documentos-funcionarios').upload(caminho, arquivo)
      if (e1) throw new Error(`Não foi possível anexar: ${e1.message}`)
      const { error: e2 } = await supabase.from('pagamentos_folha').update({ recibo_assinado_path: caminho }).eq('id', p.id)
      if (e2) throw new Error(e2.message)
      if (p.funcionario_id) {
        const { data: doc, error: e3 } = await supabase
          .from('documentos_funcionario')
          .insert({
            funcionario_id: p.funcionario_id,
            categoria: 'recibo_pagamento',
            nome_arquivo: `Recibo ${periodoFolha(folha).replace(/\//g, '-')} - ${arquivo.name}`,
            storage_path: caminho,
          })
          .select('id')
          .single()
        if (e3) throw new Error(`Anexado, mas não apareceu nos documentos: ${e3.message}`)
        const errosSp = await copiarDocumentosParaSharePoint([doc.id]).catch((e) => [e instanceof Error ? e.message : 'erro'])
        if (errosSp.length) setAviso(`Recibo salvo no ERP, mas não foi para o SharePoint: ${errosSp.join(' | ')}`)
      }
      recarregar()
    } catch (e) {
      erro(e instanceof Error ? e.message : 'Erro ao anexar.')
    } finally {
      setOcupado(null)
    }
  }

  async function verRecibo(p: PagamentoFolha) {
    if (!p.recibo_assinado_path) return
    const { data, error } = await supabase.storage.from('documentos-funcionarios').createSignedUrl(p.recibo_assinado_path, 60)
    if (error || !data) return erro(error?.message ?? 'Não foi possível abrir o recibo.')
    window.open(data.signedUrl, '_blank')
    registrarAcesso('baixar', { funcionarioId: p.funcionario_id ?? undefined, descricao: 'Recibo de pagamento assinado' })
  }

  if (loading) return <p>Carregando...</p>
  if (erroCarga) return <p className="error-text">Erro: {erroCarga}</p>
  if (!folha) return <p>Semana não encontrada.</p>

  return (
    <div>
      <p style={{ margin: '0 0 6px' }}>
        <Link to="/pagamentos">← Pagamentos</Link>
      </p>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h1 style={{ display: 'flex', alignItems: 'center', gap: 10, margin: 0 }}>
          <Wallet size={24} /> Semana {periodoFolha(folha)}
          <span className={`badge ${bloqueada ? 'ok' : 'aviso'}`} style={{ fontSize: 13 }}>
            {bloqueada ? 'Fechada' : 'Aberta'}
          </span>
        </h1>
        <div className="barra-acoes">
          {bloqueada ? (
            <button type="button" onClick={reabrirSemana}>
              <LockOpen size={16} /> Reabrir semana
            </button>
          ) : (
            <>
              <button type="button" className="primary" onClick={fecharSemana} disabled={pagamentos.length === 0}>
                <Lock size={16} /> Fechar semana
              </button>
              <button type="button" className="danger" onClick={excluirSemana}>
                <Trash2 size={16} /> Excluir
              </button>
            </>
          )}
        </div>
      </div>

      <div className="metricas" style={{ margin: '16px 0' }}>
        <div className="metrica">
          <span className="metrica-rotulo">Total líquido</span>
          <span className="metrica-valor">{formatarMoeda(total)}</span>
        </div>
        <div className="metrica">
          <span className="metrica-rotulo">Pagamentos</span>
          <span className="metrica-valor">{pagamentos.length}</span>
        </div>
        {grupos.map((g) => (
          <div className="metrica" key={g.obra}>
            <span className="metrica-rotulo">{g.obra}</span>
            <span className="metrica-valor" style={{ fontSize: 20 }}>
              {formatarMoeda(g.pagamentos.reduce((t, p) => t + totaisPagamento(p).liquido, 0))}
            </span>
          </div>
        ))}
      </div>

      <div className="card-secao" style={{ marginBottom: 16 }}>
        <div className="form-grid" style={{ alignItems: 'end' }}>
          <div className="field">
            <label htmlFor="dp">Data do pagamento</label>
            <input
              id="dp"
              type="date"
              value={folha.data_pagamento ?? ''}
              disabled={bloqueada}
              onChange={(e) => alterarFolha({ data_pagamento: e.target.value || null })}
            />
          </div>
          <div className="field" style={{ gridColumn: 'span 3' }}>
            <label htmlFor="obs">Observações da semana</label>
            <input
              id="obs"
              defaultValue={folha.observacao ?? ''}
              disabled={bloqueada}
              onBlur={(e) => e.target.value !== (folha.observacao ?? '') && alterarFolha({ observacao: e.target.value.trim() || null })}
            />
          </div>
        </div>
        <div className="barra-acoes" style={{ marginTop: 12 }}>
          <button type="button" onClick={pdfRelacao} disabled={!!gerando || !pagamentos.length}>
            <FileText size={16} /> {gerando === 'relacao' ? 'Gerando...' : 'Relação (PDF)'}
          </button>
          <button type="button" onClick={pdfRecibos} disabled={!!gerando || !pagamentos.length}>
            <Printer size={16} /> {gerando === 'recibos' ? 'Gerando...' : 'Recibos para imprimir'}
          </button>
          <button type="button" onClick={excel} disabled={!pagamentos.length}>
            <FileSpreadsheet size={16} /> Planilha (Excel)
          </button>
          <button type="button" onClick={pdfResumo} disabled={!!gerando || !pagamentos.length}>
            <Receipt size={16} /> {gerando === 'resumo' ? 'Gerando...' : 'Resumo p/ contabilidade'}
          </button>
        </div>
        {!bloqueada && (
          <p className="sub" style={{ margin: '8px 0 0' }}>
            Enquanto a semana está aberta, os PDFs saem marcados como rascunho. Feche a semana para a versão final.
          </p>
        )}
      </div>

      {aviso && (
        <p className="nota" role="alert" style={{ borderLeftColor: 'var(--danger)', color: 'var(--text)' }}>
          {aviso}{' '}
          <button type="button" className="link-btn" onClick={() => setAviso(null)}>
            fechar
          </button>
        </p>
      )}

      {!bloqueada && (
        <div className="barra-acoes" style={{ marginTop: 12 }}>
          <select aria-label="Funcionário para adicionar" value={addFuncionario} onChange={(e) => setAddFuncionario(e.target.value)} style={{ width: 'auto', minWidth: 260 }}>
            <option value="">Adicionar funcionário cadastrado...</option>
            {disponiveis.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
                {f.obra_id && obraPorId[f.obra_id] ? ` — ${obraPorId[f.obra_id]}` : ''}
              </option>
            ))}
          </select>
          <button type="button" disabled={!addFuncionario} onClick={() => funcPorId[addFuncionario] && adicionarFuncionario(funcPorId[addFuncionario])}>
            <Users size={16} /> Adicionar
          </button>
          <button type="button" onClick={() => setFormulario(formulario === 'rapido' ? null : 'rapido')}>
            <UserPlus size={16} /> Cadastro rápido
          </button>
          <button type="button" onClick={() => setFormulario(formulario === 'outro' ? null : 'outro')}>
            + Outro pagamento (marmitaria, fornecedor)
          </button>
        </div>
      )}

      {formulario === 'rapido' && folha && (
        <CadastroRapido
          obras={obras}
          admissaoPadrao={folha.semana_inicio}
          onCancelar={() => setFormulario(null)}
          onCriado={async (f) => {
            setFormulario(null)
            await adicionarFuncionario(f)
          }}
        />
      )}
      {formulario === 'outro' && (
        <OutroPagamento
          obras={obras}
          folhaId={id!}
          ordem={pagamentos.length}
          onCancelar={() => setFormulario(null)}
          onCriado={() => {
            setFormulario(null)
            recarregar()
          }}
        />
      )}

      {pagamentos.length === 0 && <p style={{ marginTop: 16 }}>Ninguém nesta semana ainda. Adicione funcionários acima.</p>}

      {grupos.map((g) => (
        <section key={g.obra} className="grupo-obra">
          <div className="grupo-obra-titulo">
            <h2>{g.obra}</h2>
            <span className="valor">
              {g.pagamentos.length} {g.pagamentos.length === 1 ? 'pessoa' : 'pessoas'} •{' '}
              <strong>{formatarMoeda(g.pagamentos.reduce((t, p) => t + totaisPagamento(p).liquido, 0))}</strong>
            </span>
          </div>
          <div className="tabela-rolavel">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 28 }}></th>
                  <th>Nome</th>
                  <th className="valor">Proventos</th>
                  <th className="valor">Descontos</th>
                  <th className="valor">Líquido</th>
                  <th>Pagamento</th>
                  <th>Recibo</th>
                </tr>
              </thead>
              <tbody>
                {g.pagamentos.map((p) => {
                  const t = totaisPagamento(p)
                  const estaAberto = aberto === p.id
                  const envio = envios[p.id] ?? null
                  return (
                    <Fragment key={p.id}>
                      <tr
                        className={`pagamento-linha${estaAberto ? ' aberta' : ''}`}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setAberto(estaAberto ? null : p.id)}
                      >
                        <td>{estaAberto ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</td>
                        <td>
                          <strong>{p.nome}</strong>
                          <div className="sub" style={{ margin: 0 }}>
                            {p.funcao ?? (p.funcionario_id ? '' : 'Outro pagamento')}
                            {p.itens.length ? ` • ${p.itens.length} lançamento(s)` : ' • sem lançamentos'}
                          </div>
                        </td>
                        <td className="valor">{formatarMoeda(t.proventos)}</td>
                        <td className="valor desconto">{t.descontos ? `- ${formatarMoeda(t.descontos)}` : '—'}</td>
                        <td className="valor">
                          <strong>{formatarMoeda(t.liquido)}</strong>
                        </td>
                        <td style={{ fontSize: 13 }}>
                          {descreverPagamento(p)}
                          {p.favorecido && <div className="sub" style={{ margin: 0 }}>Favorecido: {p.favorecido}</div>}
                        </td>
                        <td>
                          {p.recibo_assinado_path || envio?.status === 'assinado' ? (
                            <span className="badge ok">Assinado</span>
                          ) : envio?.status === 'enviado' ? (
                            <span className="badge info">Na Autentique</span>
                          ) : p.funcionario_id ? (
                            <span className="badge">Pendente</span>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                      {estaAberto && (
                        <tr className="pagamento-painel">
                          <td colSpan={7}>
                            <PainelPagamento
                              key={p.id}
                              pagamento={p}
                              funcionario={p.funcionario_id ? funcPorId[p.funcionario_id] ?? null : null}
                              obras={obras}
                              emprestimos={emprestimos.filter((e) => e.funcionario_id === p.funcionario_id)}
                              bloqueada={bloqueada}
                              envio={envio}
                              ocupado={ocupado?.id === p.id ? ocupado.acao : null}
                              onMudou={recarregar}
                              onErro={erro}
                              onReciboPdf={() => reciboIndividual(p)}
                              onEnviarAssinatura={(meio) => enviarRecibo(p, meio)}
                              onAnexarRecibo={(arq) => anexarRecibo(p, arq)}
                              onVerRecibo={() => verRecibo(p)}
                              onRemover={() => removerPessoa(p)}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {pagamentos.length > 0 && (
        <div className="total-geral">
          <span>Total geral ({pagamentos.length} pagamentos)</span>
          <span>{formatarMoeda(total)}</span>
        </div>
      )}

      {pagamentos.length > 0 && (
        <section style={{ marginTop: 24 }}>
          <button type="button" className="link-btn" onClick={() => setMostrarResumo(!mostrarResumo)}>
            {mostrarResumo ? <ChevronDown size={16} /> : <ChevronRight size={16} />} Resumo para a contabilidade (HE, bônus, feriados,
            sábados e domingos)
          </button>
          {mostrarResumo && (
            <div className="tabela-rolavel" style={{ marginTop: 8 }}>
              {resumoContabil.length === 0 ? (
                <p className="sub">Nenhum lançamento dessas categorias nesta semana.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Funcionário</th>
                      <th>Obra</th>
                      <th>Contrato</th>
                      {CATEGORIAS_CONTABEIS.map((c) => (
                        <th key={c.id} className="valor">
                          {c.rotulo.replace(' trabalhado', '')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {resumoContabil.map((l, i) => (
                      <tr key={i}>
                        <td>{l.nome}</td>
                        <td>{l.obra}</td>
                        <td>{l.tipoContrato}</td>
                        {CATEGORIAS_CONTABEIS.map((c) => {
                          const v = l.quantidades[c.id]
                          return (
                            <td key={c.id} className="valor">
                              {v ? (
                                <>
                                  {formatarNumero(v.quantidade)} {c.unidade}
                                  <div className="sub" style={{ margin: 0 }}>{formatarMoeda(v.valor)}</div>
                                </>
                              ) : (
                                '—'
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </section>
      )}

      {folha.fechada_em && (
        <p className="sub" style={{ marginTop: 16 }}>
          Fechada em {formatarData(folha.fechada_em)}.
        </p>
      )}
    </div>
  )
}

// ---------- Cadastro rápido ----------

function CadastroRapido({
  obras,
  admissaoPadrao,
  onCancelar,
  onCriado,
}: {
  obras: Obra[]
  admissaoPadrao: string
  onCancelar: () => void
  onCriado: (f: Funcionario) => void
}) {
  const [form, setForm] = useState({
    nome: '',
    cpf: '',
    cargo: '',
    obra_id: '',
    tipo_contrato: 'Diarista' as TipoContrato,
    data_admissao: admissaoPadrao,
    telefone: '',
    pix_tipo: 'cpf',
    pix_chave: '',
    valor_diaria: '',
  })
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }))

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    const cpf = form.cpf.replace(/\D/g, '')
    if (!cpfValido(cpf)) return setErro('CPF inválido. Confira os números.')
    setSalvando(true)
    const pixChave = form.pix_tipo === 'cpf' && !form.pix_chave.trim() ? formatarCpf(cpf) : form.pix_chave.trim()
    const { data, error } = await supabase
      .from('funcionarios')
      .insert({
        nome: form.nome.trim().toUpperCase(),
        cpf,
        cargo: form.cargo.trim() || null,
        obra_id: form.obra_id || null,
        tipo_contrato: form.tipo_contrato,
        jornada: form.tipo_contrato === 'Empreita' ? 'Não se aplica' : null,
        data_admissao: form.data_admissao || null,
        telefone: form.telefone.trim() || null,
        pix_tipo: pixChave ? form.pix_tipo : null,
        pix_chave: pixChave || null,
        valor_diaria: form.valor_diaria ? lerValor(form.valor_diaria) : null,
        status: 'ativo',
      })
      .select('*')
      .single()
    setSalvando(false)
    if (error) {
      return setErro(error.message.includes('duplicate') ? 'Já existe um funcionário com este CPF. Use “Adicionar funcionário cadastrado”.' : error.message)
    }
    onCriado(data as Funcionario)
  }

  return (
    <form onSubmit={salvar} className="card-secao" style={{ marginTop: 12 }}>
      <h2 style={{ marginTop: 0 }}>Cadastro rápido</h2>
      <p className="sub" style={{ marginTop: 0 }}>
        Só o necessário para pagar e emitir o recibo. Complete a ficha (documentos, endereço, contrato) depois, na página do funcionário.
      </p>
      <div className="form-grid">
        <div className="field" style={{ gridColumn: 'span 2' }}>
          <label>Nome completo</label>
          <input required value={form.nome} onChange={(e) => set('nome', e.target.value)} />
        </div>
        <div className="field">
          <label>CPF</label>
          <input required value={formatarCpf(form.cpf)} onChange={(e) => set('cpf', e.target.value)} />
        </div>
        <div className="field">
          <label>Função</label>
          <input value={form.cargo} onChange={(e) => set('cargo', e.target.value)} placeholder="ex.: Pedreiro" />
        </div>
        <div className="field">
          <label>Obra</label>
          <select value={form.obra_id} onChange={(e) => set('obra_id', e.target.value)}>
            <option value="">Sem obra</option>
            {obras
              .filter((o) => o.status !== 'concluida')
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nome}
                </option>
              ))}
          </select>
        </div>
        <div className="field">
          <label>Tipo de contratação</label>
          <select value={form.tipo_contrato} onChange={(e) => set('tipo_contrato', e.target.value)}>
            <option value="Diarista">Diarista</option>
            <option value="Empreita">Empreita</option>
            <option value="CLT">CLT</option>
          </select>
        </div>
        <div className="field">
          <label>Início</label>
          <input type="date" value={form.data_admissao} onChange={(e) => set('data_admissao', e.target.value)} />
        </div>
        <div className="field">
          <label>Celular</label>
          <input value={form.telefone} onChange={(e) => set('telefone', e.target.value)} placeholder="(15) 99999-9999" />
        </div>
        <div className="field">
          <label>Tipo de chave PIX</label>
          <select value={form.pix_tipo} onChange={(e) => set('pix_tipo', e.target.value)}>
            {Object.entries(tipoChavePixLabel)
              .filter(([k]) => k !== 'agencia_conta')
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
          </select>
        </div>
        <div className="field">
          <label>Chave PIX</label>
          <input
            value={form.pix_chave}
            onChange={(e) => set('pix_chave', e.target.value)}
            placeholder={form.pix_tipo === 'cpf' ? 'em branco = o próprio CPF' : ''}
          />
        </div>
        <div className="field">
          <label>Valor da diária</label>
          <input inputMode="decimal" value={form.valor_diaria} onChange={(e) => set('valor_diaria', e.target.value)} placeholder="0,00" />
        </div>
      </div>
      {erro && <p className="error-text">{erro}</p>}
      <div className="barra-acoes" style={{ marginTop: 12 }}>
        <button type="submit" className="primary" disabled={salvando}>
          {salvando ? 'Salvando...' : 'Cadastrar e incluir na semana'}
        </button>
        <button type="button" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

// ---------- Outro pagamento (não funcionário) ----------

function OutroPagamento({
  obras,
  folhaId,
  ordem,
  onCancelar,
  onCriado,
}: {
  obras: Obra[]
  folhaId: string
  ordem: number
  onCancelar: () => void
  onCriado: () => void
}) {
  const [form, setForm] = useState({ nome: '', documento: '', obra_id: '', pix_tipo: 'cpf', pix_chave: '', descricao: '', valor: '' })
  const [erro, setErro] = useState<string | null>(null)
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }))

  async function salvar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    const { data, error } = await supabase
      .from('pagamentos_folha')
      .insert({
        folha_id: folhaId,
        nome: form.nome.trim().toUpperCase(),
        documento: form.documento.trim() || null,
        obra_id: form.obra_id || null,
        forma_pagamento: 'pix',
        pix_tipo: form.pix_chave.trim() ? form.pix_tipo : null,
        pix_chave: form.pix_chave.trim() || null,
        funcao: 'Fornecedor',
        ordem,
      })
      .select('id')
      .single()
    if (error) return setErro(error.message)
    if (form.valor) {
      const { error: e2 } = await supabase.from('itens_pagamento').insert({
        pagamento_id: data.id,
        tipo: 'provento',
        categoria: 'servico',
        descricao: form.descricao.trim() || null,
        quantidade: 1,
        valor_unitario: lerValor(form.valor),
      })
      if (e2) return setErro(e2.message)
    }
    onCriado()
  }

  return (
    <form onSubmit={salvar} className="card-secao" style={{ marginTop: 12 }}>
      <h2 style={{ marginTop: 0 }}>Outro pagamento</h2>
      <p className="sub" style={{ marginTop: 0 }}>
        Para quem não é funcionário (marmitaria, fornecedor). Entra no total da obra; o recibo é opcional.
      </p>
      <div className="form-grid">
        <div className="field" style={{ gridColumn: 'span 2' }}>
          <label>Nome / razão social</label>
          <input required value={form.nome} onChange={(e) => set('nome', e.target.value)} />
        </div>
        <div className="field">
          <label>CPF/CNPJ</label>
          <input value={form.documento} onChange={(e) => set('documento', e.target.value)} />
        </div>
        <div className="field">
          <label>Obra</label>
          <select value={form.obra_id} onChange={(e) => set('obra_id', e.target.value)}>
            <option value="">Sem obra</option>
            {obras.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Tipo de chave PIX</label>
          <select value={form.pix_tipo} onChange={(e) => set('pix_tipo', e.target.value)}>
            {Object.entries(tipoChavePixLabel)
              .filter(([k]) => k !== 'agencia_conta')
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            <option value="cnpj">CNPJ</option>
          </select>
        </div>
        <div className="field">
          <label>Chave PIX</label>
          <input value={form.pix_chave} onChange={(e) => set('pix_chave', e.target.value)} />
        </div>
        <div className="field" style={{ gridColumn: 'span 2' }}>
          <label>Descrição</label>
          <input value={form.descricao} onChange={(e) => set('descricao', e.target.value)} placeholder="ex.: 26 marmitas de 27/11 a 04/12" />
        </div>
        <div className="field">
          <label>Valor</label>
          <input inputMode="decimal" value={form.valor} onChange={(e) => set('valor', e.target.value)} placeholder="0,00" />
        </div>
      </div>
      {erro && <p className="error-text">{erro}</p>}
      <div className="barra-acoes" style={{ marginTop: 12 }}>
        <button type="submit" className="primary">
          Incluir na semana
        </button>
        <button type="button" onClick={onCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
