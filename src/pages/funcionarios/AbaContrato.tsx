import { useState, type FormEvent } from 'react'
import { CalendarClock, CalendarDays, LogOut, Trash2, Undo2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { formatarData } from '../../lib/formatters'
import {
  checklistDesligamento,
  DIAS_EXPERIENCIA,
  ehCltOuDiarista,
  hojeISO,
  periodosFerias,
  prazoPagamentoRescisao,
  situacaoExperiencia,
  somarDias,
  type PeriodoFerias,
} from '../../lib/prazos'
import {
  avisoPrevioLabel,
  tipoDesligamentoLabel,
  type AvisoPrevio,
  type EpiFuncionario,
  type FeriasFuncionario,
  type FuncionarioComObra,
  type TipoDesligamento,
} from '../../lib/types'
import { ListaChecklist } from './ListaChecklist'
import { PainelContabilidade } from './PainelContabilidade'

interface Props {
  funcionario: FuncionarioComObra
  ferias: FeriasFuncionario[]
  epis: EpiFuncionario[]
  onAtualizar: () => void
  onIrPara: (aba: 'epis') => void
}

const situacaoPeriodoLabel: Record<PeriodoFerias['situacao'], { texto: string; classe: string }> = {
  em_aquisicao: { texto: 'Em aquisição', classe: 'info' },
  quitado: { texto: 'Quitado', classe: 'ok' },
  a_vencer: { texto: 'Disponível', classe: 'marca' },
  vence_em_breve: { texto: 'Vence em breve', classe: 'aviso' },
  vencido: { texto: 'Vencido (dobra)', classe: 'perigo' },
}

export function AbaContrato({ funcionario, ferias, epis, onAtualizar, onIrPara }: Props) {
  const [erro, setErro] = useState<string | null>(null)
  const clt = ehCltOuDiarista(funcionario)

  async function atualizarFuncionario(campos: Record<string, unknown>) {
    setErro(null)
    const { error } = await supabase.from('funcionarios').update(campos).eq('id', funcionario.id)
    if (error) setErro(error.message)
    else onAtualizar()
  }

  // Diarista que termina a experiência e segue como empreiteiro (contrato de prestação de serviços)
  async function passarParaEmpreita() {
    const ok = window.confirm(
      'Passar este diarista para EMPREITA?\n\n' +
        'O cadastro muda para o tipo "Empreita" e passa a gerar o Contrato de Prestação de Serviços. ' +
        'Experiência e férias deixam de ser controladas.\n\n' +
        'Atenção: só é seguro se ele passar a trabalhar de fato como autônomo (por serviço/empreitada, sem horário ' +
        'fixo nem subordinação ao encarregado). Se a rotina continuar a mesma, a Justiça do Trabalho pode reconhecer ' +
        'o vínculo CLT por todo o período.'
    )
    if (!ok) return
    setErro(null)
    const { error } = await supabase
      .from('funcionarios')
      .update({ tipo_contrato: 'Empreita', jornada: 'Não se aplica' })
      .eq('id', funcionario.id)
    if (error) {
      setErro(error.message)
      return
    }
    await supabase.from('historico_funcionario').insert({
      funcionario_id: funcionario.id,
      tipo: 'mudanca_tipo_contrato',
      campo: 'tipo_contrato',
      valor_anterior: funcionario.tipo_contrato ?? '—',
      valor_novo: 'Empreita',
      observacao: 'Fim da experiência: passou para empreita',
    })
    onAtualizar()
  }

  return (
    <>
      {erro && <p className="error-text">{erro}</p>}
      {clt && (
        <PainelExperiencia
          funcionario={funcionario}
          atualizar={atualizarFuncionario}
          onPassarEmpreita={funcionario.tipo_contrato === 'Diarista' ? passarParaEmpreita : undefined}
        />
      )}
      {clt && <PainelFerias funcionario={funcionario} ferias={ferias} onAtualizar={onAtualizar} onErro={setErro} />}
      {!clt && (
        <section className="painel">
          <h2>
            <CalendarClock size={18} /> Prazos
          </h2>
          <p className="vazio">
            Experiência e férias só são controladas para CLT e Diarista
            {funcionario.tipo_contrato ? ` (este cadastro é ${funcionario.tipo_contrato})` : ' (tipo de contrato não informado)'}.
          </p>
        </section>
      )}
      <PainelDesligamento
        funcionario={funcionario}
        epis={epis}
        atualizar={atualizarFuncionario}
        onAtualizar={onAtualizar}
        onIrPara={onIrPara}
        onErro={setErro}
      />
    </>
  )
}

// ---------------- Experiência ----------------

function PainelExperiencia({
  funcionario,
  atualizar,
  onPassarEmpreita,
}: {
  funcionario: FuncionarioComObra
  atualizar: (campos: Record<string, unknown>) => Promise<void>
  /** Só para Diarista: ao fim da experiência, escolher entre efetivar (CLT) ou empreita */
  onPassarEmpreita?: () => void
}) {
  const sit = situacaoExperiencia(funcionario)
  const adm = funcionario.data_admissao
  const diarista = Boolean(onPassarEmpreita)
  // Diarista ainda sem decisão: em experiência, vencida, ou passou dos 90 dias sem efetivar
  const podeEscolherEmpreita =
    diarista && (sit.tipo === 'em_curso' || sit.tipo === 'vencida_sem_decisao' || (sit.tipo === 'efetivado' && sit.automatico))

  return (
    <section className="painel">
      <h2>
        <CalendarClock size={18} /> Contrato de experiência
      </h2>
      {!adm ? (
        <p className="vazio">Informe a data de admissão no cadastro para acompanhar a experiência.</p>
      ) : funcionario.status === 'desligado' ? (
        <p className="vazio">Funcionário desligado.</p>
      ) : (
        <>
          <dl className="campos">
            <dt>Admissão</dt>
            <dd>{formatarData(adm)}</dd>
            <dt>Fim dos 45 dias</dt>
            <dd>{formatarData(somarDias(adm, DIAS_EXPERIENCIA - 1))}</dd>
            <dt>Fim com prorrogação</dt>
            <dd>{formatarData(somarDias(adm, DIAS_EXPERIENCIA * 2 - 1))}</dd>
            <dt>Situação</dt>
            <dd>
              {sit.tipo === 'efetivado' && (
                <span className="badge ok">
                  Efetivado {sit.automatico ? `(prazo indeterminado desde ${formatarData(sit.desde)})` : `em ${formatarData(sit.desde)}`}
                </span>
              )}
              {sit.tipo === 'em_curso' && (
                <span className={`badge ${sit.diasRestantes <= 10 ? 'aviso' : 'info'}`}>
                  Em experiência{sit.prorrogada ? ' (prorrogada)' : ''}: termina em {formatarData(sit.fim)} (
                  {sit.diasRestantes === 0 ? 'hoje' : `${sit.diasRestantes} dia${sit.diasRestantes > 1 ? 's' : ''}`})
                </span>
              )}
              {sit.tipo === 'vencida_sem_decisao' && (
                <span className="badge perigo">45 dias terminaram em {formatarData(sit.fim)} sem prorrogação</span>
              )}
            </dd>
          </dl>

          {sit.tipo === 'vencida_sem_decisao' && (
            <p className="nota">
              Se o colaborador continuou trabalhando depois de {formatarData(sit.fim)}, o contrato já passou a ser por prazo
              indeterminado (a prorrogação só vale se combinada antes do fim).{' '}
              {diarista ? 'Escolha abaixo o que fazer.' : 'Confirme a efetivação abaixo.'}
            </p>
          )}
          {sit.tipo === 'em_curso' && sit.podeProrrogar && (
            <p className="nota">
              Decida até {formatarData(sit.fim)}: prorrogar por mais 45 dias (o contrato já prevê a prorrogação por acordo),
              efetivar{diarista ? ', passar para empreita' : ''} ou encerrar ao fim da experiência (registre em "Desligamento"
              abaixo).
            </p>
          )}
          {podeEscolherEmpreita && (
            <p className="nota">
              <strong>Diarista, ao fim da experiência:</strong> <em>Efetivar</em> mantém como CLT por prazo indeterminado
              (sem risco). <em>Passar para empreita</em> troca o cadastro para Empreita e libera o Contrato de Prestação de
              Serviços. Só é seguro se ele passar a trabalhar de fato por serviço/empreitada, sem horário fixo nem
              subordinação; senão, pode ser reconhecido vínculo CLT.
            </p>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            {sit.tipo === 'em_curso' && sit.podeProrrogar && (
              <button type="button" onClick={() => atualizar({ experiencia_prorrogada: true })}>
                Prorrogar por mais 45 dias
              </button>
            )}
            {(sit.tipo === 'em_curso' || sit.tipo === 'vencida_sem_decisao' || podeEscolherEmpreita) && (
              <button
                type="button"
                className="primary"
                onClick={() => {
                  if (window.confirm('Confirmar a efetivação (contrato por prazo indeterminado) a partir de hoje?'))
                    atualizar({ experiencia_efetivado_em: hojeISO() })
                }}
              >
                Efetivar{diarista ? ' (CLT)' : ''}
              </button>
            )}
            {podeEscolherEmpreita && (
              <button type="button" onClick={onPassarEmpreita}>
                Passar para empreita
              </button>
            )}
            {(funcionario.experiencia_prorrogada || funcionario.experiencia_efetivado_em) && (
              <button
                type="button"
                className="danger"
                onClick={() => {
                  if (window.confirm('Desfazer a prorrogação/efetivação registrada?'))
                    atualizar({ experiencia_prorrogada: false, experiencia_efetivado_em: null })
                }}
              >
                <Undo2 size={15} /> Desfazer
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}

// ---------------- Férias ----------------

function PainelFerias({
  funcionario,
  ferias,
  onAtualizar,
  onErro,
}: {
  funcionario: FuncionarioComObra
  ferias: FeriasFuncionario[]
  onAtualizar: () => void
  onErro: (m: string | null) => void
}) {
  const periodos = periodosFerias(funcionario, ferias)
  const comSaldo = periodos.filter((p) => p.situacao !== 'em_aquisicao' && p.saldo > 0)

  const [periodo, setPeriodo] = useState('')
  const [inicio, setInicio] = useState('')
  const [dias, setDias] = useState('30')
  const [semData, setSemData] = useState(false)
  const [obs, setObs] = useState('')
  const [salvando, setSalvando] = useState(false)

  const periodoSelecionado = comSaldo.find((p) => p.inicio === periodo)

  async function registrar(e: FormEvent) {
    e.preventDefault()
    if (!periodoSelecionado) return
    const qtd = semData ? periodoSelecionado.saldo : Number(dias)
    if (!semData && (!inicio || !qtd)) return
    if (qtd > periodoSelecionado.saldo) {
      onErro(`Esse período só tem ${periodoSelecionado.saldo} dias de saldo.`)
      return
    }
    if (!semData && qtd < 5) {
      onErro('Cada parte das férias deve ter no mínimo 5 dias (art. 134, §1º da CLT).')
      return
    }
    setSalvando(true)
    onErro(null)
    const { error } = await supabase.from('ferias_funcionario').insert({
      funcionario_id: funcionario.id,
      periodo_aquisitivo_inicio: periodoSelecionado.inicio,
      data_inicio: semData ? null : inicio,
      dias: qtd,
      observacao: obs.trim() || (semData ? 'Período antigo marcado como quitado (sem data)' : null),
    })
    setSalvando(false)
    if (error) {
      onErro(error.message)
      return
    }
    setPeriodo('')
    setInicio('')
    setDias('30')
    setSemData(false)
    setObs('')
    onAtualizar()
  }

  // Cadastro antigo: as férias já foram tiradas, só não estavam registradas aqui
  const vencidos = periodos.filter((p) => p.situacao === 'vencido')
  async function quitarVencidos() {
    if (
      !window.confirm(
        `Marcar os ${vencidos.length} períodos vencidos (até ${formatarData(vencidos[vencidos.length - 1].fim)}) como já quitados?\n\n` +
          'Use quando as férias desses períodos já foram tiradas/pagas e só não estavam registradas no sistema.'
      )
    )
      return
    setSalvando(true)
    onErro(null)
    const { error } = await supabase.from('ferias_funcionario').insert(
      vencidos.map((p) => ({
        funcionario_id: funcionario.id,
        periodo_aquisitivo_inicio: p.inicio,
        data_inicio: null,
        dias: p.saldo,
        observacao: 'Período antigo marcado como quitado (sem data)',
      }))
    )
    setSalvando(false)
    if (error) onErro(error.message)
    else onAtualizar()
  }

  async function remover(id: string) {
    if (!window.confirm('Remover este registro de férias?')) return
    const { error } = await supabase.from('ferias_funcionario').delete().eq('id', id)
    if (error) onErro(error.message)
    else onAtualizar()
  }

  if (!funcionario.data_admissao) return null

  return (
    <section className="painel">
      <h2>
        <CalendarDays size={18} /> Férias
      </h2>
      <p className="nota" style={{ marginTop: 0 }}>
        A contabilidade continua calculando e pagando as férias; aqui é só o controle dos prazos. Cada 12 meses de trabalho dão
        30 dias, que precisam ser gozados nos 12 meses seguintes. Depois disso, os dias são pagos em dobro (art. 137).
      </p>

      {periodos.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Período aquisitivo</th>
              <th>Gozar até</th>
              <th>Gozados</th>
              <th>Saldo</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {periodos.map((p) => (
              <tr key={p.inicio}>
                <td>
                  {formatarData(p.inicio)} a {formatarData(p.fim)}
                </td>
                <td>
                  {formatarData(p.limite)}
                  {p.saldo > 0 && p.situacao !== 'em_aquisicao' && p.situacao !== 'vencido' && (
                    <span className="sub">iniciar até {formatarData(p.iniciarAte)}</span>
                  )}
                </td>
                <td>{p.gozados}</td>
                <td>{p.saldo}</td>
                <td>
                  <span className={`badge ${situacaoPeriodoLabel[p.situacao].classe}`}>{situacaoPeriodoLabel[p.situacao].texto}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {vencidos.length > 1 && (
        <div className="nota" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ flex: 1, minWidth: 240 }}>
            {vencidos.length} períodos aparecem vencidos porque não há férias registradas para eles. Se já foram tiradas, marque
            todos de uma vez:
          </span>
          <button type="button" onClick={quitarVencidos} disabled={salvando}>
            Marcar {vencidos.length} períodos como quitados
          </button>
        </div>
      )}

      {ferias.length > 0 && (
        <>
          <h3 className="subtitulo-painel">Férias registradas</h3>
          <table>
            <thead>
              <tr>
                <th>Referente a</th>
                <th>Início</th>
                <th>Dias</th>
                <th>Observação</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {ferias.map((f) => (
                <tr key={f.id}>
                  <td>{formatarData(f.periodo_aquisitivo_inicio)}</td>
                  <td>{f.data_inicio ? formatarData(f.data_inicio) : <span className="sub">sem data</span>}</td>
                  <td>{f.dias}</td>
                  <td>{f.observacao ?? '—'}</td>
                  <td>
                    <div className="acoes-linha">
                      <button type="button" className="icon-btn danger" title="Remover" aria-label="Remover" onClick={() => remover(f.id)}>
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {comSaldo.length > 0 && (
        <form onSubmit={registrar} style={{ marginTop: 16 }}>
          <h3 className="subtitulo-painel">Registrar férias</h3>
          <div className="form-row" style={{ alignItems: 'flex-end' }}>
            <div>
              <label htmlFor="ferias-periodo">Período aquisitivo</label>
              <select
                id="ferias-periodo"
                value={periodo}
                onChange={(e) => {
                  setPeriodo(e.target.value)
                  const p = comSaldo.find((x) => x.inicio === e.target.value)
                  if (p) setDias(String(p.saldo))
                }}
                required
              >
                <option value="">Selecione...</option>
                {comSaldo.map((p) => (
                  <option key={p.inicio} value={p.inicio}>
                    {formatarData(p.inicio)} a {formatarData(p.fim)} — saldo {p.saldo} dias
                  </option>
                ))}
              </select>
            </div>
            {!semData && (
              <>
                <div>
                  <label htmlFor="ferias-inicio">Início</label>
                  <input id="ferias-inicio" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} required />
                </div>
                <div style={{ maxWidth: 90 }}>
                  <label htmlFor="ferias-dias">Dias</label>
                  <input
                    id="ferias-dias"
                    type="number"
                    min={5}
                    max={periodoSelecionado?.saldo ?? 30}
                    value={dias}
                    onChange={(e) => setDias(e.target.value)}
                    required
                  />
                </div>
              </>
            )}
            <div>
              <label htmlFor="ferias-obs">Observação</label>
              <input id="ferias-obs" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Opcional" />
            </div>
            <button type="submit" className="primary" disabled={salvando || !periodo} style={{ flex: 'none' }}>
              {salvando ? 'Salvando...' : 'Registrar'}
            </button>
          </div>
          <label className="check-linha">
            <input type="checkbox" checked={semData} onChange={(e) => setSemData(e.target.checked)} /> Período antigo já
            quitado (registrar o saldo inteiro, sem data)
          </label>
          {!semData && inicio && dias && (
            <p className="sub" style={{ marginTop: 6 }}>
              Retorno em {formatarData(somarDias(inicio, Number(dias)))}. Avise o colaborador por escrito com pelo menos 30 dias de
              antecedência (art. 135).
            </p>
          )}
        </form>
      )}
    </section>
  )
}

// ---------------- Desligamento ----------------

function PainelDesligamento({
  funcionario,
  epis,
  atualizar,
  onAtualizar,
  onIrPara,
  onErro,
}: {
  funcionario: FuncionarioComObra
  epis: EpiFuncionario[]
  atualizar: (campos: Record<string, unknown>) => Promise<void>
  onAtualizar: () => void
  onIrPara: (aba: 'epis') => void
  onErro: (m: string | null) => void
}) {
  const registrado = funcionario.status === 'desligado' && Boolean(funcionario.desligamento_data)
  const exp = situacaoExperiencia(funcionario)

  const [editando, setEditando] = useState(false)
  const [tipo, setTipo] = useState<TipoDesligamento | ''>(funcionario.desligamento_tipo ?? '')
  const [aviso, setAviso] = useState<AvisoPrevio | ''>(funcionario.desligamento_aviso ?? '')
  const [data, setData] = useState(funcionario.desligamento_data ?? '')
  const [obs, setObs] = useState(funcionario.desligamento_observacao ?? '')
  const [salvando, setSalvando] = useState(false)
  const [dataPagamento, setDataPagamento] = useState(hojeISO())

  function abrirFormulario(tipoInicial?: TipoDesligamento) {
    if (tipoInicial === 'termino_experiencia' && exp.tipo === 'em_curso') {
      setTipo('termino_experiencia')
      setAviso('dispensado')
      setData(exp.fim)
    }
    setEditando(true)
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!tipo || !data) return
    setSalvando(true)
    onErro(null)
    const estavaDesligado = funcionario.status === 'desligado'
    const { error } = await supabase
      .from('funcionarios')
      .update({
        status: 'desligado',
        desligamento_tipo: tipo,
        desligamento_aviso: aviso || null,
        desligamento_data: data,
        desligamento_observacao: obs.trim() || null,
      })
      .eq('id', funcionario.id)
    if (!error && !estavaDesligado) {
      await supabase.from('historico_funcionario').insert({
        funcionario_id: funcionario.id,
        tipo: 'mudanca_status',
        campo: 'status',
        valor_anterior: funcionario.status,
        valor_novo: 'desligado',
        observacao: tipoDesligamentoLabel[tipo],
      })
    }
    setSalvando(false)
    if (error) {
      onErro(error.message)
      return
    }
    setEditando(false)
    onAtualizar()
  }

  async function cancelarDesligamento() {
    if (!window.confirm('Cancelar o desligamento e voltar o funcionário para "Ativo"?')) return
    const { error } = await supabase
      .from('funcionarios')
      .update({
        status: 'ativo',
        desligamento_tipo: null,
        desligamento_aviso: null,
        desligamento_data: null,
        desligamento_verbas_pagas_em: null,
        desligamento_aso_ok: false,
        desligamento_observacao: null,
        desligamento_enviado_contabilidade_em: null,
      })
      .eq('id', funcionario.id)
    if (error) {
      onErro(error.message)
      return
    }
    await supabase.from('historico_funcionario').insert({
      funcionario_id: funcionario.id,
      tipo: 'mudanca_status',
      campo: 'status',
      valor_anterior: 'desligado',
      valor_novo: 'ativo',
      observacao: 'Desligamento cancelado',
    })
    onAtualizar()
  }

  async function devolverTodosEpis() {
    const { error } = await supabase
      .from('epis_funcionario')
      .update({ data_devolucao: hojeISO() })
      .eq('funcionario_id', funcionario.id)
      .is('data_devolucao', null)
    if (error) onErro(error.message)
    else onAtualizar()
  }

  const formulario = (
    <form onSubmit={salvar}>
      <div className="form-row" style={{ alignItems: 'flex-end' }}>
        <div>
          <label htmlFor="desl-tipo">Tipo</label>
          <select
            id="desl-tipo"
            value={tipo}
            onChange={(e) => {
              const novo = e.target.value as TipoDesligamento
              setTipo(novo)
              if (novo === 'termino_experiencia' || novo === 'justa_causa') setAviso('dispensado')
            }}
            required
          >
            <option value="">Selecione...</option>
            {Object.entries(tipoDesligamentoLabel).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="desl-aviso">Aviso prévio</label>
          <select id="desl-aviso" value={aviso} onChange={(e) => setAviso(e.target.value as AvisoPrevio)}>
            <option value="">Selecione...</option>
            {Object.entries(avisoPrevioLabel).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="desl-data">Último dia de contrato</label>
          <input id="desl-data" type="date" value={data} onChange={(e) => setData(e.target.value)} required />
        </div>
      </div>
      <div style={{ marginTop: 4 }}>
        <label htmlFor="desl-obs">Observação</label>
        <input id="desl-obs" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Opcional" />
      </div>
      {data && (
        <p className="nota">
          Com aviso trabalhado, informe o último dia do aviso. As verbas rescisórias devem ser pagas até{' '}
          <strong>{formatarData(prazoPagamentoRescisao(data))}</strong> (10 dias após o término, art. 477 §6º).
        </p>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="submit" className="primary" disabled={salvando}>
          {salvando ? 'Salvando...' : registrado ? 'Salvar alterações' : 'Registrar desligamento'}
        </button>
        <button type="button" onClick={() => setEditando(false)}>
          Cancelar
        </button>
      </div>
    </form>
  )

  if (!registrado) {
    return (
      <section className="painel">
        <h2>
          <LogOut size={18} /> Desligamento
        </h2>
        {editando ? (
          formulario
        ) : (
          <>
            {funcionario.status === 'desligado' && (
              <p className="nota">Este cadastro está como "Desligado", mas sem os dados do desligamento. Registre-os abaixo.</p>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="danger" onClick={() => abrirFormulario()}>
                <LogOut size={16} /> Registrar desligamento
              </button>
              {exp.tipo === 'em_curso' && (
                <button type="button" onClick={() => abrirFormulario('termino_experiencia')}>
                  Encerrar ao fim da experiência ({formatarData(exp.fim)})
                </button>
              )}
            </div>
          </>
        )}
      </section>
    )
  }

  const prazo = prazoPagamentoRescisao(funcionario.desligamento_data!)
  const atrasado = !funcionario.desligamento_verbas_pagas_em && prazo < hojeISO()
  const itens = checklistDesligamento(funcionario, epis)

  return (
    <section className="painel">
      <h2>
        <LogOut size={18} /> Desligamento
      </h2>
      {editando ? (
        formulario
      ) : (
        <>
          <dl className="campos">
            <dt>Tipo</dt>
            <dd>{funcionario.desligamento_tipo ? tipoDesligamentoLabel[funcionario.desligamento_tipo] : '—'}</dd>
            <dt>Aviso prévio</dt>
            <dd>{funcionario.desligamento_aviso ? avisoPrevioLabel[funcionario.desligamento_aviso] : '—'}</dd>
            <dt>Último dia</dt>
            <dd>{formatarData(funcionario.desligamento_data)}</dd>
            <dt>Pagar verbas até</dt>
            <dd>
              {formatarData(prazo)}{' '}
              {funcionario.desligamento_verbas_pagas_em ? (
                <span className="badge ok">Pago em {formatarData(funcionario.desligamento_verbas_pagas_em)}</span>
              ) : atrasado ? (
                <span className="badge perigo">Prazo vencido (multa do art. 477 §8º)</span>
              ) : (
                <span className="badge aviso">Pendente</span>
              )}
            </dd>
            {funcionario.desligamento_observacao && (
              <>
                <dt>Observação</dt>
                <dd>{funcionario.desligamento_observacao}</dd>
              </>
            )}
          </dl>

          <h3 className="subtitulo-painel">Checklist</h3>
          <ListaChecklist
            itens={itens}
            onIrPara={(aba) => aba === 'epis' && onIrPara('epis')}
            acoes={{
              verbas: funcionario.desligamento_verbas_pagas_em ? (
                <button type="button" className="link-btn" onClick={() => atualizar({ desligamento_verbas_pagas_em: null })}>
                  Desmarcar
                </button>
              ) : (
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input
                    type="date"
                    aria-label="Data do pagamento"
                    value={dataPagamento}
                    onChange={(e) => setDataPagamento(e.target.value)}
                    style={{ width: 'auto' }}
                  />
                  <button type="button" onClick={() => dataPagamento && atualizar({ desligamento_verbas_pagas_em: dataPagamento })}>
                    Marcar pago
                  </button>
                </span>
              ),
              aso: (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => atualizar({ desligamento_aso_ok: !funcionario.desligamento_aso_ok })}
                >
                  {funcionario.desligamento_aso_ok ? 'Desmarcar' : 'Marcar feito'}
                </button>
              ),
              epi: epis.some((e) => !e.data_devolucao) ? (
                <button type="button" className="link-btn" onClick={devolverTodosEpis}>
                  Registrar devolução de todos hoje
                </button>
              ) : undefined,
            }}
          />

          <h3 className="subtitulo-painel">Contabilidade</h3>
          <PainelContabilidade
            funcionarioId={funcionario.id}
            tipo="desligamento"
            enviadoEm={funcionario.desligamento_enviado_contabilidade_em}
            onEnviado={onAtualizar}
          />

          <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setEditando(true)}>
              Corrigir dados do desligamento
            </button>
            <button type="button" className="danger" onClick={cancelarDesligamento}>
              <Undo2 size={15} /> Cancelar desligamento
            </button>
          </div>
        </>
      )}
    </section>
  )
}
