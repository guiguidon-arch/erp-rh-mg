import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DatabaseBackup, ShieldCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { acaoAuditoriaLabel, tabelaAuditoriaLabel } from '../lib/auditoria'
import { chamarApi } from '../lib/autentique'

interface Registro {
  id: number
  quando: string
  usuario_email: string | null
  acao: string
  tabela: string | null
  registro_id: string | null
  funcionario_id: string | null
  descricao: string | null
  detalhes: Record<string, unknown> | null
}

const POR_PAGINA = 100

// Nomes amigáveis dos campos mais comuns (os demais aparecem como estão no banco)
const campoLabel: Record<string, string> = {
  nome: 'nome',
  cargo: 'função',
  salario: 'salário',
  obra_id: 'obra',
  status: 'status',
  tipo_contrato: 'tipo de contrato',
  data_admissao: 'admissão',
  banco: 'banco',
  agencia: 'agência',
  conta: 'conta',
  pix_chave: 'chave PIX',
  telefone: 'telefone',
  email: 'e-mail',
  endereco: 'endereço',
  storage_path_assinado: 'PDF assinado arquivado',
  valor_unitario: 'valor unitário',
  quantidade: 'quantidade',
  forma_pagamento: 'forma de pagamento',
  recibo_assinado_path: 'recibo assinado',
  semana_inicio: 'início da semana',
  semana_fim: 'fim da semana',
  data_pagamento: 'data de pagamento',
  valor_diaria: 'valor da diária',
  valor_hora_extra: 'valor da hora extra',
  valor_bonus_dia: 'bônus por dia',
  valor_vt_dia: 'vT por dia',
  pagamento_favorecido: 'favorecido do pagamento',
  data_devolucao: 'devolução',
  experiencia_prorrogada: 'experiência prorrogada',
  experiencia_efetivado_em: 'efetivado em',
  desligamento_data: 'último dia',
  desligamento_tipo: 'tipo de desligamento',
  desligamento_aviso: 'aviso prévio',
  desligamento_verbas_pagas_em: 'verbas pagas em',
  desligamento_aso_ok: 'ASO demissional',
  enviado_contabilidade_em: 'enviado à contabilidade',
  desligamento_enviado_contabilidade_em: 'desligamento enviado à contabilidade',
  pis: 'PIS',
  cpf: 'CPF',
}

function valorCurto(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'sim' : 'não'
  const texto = String(v)
  if (/^\d{4}-\d{2}-\d{2}/.test(texto)) return texto.slice(0, 10).split('-').reverse().join('/')
  return texto.length > 40 ? texto.slice(0, 40) + '…' : texto
}

function resumoDetalhes(r: Registro): string {
  if (r.descricao) return r.descricao
  const d = r.detalhes
  if (!d) return ''
  if (r.acao === 'alterar') {
    return Object.entries(d)
      .map(([campo, par]) => {
        const [antes, depois] = Array.isArray(par) ? par : [null, par]
        if (campo === 'obra_id') return 'obra alterada'
        return `${campoLabel[campo] ?? campo}: ${valorCurto(antes)} → ${valorCurto(depois)}`
      })
      .join('; ')
  }
  // Inclusão/exclusão: mostra o "nome" do registro
  const nome = d.nome ?? d.nome_arquivo ?? d.tipo_epi ?? d.razao_social ?? d.tipo_documento ?? d.escopo_servico
  return nome ? valorCurto(nome) : ''
}

