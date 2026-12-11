import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Wallet } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { Funcionario } from '../../lib/types'
import {
  arred,
  dadosPagamentoDoCadastro,
  formatarMoeda,
  periodoFolha,
  type FolhaPagamento,
} from '../../lib/pagamentos'
import { formatarData } from '../../lib/formatters'

interface FolhaResumo extends FolhaPagamento {
  pagamentos_folha: Array<{ id: string; itens_pagamento: Array<{ tipo: string; valor: number }> }>
}

type ModoInicio = 'anterior' | 'ativos' | 'vazia'

function isoLocal(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${dia}`
}

/** Segunda e sábado da semana corrente */
function semanaAtual() {
  const hoje = new Date()
  const seg = new Date(hoje)
  seg.setDate(hoje.getDate() - ((hoje.getDay() + 6) % 7))
  const sab = new Date(seg)
  sab.setDate(seg.getDate() + 5)
  return { inicio: isoLocal(seg), fim: isoLocal(sab), pagamento: isoLocal(sab) }
}

export default function PagamentosList() {
  const navigate = useNavigate()
  const [folhas, setFolhas] = useState<FolhaResumo[]>([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState<string | null>(null)

  const [criando, setCriando] = useState(false)
  const padrao = semanaAtual()
  const [inicio, setInicio] = useState(padrao.inicio)
  const [fim, setFim] = useState(padrao.fim)
  const [dataPagamento, setDataPagamento] = useState(padrao.pagamento)
  const [modo, setModo] = useState<ModoInicio>('anterior')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    carregar()
  }, [])

  async function carregar() {
    setLoading(true)
    const { data, error } = await supabase
      .from('folhas_pagamento')
      .select('*, pagamentos_folha(id, itens_pagamento(tipo, valor))')
      .order('semana_inicio', { ascending: false })
    if (error) setErro(error.message)
    else setFolhas((data ?? []) as FolhaResumo[])
    setLoading(false)
  }

  function totalFolha(f: FolhaResumo) {
    let t = 0
    for (const p of f.pagamentos_folha) for (const i of p.itens_pagamento) t += i.tipo === 'provento' ? Number(i.valor) : -Number(i.valor)
    return arred(t)
  }

  async function criarSemana(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (fim < inicio) {
      setErro('O fim da semana precisa ser depois do início.')
      return
    }
    setSalvando(true)
    try {
      const { data: folha, error } = await supabase
        .from('folhas_pagamento')
        .insert({ semana_inicio: inicio, semana_fim: fim, data_pagamento: dataPagamento || null })
        .select('id')
        .single()
      if (error) throw error

      if (modo === 'anterior') await copiarSemanaAnterior(folha.id)
      else if (modo === 'ativos') await incluirAtivos(folha.id)

      navigate(`/pagamentos/${folha.id}`)
    } catch (e) {
      setErro(e instanceof Error ? e.message : (e as { message?: string }).message ?? 'Erro ao criar a semana.')
      setSalvando(false)
    }
  }

  /** Mesmas pessoas e lançamentos da última semana (a RH ajusta as quantidades) */
  async function copiarSemanaAnterior(novaId: string) {
    const anterior = folhas[0]
    if (!anterior) return incluirAtivos(novaId)
    const { data, error } = await supabase
      .from('pagamentos_folha')
      .select('*, itens_pagamento(*), funcionario:funcionarios(status)')
      .eq('folha_id', anterior.id)
      .order('ordem')
    if (error) throw error
    for (const p of data ?? []) {
      // Desligados não voltam para a semana nova
      if (p.funcionario && p.funcionario.status === 'desligado') continue
      const { id: _id, folha_id: _f, itens_pagamento, funcionario: _fu, created_at: _c, updated_at: _u, recibo_assinado_path: _r, ...resto } = p
      const { data: novo, error: e1 } = await supabase
        .from('pagamentos_folha')
        .insert({ ...resto, folha_id: novaId })
        .select('id')
        .single()
      if (e1) throw e1
      const itens = (itens_pagamento ?? []).map(
        ({ id: _i, pagamento_id: _p, valor: _v, created_at: _ci, ...item }: Record<string, unknown>) => ({ ...item, pagamento_id: novo.id })
      )
      if (itens.length) {
        const { error: e2 } = await supabase.from('itens_pagamento').insert(itens)
        if (e2) throw e2
      }
    }
  }

  /** Funcionários ativos (e de férias/afastados não), sem lançamentos */
  async function incluirAtivos(novaId: string) {
    const { data, error } = await supabase
      .from('funcionarios')
      .select('*')
      .eq('status', 'ativo')
      .order('nome')
    if (error) throw error
    const linhas = ((data ?? []) as Funcionario[]).map((f, i) => ({
      folha_id: novaId,
      funcionario_id: f.id,
      obra_id: f.obra_id,
      nome: f.nome,
      documento: f.cpf,
      funcao: f.cargo,
      ordem: i,
      ...dadosPagamentoDoCadastro(f),
    }))
    if (linhas.length) {
      const { error: e } = await supabase.from('pagamentos_folha').insert(linhas)
      if (e) throw e
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
        <h1 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Wallet size={24} /> Pagamentos
        </h1>
        {!criando && (
          <button type="button" className="primary" onClick={() => setCriando(true)}>
            <Plus size={16} /> Nova semana
          </button>
        )}
      </div>

      {criando && (
        <form onSubmit={criarSemana} className="card-secao" style={{ marginBottom: 20 }}>
          <h2 style={{ marginTop: 0 }}>Nova semana de pagamentos</h2>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="ini">Início</label>
              <input id="ini" type="date" required value={inicio} onChange={(e) => setInicio(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="fim">Fim</label>
              <input id="fim" type="date" required value={fim} onChange={(e) => setFim(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="pag">Data do pagamento</label>
              <input id="pag" type="date" value={dataPagamento} onChange={(e) => setDataPagamento(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="modo">Começar com</label>
              <select id="modo" value={modo} onChange={(e) => setModo(e.target.value as ModoInicio)}>
                <option value="anterior">
                  {folhas[0] ? `Cópia da semana ${periodoFolha(folhas[0])}` : 'Funcionários ativos (não há semana anterior)'}
                </option>
                <option value="ativos">Funcionários ativos, sem lançamentos</option>
                <option value="vazia">Em branco</option>
              </select>
            </div>
          </div>
          {modo === 'anterior' && folhas[0] && (
            <p className="sub" style={{ margin: '4px 0 0' }}>
              Copia as pessoas, os dados de pagamento e os lançamentos (quantidades e valores) para você só ajustar. Desligados ficam de fora.
            </p>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button type="submit" className="primary" disabled={salvando}>
              {salvando ? 'Criando...' : 'Criar semana'}
            </button>
            <button type="button" onClick={() => setCriando(false)} disabled={salvando}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {erro && <p className="error-text">{erro}</p>}
      {loading && <p>Carregando...</p>}
      {!loading && folhas.length === 0 && !criando && <p>Nenhuma semana de pagamentos ainda. Clique em “Nova semana”.</p>}

      {folhas.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Semana</th>
              <th>Pagamento</th>
              <th>Pessoas</th>
              <th style={{ textAlign: 'right' }}>Total líquido</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {folhas.map((f) => (
              <tr key={f.id}>
                <td>
                  <Link to={`/pagamentos/${f.id}`}>{periodoFolha(f)}</Link>
                </td>
                <td>{formatarData(f.data_pagamento)}</td>
                <td>{f.pagamentos_folha.length}</td>
                <td style={{ textAlign: 'right' }}>{formatarMoeda(totalFolha(f))}</td>
                <td>
                  <span className={`badge ${f.status === 'fechada' ? 'ok' : 'aviso'}`}>{f.status === 'fechada' ? 'Fechada' : 'Aberta'}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
