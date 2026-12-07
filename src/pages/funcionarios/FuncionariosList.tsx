import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronRight, Plus, Search, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { formatarData } from '../../lib/formatters'
import { classeStatus, iniciais, normalizar, statusLabel } from '../../lib/funcionarioUi'
import type { FuncionarioComObra, Obra } from '../../lib/types'

// Filtro rápido por situação. "ausentes" = férias + afastados
type FiltroSituacao = 'todos' | 'ativo' | 'ausentes' | 'desligado'
const filtrosSituacao: Array<{ chave: FiltroSituacao; rotulo: string }> = [
  { chave: 'todos', rotulo: 'Todos' },
  { chave: 'ativo', rotulo: 'Ativos' },
  { chave: 'ausentes', rotulo: 'Férias / afastados' },
  { chave: 'desligado', rotulo: 'Desligados' },
]

function encaixaSituacao(f: FuncionarioComObra, filtro: FiltroSituacao): boolean {
  if (filtro === 'todos') return true
  if (filtro === 'ausentes') return f.status === 'ferias' || f.status === 'afastado'
  return f.status === filtro
}

export default function FuncionariosList() {
  const navigate = useNavigate()
  const [funcionarios, setFuncionarios] = useState<FuncionarioComObra[]>([])
  const [obras, setObras] = useState<Obra[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Filtros ficam no endereço: dá para voltar da ficha e reencontrar a mesma lista
  const [parametros, setParametros] = useSearchParams()
  const busca = parametros.get('busca') ?? ''
  const filtroObra = parametros.get('obra') ?? ''
  const situacaoUrl = parametros.get('status') as FiltroSituacao | null
  const situacao: FiltroSituacao = filtrosSituacao.some((s) => s.chave === situacaoUrl) ? situacaoUrl! : 'todos'

  function mudarFiltro(chave: string, valor: string) {
    const novos = new URLSearchParams(parametros)
    if (valor && valor !== 'todos') novos.set(chave, valor)
    else novos.delete(chave)
    setParametros(novos, { replace: true })
  }

  useEffect(() => {
    ;(async () => {
      const [{ data: os }, { data, error }] = await Promise.all([
        supabase.from('obras').select('*').order('nome'),
        supabase.from('funcionarios').select('*, obra:obras(id, nome)').order('nome'),
      ])
      setObras(os ?? [])
      if (error) setError(error.message)
      else setFuncionarios(data as unknown as FuncionarioComObra[])
      setLoading(false)
    })()
  }, [])

  // Busca sem acento e em qualquer parte: nome, função, obra, CPF ou telefone
  const termo = normalizar(busca)
  const digitos = busca.replace(/\D/g, '')
  const filtradosSemSituacao = useMemo(
    () =>
      funcionarios.filter((f) => {
        if (filtroObra === 'sem' ? f.obra_id : filtroObra && f.obra_id !== filtroObra) return false
        if (!termo) return true
        return (
          normalizar(f.nome).includes(termo) ||
          normalizar(f.cargo).includes(termo) ||
          normalizar(f.obra?.nome).includes(termo) ||
          (digitos.length >= 3 && (f.cpf.includes(digitos) || (f.telefone ?? '').replace(/\D/g, '').includes(digitos)))
        )
      }),
    [funcionarios, filtroObra, termo, digitos]
  )
  const filtrados = filtradosSemSituacao.filter((f) => encaixaSituacao(f, situacao))
  const temFiltro = Boolean(busca || filtroObra || situacao !== 'todos')

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24 }}>Funcionários</h1>
          {!loading && (
            <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: 14 }}>
              {temFiltro ? `${filtrados.length} de ${funcionarios.length}` : funcionarios.length} funcionário
              {funcionarios.length !== 1 ? 's' : ''}
            </p>
          )}
        </div>
        <Link to="/funcionarios/novo">
          <button type="button" className="primary">
            <Plus size={16} /> Novo funcionário
          </button>
        </Link>
      </div>

      <div className="form-row" style={{ marginBottom: 12 }}>
        <div className="busca">
          <Search size={16} />
          <input
            type="search"
            placeholder="Buscar por nome, função, obra, CPF ou telefone"
            value={busca}
            onChange={(e) => mudarFiltro('busca', e.target.value)}
            autoFocus
          />
        </div>
        <select value={filtroObra} onChange={(e) => mudarFiltro('obra', e.target.value)}>
          <option value="">Todas as obras</option>
          <option value="sem">Sem obra vinculada</option>
          {obras.map((obra) => (
            <option key={obra.id} value={obra.id}>
              {obra.nome}
            </option>
          ))}
        </select>
      </div>

      <div className="filtros-status" role="group" aria-label="Filtrar por situação">
        {filtrosSituacao.map((s) => (
          <button
            key={s.chave}
            type="button"
            className={situacao === s.chave ? 'ativo' : ''}
            aria-pressed={situacao === s.chave}
            onClick={() => mudarFiltro('status', s.chave)}
          >
            {s.rotulo}
            {!loading && (
              <span className="contagem">{filtradosSemSituacao.filter((f) => encaixaSituacao(f, s.chave)).length}</span>
            )}
          </button>
        ))}
        {temFiltro && (
          <button type="button" className="danger" onClick={() => setParametros({}, { replace: true })}>
            <X size={14} /> Limpar filtros
          </button>
        )}
      </div>

      {loading && <p>Carregando...</p>}
      {error && <p className="error-text">Erro ao carregar funcionários: {error}</p>}

      {!loading && !error && filtrados.length === 0 && (
        <p className="vazio" style={{ padding: '24px 0' }}>
          {funcionarios.length === 0 ? 'Cadastre o primeiro funcionário.' : 'Ninguém encontrado com esses filtros.'}
        </p>
      )}

      {!loading && filtrados.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Funcionário</th>
              <th>Obra</th>
              <th>Admissão</th>
              <th>Status</th>
              <th style={{ width: 32 }}></th>
            </tr>
          </thead>
          <tbody>
            {filtrados.map((f) => (
              <tr key={f.id} className="clicavel" onClick={() => navigate(`/funcionarios/${f.id}`)}>
                <td>
                  <Link
                    to={`/funcionarios/${f.id}`}
                    className="pessoa"
                    style={{ color: 'inherit', textDecoration: 'none' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="avatar pequeno" aria-hidden="true">
                      {iniciais(f.nome)}
                    </span>
                    <span>
                      <span style={{ display: 'block', fontWeight: 500 }}>{f.nome}</span>
                      <span className="sub">{f.cargo ?? 'Função não informada'}</span>
                    </span>
                  </Link>
                </td>
                <td>{f.obra?.nome ?? <span className="sub">Sem obra</span>}</td>
                <td>{formatarData(f.data_admissao)}</td>
                <td>
                  <span className={`badge ${classeStatus[f.status]}`}>{statusLabel[f.status]}</span>
                </td>
                <td style={{ color: 'var(--text-muted)' }}>
                  <ChevronRight size={18} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