function dataHora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export default function Auditoria() {
  const [registros, setRegistros] = useState<Registro[]>([])
  const [nomes, setNomes] = useState<Map<string, string>>(new Map())
  const [carregando, setCarregando] = useState(true)
  const [temMais, setTemMais] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const [filtroAcao, setFiltroAcao] = useState('')
  const [filtroFuncionario, setFiltroFuncionario] = useState('')
  const [filtroUsuario, setFiltroUsuario] = useState('')
  const [usuarios, setUsuarios] = useState<string[]>([])

  const [fazendoBackup, setFazendoBackup] = useState(false)
  const [avisoBackup, setAvisoBackup] = useState<string | null>(null)

  useEffect(() => {
    supabase
      .from('funcionarios')
      .select('id, nome')
      .order('nome')
      .then(({ data }) => setNomes(new Map((data ?? []).map((f) => [f.id as string, f.nome as string]))))
    supabase
      .from('auditoria')
      .select('usuario_email')
      .not('usuario_email', 'is', null)
      .order('quando', { ascending: false })
      .limit(1000)
      .then(({ data }) => setUsuarios([...new Set((data ?? []).map((r) => r.usuario_email as string))].sort()))
  }, [])

  useEffect(() => {
    carregar(0)
  }, [filtroAcao, filtroFuncionario, filtroUsuario])

  async function carregar(inicio: number) {
    setCarregando(true)
    setErro(null)
    let consulta = supabase
      .from('auditoria')
      .select('*')
      .order('quando', { ascending: false })
      .range(inicio, inicio + POR_PAGINA - 1)
    if (filtroAcao === 'alteracoes') consulta = consulta.in('acao', ['inserir', 'alterar', 'excluir'])
    else if (filtroAcao === 'acessos') consulta = consulta.in('acao', ['visualizar', 'baixar', 'gerar_pdf'])
    else if (filtroAcao) consulta = consulta.eq('acao', filtroAcao)
    if (filtroFuncionario) consulta = consulta.eq('funcionario_id', filtroFuncionario)
    if (filtroUsuario === 'sistema') consulta = consulta.is('usuario_email', null)
    else if (filtroUsuario) consulta = consulta.eq('usuario_email', filtroUsuario)

    const { data, error } = await consulta
    setCarregando(false)
    if (error) {
      setErro(
        error.message.includes('auditoria')
          ? 'A tabela de auditoria ainda não existe. Rode a migration 0013 no Supabase.'
          : error.message
      )
      return
    }
    const novos = (data ?? []) as Registro[]
    setRegistros((atuais) => (inicio === 0 ? novos : [...atuais, ...novos]))
    setTemMais(novos.length === POR_PAGINA)
  }

  async function fazerBackup() {
    setFazendoBackup(true)
    setAvisoBackup(null)
    try {
      const resposta = await chamarApi('/api/backup', {})
      const dados = await resposta.json().catch(() => ({}))
      if (!resposta.ok) throw new Error(dados.error || 'Erro ao fazer o backup.')
      setAvisoBackup(
        dados.configurado === false
          ? 'SharePoint não configurado: backup não foi gravado.'
          : `Backup gravado no SharePoint (${dados.arquivo}, ${dados.registros} registros).`
      )
      carregar(0)
    } catch (e) {
      setAvisoBackup(e instanceof Error ? e.message : 'Erro ao fazer o backup.')
    } finally {
      setFazendoBackup(false)
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: 24, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={24} /> Auditoria
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: 14 }}>
            Quem abriu, baixou, incluiu, alterou ou excluiu dados de funcionários e prestadores (LGPD). Os registros não podem ser
            editados nem apagados.
          </p>
        </div>
        <button type="button" onClick={fazerBackup} disabled={fazendoBackup}>
          <DatabaseBackup size={16} /> {fazendoBackup ? 'Fazendo backup...' : 'Fazer backup agora'}
        </button>
      </div>
      {avisoBackup && <p className="nota">{avisoBackup}</p>}

      <div className="form-row" style={{ margin: '20px 0 12px', flexWrap: 'wrap' }}>
        <select value={filtroAcao} onChange={(e) => setFiltroAcao(e.target.value)} aria-label="Filtrar por ação">
          <option value="">Todas as ações</option>
          <option value="alteracoes">Só inclusões, alterações e exclusões</option>
          <option value="acessos">Só acessos (abrir, baixar, gerar PDF)</option>
          {Object.entries(acaoAuditoriaLabel).map(([valor, rotulo]) => (
            <option key={valor} value={valor}>
              {rotulo}
            </option>
          ))}
        </select>
        <select value={filtroUsuario} onChange={(e) => setFiltroUsuario(e.target.value)} aria-label="Filtrar por usuário">
          <option value="">Todos os usuários</option>
          <option value="sistema">Sistema (automático)</option>
          {usuarios.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
        <select value={filtroFuncionario} onChange={(e) => setFiltroFuncionario(e.target.value)} aria-label="Filtrar por funcionário">
          <option value="">Todos os funcionários</option>
          {[...nomes.entries()].map(([id, nome]) => (
            <option key={id} value={id}>
              {nome}
            </option>
          ))}
        </select>
      </div>

      {erro && <p className="error-text">{erro}</p>}
      {!erro && registros.length === 0 && !carregando && <p className="vazio">Nenhum registro encontrado.</p>}

      {registros.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Quando</th>
              <th>Usuário</th>
              <th>Ação</th>
              <th>Funcionário</th>
              <th>Detalhes</th>
            </tr>
          </thead>
          <tbody>
            {registros.map((r) => (
              <tr key={r.id}>
                <td style={{ whiteSpace: 'nowrap' }}>{dataHora(r.quando)}</td>
                <td>{r.usuario_email ?? <span className="sub">Sistema</span>}</td>
                <td>
                  {acaoAuditoriaLabel[r.acao] ?? r.acao}
                  {r.tabela && r.acao !== 'visualizar' && (
                    <span className="sub">{tabelaAuditoriaLabel[r.tabela] ?? r.tabela}</span>
                  )}
                </td>
                <td>
                  {r.funcionario_id ? (
                    nomes.has(r.funcionario_id) ? (
                      <Link to={`/funcionarios/${r.funcionario_id}`}>{nomes.get(r.funcionario_id)}</Link>
                    ) : (
                      <span className="sub">(excluído)</span>
                    )
                  ) : (
                    '—'
                  )}
                </td>
                <td className="auditoria-detalhes">{resumoDetalhes(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {carregando && <p>Carregando...</p>}
      {!carregando && temMais && (
        <button type="button" style={{ marginTop: 12 }} onClick={() => carregar(registros.length)}>
          Carregar mais
        </button>
      )}
    </div>
  )
}
