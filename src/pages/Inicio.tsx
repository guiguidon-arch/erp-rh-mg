import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Building2, CalendarClock, FileSignature, Plus, UserPlus, Users } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatarData } from '../lib/formatters'
import { categoriaLabel } from '../lib/documentos'
import { alertasDoFuncionario, checklistAdmissao } from '../lib/prazos'
import type {
  CategoriaDocumento,
  FeriasFuncionario,
  Funcionario,
  StatusFuncionario,
  TipoDocumentoAssinatura,
} from '../lib/types'

const DIAS_AVISO = 30

const tipoDocumentoLabel: Record<TipoDocumentoAssinatura, string> = {
  ficha_registro: 'Ficha de Cadastro',
  contrato_experiencia: 'Contrato de Experiência',
  contrato_prestacao: 'Contrato de Prestação de Serviços',
  ficha_epi: 'Ficha de EPI',
  recibo_pagamento: 'Recibo de Pagamento',
}

interface FuncionarioResumo extends Funcionario {
  obra: { nome: string } | null
}

interface Alerta {
  chave: string
  titulo: string
  pessoa: string
  link: string
  data: string
  vencido: boolean
}

interface Pendente {
  id: string
  documento: string
  pessoa: string
  link: string
  enviadoEm: string
}

function hojeISO(): string {
  return new Date().toISOString().slice(0, 10)
}

function somarDias(dias: number): string {
  const d = new Date()
  d.setDate(d.getDate() + dias)
  return d.toISOString().slice(0, 10)
}

function saudacao(): string {
  const hora = new Date().getHours()
  if (hora < 12) return 'Bom dia'
  if (hora < 18) return 'Boa tarde'
  return 'Boa noite'
}

export default function Inicio() {
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [funcionarios, setFuncionarios] = useState<FuncionarioResumo[]>([])
  const [alertas, setAlertas] = useState<Alerta[]>([])
  const [pendentes, setPendentes] = useState<Pendente[]>([])
  // Progresso do checklist de admissão por funcionário: [feitos, total]
  const [admissao, setAdmissao] = useState<Record<string, [number, number]>>({})

  useEffect(() => {
    carregar()
  }, [])

  async function carregar() {
    const limite = somarDias(DIAS_AVISO)
    const hoje = hojeISO()

    const [rFunc, rDocs, rEnvios, rFerias, rTodosDocs, rTodosEnvios] = await Promise.all([
      supabase.from('funcionarios').select('*, obra:obras(nome)').order('nome'),
      supabase
        .from('documentos_funcionario')
        .select('id, categoria, data_vencimento, funcionario:funcionarios(id, nome, status)')
        .not('data_vencimento', 'is', null)
        .lte('data_vencimento', limite)
        .order('data_vencimento'),
      supabase
        .from('envios_assinatura')
        .select('id, tipo_documento, created_at, funcionario:funcionarios(id, nome), prestador:prestadores(id, razao_social)')
        .eq('status', 'enviado')
        .order('created_at'),
      supabase.from('ferias_funcionario').select('funcionario_id, periodo_aquisitivo_inicio, dias'),
      supabase.from('documentos_funcionario').select('funcionario_id, categoria'),
      supabase.from('envios_assinatura').select('funcionario_id, tipo_documento, status').not('funcionario_id', 'is', null),
    ])

    const falha = rFunc.error ?? rDocs.error ?? rEnvios.error ?? rFerias.error ?? rTodosDocs.error ?? rTodosEnvios.error
    if (falha) {
      setErro(falha.message)
      setCarregando(false)
      return
    }

    const lista = (rFunc.data ?? []) as unknown as FuncionarioResumo[]
    setFuncionarios(lista)

    // Alertas: documentos com vencimento e CNHs vencidas ou vencendo (só de quem não foi desligado)
    const novosAlertas: Alerta[] = []
    for (const d of (rDocs.data ?? []) as unknown as Array<{
      id: string
      categoria: CategoriaDocumento
      data_vencimento: string
      funcionario: { id: string; nome: string; status: StatusFuncionario } | null
    }>) {
      if (!d.funcionario || d.funcionario.status === 'desligado') continue
      novosAlertas.push({
        chave: `doc-${d.id}`,
        titulo: `${categoriaLabel[d.categoria]}: ${d.data_vencimento < hoje ? 'vencido' : 'vence'}`,
        pessoa: d.funcionario.nome,
        link: `/funcionarios/${d.funcionario.id}?aba=documentos`,
        data: d.data_vencimento,
        vencido: d.data_vencimento < hoje,
      })
    }
    for (const f of lista) {
      if (f.status === 'desligado' || !f.cnh_data_vencimento || f.cnh_data_vencimento > limite) continue
      novosAlertas.push({
        chave: `cnh-${f.id}`,
        titulo: `CNH: ${f.cnh_data_vencimento < hoje ? 'vencida' : 'vence'}`,
        pessoa: f.nome,
        link: `/funcionarios/${f.id}`,
        data: f.cnh_data_vencimento,
        vencido: f.cnh_data_vencimento < hoje,
      })
    }

    // Prazos de RH: experiência, férias e pagamento de rescisão
    const feriasPorFunc = new Map<string, Pick<FeriasFuncionario, 'periodo_aquisitivo_inicio' | 'dias'>[]>()
    for (const r of (rFerias.data ?? []) as Array<{ funcionario_id: string; periodo_aquisitivo_inicio: string; dias: number }>) {
      feriasPorFunc.set(r.funcionario_id, [...(feriasPorFunc.get(r.funcionario_id) ?? []), r])
    }
    for (const f of lista) {
      for (const a of alertasDoFuncionario(f, feriasPorFunc.get(f.id) ?? [])) {
        novosAlertas.push({
          chave: a.chave,
          titulo: a.titulo,
          pessoa: f.nome,
          link: `/funcionarios/${f.id}?aba=${a.aba}`,
          data: a.data,
          vencido: a.vencido,
        })
      }
    }

    novosAlertas.sort((a, b) => a.data.localeCompare(b.data))
    setAlertas(novosAlertas)

    // Checklist de admissão (para os admitidos recentemente)
    const docsPorFunc = new Map<string, Array<{ categoria: CategoriaDocumento }>>()
    for (const d of (rTodosDocs.data ?? []) as Array<{ funcionario_id: string; categoria: CategoriaDocumento }>) {
      docsPorFunc.set(d.funcionario_id, [...(docsPorFunc.get(d.funcionario_id) ?? []), d])
    }
    const enviosPorFunc = new Map<string, Array<{ tipo_documento: TipoDocumentoAssinatura; status: string }>>()
    for (const e of (rTodosEnvios.data ?? []) as Array<{
      funcionario_id: string
      tipo_documento: TipoDocumentoAssinatura
      status: string
    }>) {
      enviosPorFunc.set(e.funcionario_id, [...(enviosPorFunc.get(e.funcionario_id) ?? []), e])
    }
    const progresso: Record<string, [number, number]> = {}
    for (const f of lista) {
      const itens = checklistAdmissao(f, docsPorFunc.get(f.id) ?? [], enviosPorFunc.get(f.id) ?? [])
      progresso[f.id] = [itens.filter((i) => i.ok).length, itens.length]
    }
    setAdmissao(progresso)

    setPendentes(
      ((rEnvios.data ?? []) as unknown as Array<{
        id: string
        tipo_documento: TipoDocumentoAssinatura
        created_at: string
        funcionario: { id: string; nome: string } | null
        prestador: { id: string; razao_social: string } | null
      }>).map((e) => ({
        id: e.id,
        documento: tipoDocumentoLabel[e.tipo_documento],
        pessoa: e.funcionario?.nome ?? e.prestador?.razao_social ?? '—',
        link: e.funcionario ? `/funcionarios/${e.funcionario.id}?aba=documentos` : `/prestadores/${e.prestador?.id}`,
        enviadoEm: e.created_at,
      }))
    )
    setCarregando(false)
  }

  if (carregando) return <p>Carregando...</p>
  if (erro) return <p className="error-text">Erro ao carregar o resumo: {erro}</p>

  const ativos = funcionarios.filter((f) => f.status === 'ativo')
  const ausentes = funcionarios.filter((f) => f.status === 'ferias' || f.status === 'afastado')
  const vencidos = alertas.filter((a) => a.vencido).length

  // Quantos ativos em cada obra (maior primeiro)
  const porObra = new Map<string, number>()
  for (const f of ativos) {
    const obra = f.obra?.nome ?? 'Sem obra'
    porObra.set(obra, (porObra.get(obra) ?? 0) + 1)
  }
  const obras = [...porObra.entries()].sort((a, b) => b[1] - a[1])
  const maiorObra = Math.max(1, ...obras.map(([, n]) => n))

  const admissoesRecentes = funcionarios
    .filter((f) => f.status !== 'desligado' && f.data_admissao && f.data_admissao >= somarDias(-60))
    .sort((a, b) => (b.data_admissao ?? '').localeCompare(a.data_admissao ?? ''))
    .slice(0, 5)

  const dataLonga = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
  const dataHoje = dataLonga.charAt(0).toUpperCase() + dataLonga.slice(1)

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: 24 }}>{saudacao()}!</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)' }}>{dataHoje}</p>
        </div>
        <Link to="/funcionarios/novo">
          <button type="button" className="primary">
            <Plus size={16} /> Novo funcionário
          </button>
        </Link>
      </div>

      <div className="metricas">
        <Link to="/funcionarios" className="metrica">
          <span className="metrica-icone">
            <Users size={18} />
          </span>
          <span className="metrica-valor">{ativos.length}</span>
          <span className="metrica-rotulo">Funcionários ativos</span>
        </Link>
        <Link to="/funcionarios?status=ausentes" className="metrica">
          <span className="metrica-icone info">
            <CalendarClock size={18} />
          </span>
          <span className="metrica-valor">{ausentes.length}</span>
          <span className="metrica-rotulo">Em férias ou afastados</span>
        </Link>
        <a href="#alertas" className="metrica">
          <span className={`metrica-icone ${vencidos > 0 ? 'perigo' : alertas.length > 0 ? 'aviso' : ''}`}>
            <AlertTriangle size={18} />
          </span>
          <span className="metrica-valor">{alertas.length}</span>
          <span className="metrica-rotulo">
            Prazos e vencimentos {vencidos > 0 ? `(${vencidos} atrasado${vencidos > 1 ? 's' : ''})` : 'próximos'}
          </span>
        </a>
        <a href="#pendentes" className="metrica">
          <span className={`metrica-icone ${pendentes.length > 0 ? 'aviso' : ''}`}>
            <FileSignature size={18} />
          </span>
          <span className="metrica-valor">{pendentes.length}</span>
          <span className="metrica-rotulo">Assinaturas pendentes</span>
        </a>
      </div>

      <div className="grade-inicio">
        <section className="painel" id="alertas">
          <h2>
            <AlertTriangle size={18} /> Prazos e vencimentos
          </h2>
          {alertas.length === 0 ? (
            <p className="vazio">Nenhum prazo ou documento vencendo nos próximos dias.</p>
          ) : (
            <ul className="lista-simples">
              {alertas.map((a) => (
                <li key={a.chave}>
                  <Link to={a.link}>
                    <span>
                      <strong>{a.titulo}</strong>
                      <span className="sub">{a.pessoa}</span>
                    </span>
                    <span className={`badge ${a.vencido ? 'perigo' : 'aviso'}`}>{formatarData(a.data)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="painel" id="pendentes">
          <h2>
            <FileSignature size={18} /> Aguardando assinatura
          </h2>
          {pendentes.length === 0 ? (
            <p className="vazio">Nenhum documento aguardando assinatura.</p>
          ) : (
            <ul className="lista-simples">
              {pendentes.map((p) => (
                <li key={p.id}>
                  <Link to={p.link}>
                    <span>
                      <strong>{p.documento}</strong>
                      <span className="sub">{p.pessoa}</span>
                    </span>
                    <span className="sub">enviado {formatarData(p.enviadoEm)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="painel">
          <h2>
            <Building2 size={18} /> Ativos por obra
          </h2>
          {obras.length === 0 ? (
            <p className="vazio">Nenhum funcionário ativo.</p>
          ) : (
            <ul className="barras">
              {obras.map(([obra, n]) => (
                <li key={obra}>
                  <span className="barra-rotulo">{obra}</span>
                  <span className="barra-trilho">
                    <span className="barra" style={{ width: `${(n / maiorObra) * 100}%` }} />
                  </span>
                  <span className="barra-valor">{n}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="painel">
          <h2>
            <UserPlus size={18} /> Admissões recentes
          </h2>
          {admissoesRecentes.length === 0 ? (
            <p className="vazio">Nenhuma admissão nos últimos 60 dias.</p>
          ) : (
            <ul className="lista-simples">
              {admissoesRecentes.map((f) => (
                <li key={f.id}>
                  <Link to={`/funcionarios/${f.id}?aba=admissao`}>
                    <span>
                      <strong>{f.nome}</strong>
                      <span className="sub">
                        {f.obra?.nome ?? 'Sem obra'} · {formatarData(f.data_admissao)}
                      </span>
                    </span>
                    {admissao[f.id] && (
                      <span className={`badge ${admissao[f.id][0] === admissao[f.id][1] ? 'ok' : 'aviso'}`}>
                        {admissao[f.id][0] === admissao[f.id][1]
                          ? 'Admissão completa'
                          : `Admissão ${admissao[f.id][0]}/${admissao[f.id][1]}`}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
