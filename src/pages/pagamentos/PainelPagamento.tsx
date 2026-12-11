// Painel aberto de uma pessoa na semana: lançamentos, dados de pagamento,
// valores-padrão, empréstimos e recibo.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FileText, Paperclip, Send, Trash2, UserMinus, Eye } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { Funcionario, Obra } from '../../lib/types'
import { tipoChavePixLabel } from '../../lib/types'
import {
  CATEGORIAS,
  categoriaPorId,
  formatarMoeda,
  lerValor,
  valorItem,
  valorPadraoCategoria,
  type Emprestimo,
  type ItemPagamento,
  type PagamentoFolha,
} from '../../lib/pagamentos'

export interface StatusRecibo {
  status: 'enviado' | 'assinado' | 'rejeitado'
  envioId: string
}

interface Props {
  pagamento: PagamentoFolha
  funcionario: Funcionario | null
  obras: Obra[]
  emprestimos: Emprestimo[]
  bloqueada: boolean
  envio: StatusRecibo | null
  ocupado: string | null
  onMudou: () => void
  onErro: (msg: string) => void
  onReciboPdf: () => void
  onEnviarAssinatura: (meio: 'whatsapp' | 'email') => void
  onAnexarRecibo: (arquivo: File) => void
  onVerRecibo: () => void
  onRemover: () => void
}

const numeroTexto = (v: number | null | undefined) => (v === null || v === undefined || v === 0 ? '' : String(v).replace('.', ','))

function LinhaItem({
  item,
  bloqueada,
  emprestimos,
  onErro,
  onMudou,
}: {
  item: ItemPagamento
  bloqueada: boolean
  emprestimos: Emprestimo[]
  onErro: (m: string) => void
  onMudou: () => void
}) {
  const [qtd, setQtd] = useState(numeroTexto(item.quantidade) || '1')
  const [unit, setUnit] = useState(numeroTexto(item.valor_unitario))
  const [desc, setDesc] = useState(item.descricao ?? '')
  const cat = categoriaPorId[item.categoria]

  useEffect(() => {
    setQtd(numeroTexto(item.quantidade) || '0')
    setUnit(numeroTexto(item.valor_unitario))
    setDesc(item.descricao ?? '')
  }, [item.quantidade, item.valor_unitario, item.descricao])

  async function salvar(campos: Partial<ItemPagamento>) {
    const { error } = await supabase.from('itens_pagamento').update(campos).eq('id', item.id)
    if (error) onErro(error.message)
    onMudou()
  }

  async function excluir() {
    const { error } = await supabase.from('itens_pagamento').delete().eq('id', item.id)
    if (error) onErro(error.message)
    onMudou()
  }

  const valorAoVivo = valorItem({ quantidade: lerValor(qtd), valor_unitario: lerValor(unit) })

  return (
    <tr>
      <td style={{ width: '24%' }}>
        <select
          aria-label="Categoria"
          value={item.categoria}
          disabled={bloqueada}
          onChange={(e) => {
            const nova = categoriaPorId[e.target.value]
            void salvar({ categoria: nova.id, tipo: nova.tipo, emprestimo_id: nova.id === 'emprestimo' ? item.emprestimo_id : null })
          }}
        >
          <optgroup label="Proventos">
            {CATEGORIAS.filter((c) => c.tipo === 'provento').map((c) => (
              <option key={c.id} value={c.id}>
                {c.rotulo}
              </option>
            ))}
          </optgroup>
          <optgroup label="Descontos">
            {CATEGORIAS.filter((c) => c.tipo === 'desconto').map((c) => (
              <option key={c.id} value={c.id}>
                {c.rotulo}
              </option>
            ))}
          </optgroup>
        </select>
      </td>
      <td style={{ width: '11%' }}>
        <input
          aria-label="Quantidade"
          inputMode="decimal"
          value={qtd}
          disabled={bloqueada}
          onChange={(e) => setQtd(e.target.value)}
          onBlur={() => lerValor(qtd) !== Number(item.quantidade) && salvar({ quantidade: lerValor(qtd) })}
          title={cat?.unidade ? `Quantidade (${cat.unidade})` : 'Quantidade'}
        />
      </td>
      <td style={{ width: '14%' }}>
        <input
          aria-label="Valor unitário"
          inputMode="decimal"
          placeholder="0,00"
          value={unit}
          disabled={bloqueada}
          onChange={(e) => setUnit(e.target.value)}
          onBlur={() => lerValor(unit) !== Number(item.valor_unitario) && salvar({ valor_unitario: lerValor(unit) })}
        />
      </td>
      <td>
        {item.categoria === 'emprestimo' ? (
          <select
            aria-label="Empréstimo"
            value={item.emprestimo_id ?? ''}
            disabled={bloqueada}
            onChange={(e) => salvar({ emprestimo_id: e.target.value || null })}
          >
            <option value="">Escolha o empréstimo...</option>
            {emprestimos.map((em) => (
              <option key={em.id} value={em.id}>
                {em.descricao} — saldo {formatarMoeda(em.saldo)}
              </option>
            ))}
          </select>
        ) : (
          <input
            aria-label="Descrição"
            placeholder={cat?.unidade ? `ex.: ${cat.unidade === 'dias' ? '02/11 e 20/11' : 'detalhe'}` : 'Detalhe (opcional)'}
            value={desc}
            disabled={bloqueada}
            onChange={(e) => setDesc(e.target.value)}
            onBlur={() => desc !== (item.descricao ?? '') && salvar({ descricao: desc.trim() || null })}
          />
        )}
      </td>
      <td className={`valor${item.tipo === 'desconto' ? ' desconto' : ''}`} style={{ width: '13%' }}>
        {item.tipo === 'desconto' ? '- ' : ''}
        {formatarMoeda(valorAoVivo)}
      </td>
      <td style={{ width: 36 }}>
        {!bloqueada && (
          <button type="button" className="icon-btn" title="Excluir lançamento" aria-label="Excluir lançamento" onClick={excluir}>
            <Trash2 size={15} />
          </button>
        )}
      </td>
    </tr>
  )
}

export function PainelPagamento(props: Props) {
  const { pagamento: p, funcionario: f, obras, emprestimos, bloqueada, envio, ocupado, onMudou, onErro } = props
  const [dados, setDados] = useState({
    forma_pagamento: p.forma_pagamento,
    pix_tipo: p.pix_tipo ?? '',
    pix_chave: p.pix_chave ?? '',
    banco: p.banco ?? '',
    agencia: p.agencia ?? '',
    conta: p.conta ?? '',
    favorecido: p.favorecido ?? '',
    observacao: p.observacao ?? '',
    funcao: p.funcao ?? '',
    documento: p.documento ?? '',
  })
  const [padroes, setPadroes] = useState({
    valor_diaria: numeroTexto(f?.valor_diaria),
    valor_hora_extra: numeroTexto(f?.valor_hora_extra),
    valor_bonus_dia: numeroTexto(f?.valor_bonus_dia),
    valor_vt_dia: numeroTexto(f?.valor_vt_dia),
  })
  const [novoEmp, setNovoEmp] = useState<{ descricao: string; valor: string; parcela: string } | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [meio, setMeio] = useState<'whatsapp' | 'email'>(f?.telefone ? 'whatsapp' : 'email')

  async function salvarPagamento(campos: Record<string, unknown>) {
    const { error } = await supabase.from('pagamentos_folha').update(campos).eq('id', p.id)
    if (error) onErro(error.message)
    onMudou()
  }

  function campoTexto(nome: keyof typeof dados) {
    return {
      value: dados[nome],
      disabled: bloqueada,
      onChange: (e: { target: { value: string } }) => setDados((d) => ({ ...d, [nome]: e.target.value })),
      onBlur: () => {
        const antes = (p[nome as keyof PagamentoFolha] as string | null) ?? ''
        if (dados[nome] !== antes) void salvarPagamento({ [nome]: (dados[nome] as string).trim() || null })
      },
    }
  }

  async function adicionarItem(categoria: string) {
    const cat = categoriaPorId[categoria]
    let unit = valorPadraoCategoria(categoria, f)
    let emprestimoId: string | null = null
    if (categoria === 'emprestimo') {
      const aberto = emprestimos.find((e) => e.saldo > 0)
      if (aberto) {
        emprestimoId = aberto.id
        unit = Math.min(Number(aberto.parcela_sugerida ?? aberto.saldo), aberto.saldo)
      }
    }
    const { error } = await supabase.from('itens_pagamento').insert({
      pagamento_id: p.id,
      tipo: cat.tipo,
      categoria,
      quantidade: 1,
      valor_unitario: unit,
      emprestimo_id: emprestimoId,
      ordem: p.itens.length,
    })
    if (error) onErro(error.message)
    onMudou()
  }

  async function salvarPadrao(campo: keyof typeof padroes) {
    if (!f) return
    const novo = padroes[campo] ? lerValor(padroes[campo]) : null
    if ((novo ?? null) === (f[campo] ?? null)) return
    const { error } = await supabase.from('funcionarios').update({ [campo]: novo }).eq('id', f.id)
    if (error) onErro(error.message)
    onMudou()
  }

  async function salvarNoCadastro() {
    if (!f) return
    const campos: Record<string, unknown> = {
      pagamento_favorecido: dados.favorecido.trim() || null,
      banco: dados.banco.trim() || null,
      agencia: dados.agencia.trim() || null,
      conta: dados.conta.trim() || null,
    }
    if (dados.forma_pagamento === 'pix' && dados.pix_tipo && dados.pix_chave.trim()) {
      campos.pix_tipo = dados.pix_tipo
      campos.pix_chave = dados.pix_chave.trim()
    }
    const { error } = await supabase.from('funcionarios').update(campos).eq('id', f.id)
    if (error) onErro(error.message)
    else setAviso('Dados de pagamento salvos no cadastro do funcionário.')
    onMudou()
  }

  async function criarEmprestimo() {
    if (!f || !novoEmp) return
    const valor = lerValor(novoEmp.valor)
    if (!novoEmp.descricao.trim() || valor <= 0) {
      onErro('Informe a descrição e o valor do empréstimo.')
      return
    }
    const { error } = await supabase.from('emprestimos_funcionario').insert({
      funcionario_id: f.id,
      descricao: novoEmp.descricao.trim(),
      valor_total: valor,
      parcela_sugerida: novoEmp.parcela ? lerValor(novoEmp.parcela) : null,
    })
    if (error) onErro(error.message)
    else setNovoEmp(null)
    onMudou()
  }

  const pixTipos = Object.entries(tipoChavePixLabel).filter(([k]) => k !== 'agencia_conta')

  return (
    <div>
      {/* Lançamentos */}
      <table className="itens-tabela">
        <thead>
          <tr>
            <th>Lançamento</th>
            <th>Qtd.</th>
            <th>Valor unit.</th>
            <th>Detalhe</th>
            <th className="valor">Valor</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {p.itens.map((i) => (
            <LinhaItem key={i.id} item={i} bloqueada={bloqueada} emprestimos={emprestimos} onErro={onErro} onMudou={onMudou} />
          ))}
          {p.itens.length === 0 && (
            <tr>
              <td colSpan={6} className="sub">
                Nenhum lançamento. Adicione abaixo (diárias, salário, extras, descontos...).
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {!bloqueada && (
        <select
          aria-label="Adicionar lançamento"
          value=""
          onChange={(e) => e.target.value && adicionarItem(e.target.value)}
          style={{ width: 'auto', marginBottom: 12 }}
        >
          <option value="">+ Adicionar lançamento...</option>
          <optgroup label="Proventos">
            {CATEGORIAS.filter((c) => c.tipo === 'provento').map((c) => (
              <option key={c.id} value={c.id}>
                {c.rotulo}
                {valorPadraoCategoria(c.id, f) ? ` (${formatarMoeda(valorPadraoCategoria(c.id, f))})` : ''}
              </option>
            ))}
          </optgroup>
          <optgroup label="Descontos">
            {CATEGORIAS.filter((c) => c.tipo === 'desconto').map((c) => (
              <option key={c.id} value={c.id}>
                {c.rotulo}
              </option>
            ))}
          </optgroup>
        </select>
      )}

      <div className="paineis" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', marginTop: 4 }}>
        {/* Dados de pagamento */}
        <div className="painel">
          <h2>Pagamento</h2>
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
            <div className="field">
              <label>Forma</label>
              <select
                value={dados.forma_pagamento}
                disabled={bloqueada}
                onChange={(e) => {
                  setDados((d) => ({ ...d, forma_pagamento: e.target.value as PagamentoFolha['forma_pagamento'] }))
                  void salvarPagamento({ forma_pagamento: e.target.value })
                }}
              >
                <option value="pix">PIX</option>
                <option value="conta">Conta bancária</option>
                <option value="dinheiro">Dinheiro</option>
              </select>
            </div>
            {dados.forma_pagamento === 'pix' && (
              <>
                <div className="field">
                  <label>Tipo de chave</label>
                  <select
                    value={dados.pix_tipo}
                    disabled={bloqueada}
                    onChange={(e) => {
                      setDados((d) => ({ ...d, pix_tipo: e.target.value }))
                      void salvarPagamento({ pix_tipo: e.target.value || null })
                    }}
                  >
                    <option value="">—</option>
                    {pixTipos.map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field" style={{ gridColumn: 'span 2' }}>
                  <label>Chave PIX</label>
                  <input {...campoTexto('pix_chave')} />
                </div>
              </>
            )}
            {dados.forma_pagamento === 'conta' && (
              <>
                <div className="field">
                  <label>Banco</label>
                  <input {...campoTexto('banco')} />
                </div>
                <div className="field">
                  <label>Agência</label>
                  <input {...campoTexto('agencia')} />
                </div>
                <div className="field">
                  <label>Conta</label>
                  <input {...campoTexto('conta')} />
                </div>
              </>
            )}
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label>Favorecido (se o dinheiro vai para outra pessoa)</label>
              <input placeholder="ex.: mãe, Maria de Fátima" {...campoTexto('favorecido')} />
            </div>
            <div className="field">
              <label>Obra</label>
              <select
                value={p.obra_id ?? ''}
                disabled={bloqueada}
                onChange={(e) => salvarPagamento({ obra_id: e.target.value || null })}
              >
                <option value="">Sem obra</option>
                {obras.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Função</label>
              <input {...campoTexto('funcao')} />
            </div>
            {!f && (
              <div className="field">
                <label>CPF/CNPJ</label>
                <input {...campoTexto('documento')} />
              </div>
            )}
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label>Observação</label>
              <input placeholder="ex.: atestado desde 02/12" {...campoTexto('observacao')} />
            </div>
          </div>
          {f && !bloqueada && (
            <button type="button" style={{ marginTop: 10 }} onClick={salvarNoCadastro}>
              Salvar estes dados de pagamento no cadastro
            </button>
          )}
          {aviso && <p className="nota">{aviso}</p>}
        </div>

        {/* Valores-padrão e empréstimos (só funcionários) */}
        {f && (
          <div className="painel">
            <h2>Valores-padrão</h2>
            <p className="sub" style={{ marginTop: 0 }}>
              Usados ao adicionar o lançamento; a RH só digita a quantidade. Ficam salvos no cadastro de{' '}
              <Link to={`/funcionarios/${f.id}`}>{f.nome}</Link>.
            </p>
            <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))' }}>
              {(
                [
                  ['valor_diaria', 'Diária'],
                  ['valor_hora_extra', 'Hora extra'],
                  ['valor_bonus_dia', 'Bônus/dia'],
                  ['valor_vt_dia', 'VT/dia'],
                ] as const
              ).map(([campo, rotulo]) => (
                <div className="field" key={campo}>
                  <label>{rotulo}</label>
                  <input
                    inputMode="decimal"
                    placeholder="0,00"
                    value={padroes[campo]}
                    onChange={(e) => setPadroes((v) => ({ ...v, [campo]: e.target.value }))}
                    onBlur={() => salvarPadrao(campo)}
                  />
                </div>
              ))}
            </div>

            <h2 style={{ marginTop: 16 }}>Empréstimos</h2>
            {emprestimos.length === 0 && <p className="sub">Nenhum empréstimo.</p>}
            {emprestimos.map((e) => (
              <p key={e.id} style={{ margin: '4px 0' }}>
                {e.descricao}: {formatarMoeda(e.valor_total)} — já descontado {formatarMoeda(e.total_descontado)} —{' '}
                <strong>{e.saldo > 0 ? `saldo ${formatarMoeda(e.saldo)}` : 'quitado'}</strong>
                {e.parcela_sugerida ? <span className="sub"> (parcela {formatarMoeda(e.parcela_sugerida)})</span> : null}
              </p>
            ))}
            {novoEmp ? (
              <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', marginTop: 8 }}>
                <div className="field" style={{ gridColumn: 'span 2' }}>
                  <label>Descrição</label>
                  <input value={novoEmp.descricao} onChange={(e) => setNovoEmp({ ...novoEmp, descricao: e.target.value })} />
                </div>
                <div className="field">
                  <label>Valor total</label>
                  <input inputMode="decimal" value={novoEmp.valor} onChange={(e) => setNovoEmp({ ...novoEmp, valor: e.target.value })} />
                </div>
                <div className="field">
                  <label>Parcela/semana</label>
                  <input inputMode="decimal" value={novoEmp.parcela} onChange={(e) => setNovoEmp({ ...novoEmp, parcela: e.target.value })} />
                </div>
                <div className="barra-acoes" style={{ gridColumn: '1 / -1' }}>
                  <button type="button" className="primary" onClick={criarEmprestimo}>
                    Salvar empréstimo
                  </button>
                  <button type="button" onClick={() => setNovoEmp(null)}>
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setNovoEmp({ descricao: '', valor: '', parcela: '' })}>
                + Novo empréstimo / adiantamento
              </button>
            )}
          </div>
        )}
      </div>

      {/* Recibo */}
      <div className="barra-acoes" style={{ marginTop: 14 }}>
        <button type="button" onClick={props.onReciboPdf} disabled={!!ocupado}>
          <FileText size={16} /> {ocupado === 'recibo' ? 'Gerando...' : 'Recibo (PDF)'}
        </button>
        {f && (
          <>
            <select aria-label="Enviar por" value={meio} onChange={(e) => setMeio(e.target.value as 'whatsapp' | 'email')} style={{ width: 'auto' }}>
              <option value="whatsapp">WhatsApp</option>
              <option value="email">E-mail</option>
            </select>
            <button
              type="button"
              onClick={() => props.onEnviarAssinatura(meio)}
              disabled={!!ocupado || !bloqueada || envio?.status === 'assinado'}
              title={bloqueada ? undefined : 'Feche a semana antes de enviar recibos para assinatura'}
            >
              <Send size={16} /> {ocupado === 'assinatura' ? 'Enviando...' : 'Enviar p/ assinatura'}
            </button>
          </>
        )}
        <label className="botao-arquivo">
          <Paperclip size={16} /> {ocupado === 'anexo' ? 'Anexando...' : 'Anexar recibo assinado'}
          <input
            type="file"
            accept=".pdf,.jpg,.jpeg,.png"
            hidden
            disabled={!!ocupado}
            onChange={(e) => {
              const arq = e.target.files?.[0]
              if (arq) props.onAnexarRecibo(arq)
              e.target.value = ''
            }}
          />
        </label>
        {p.recibo_assinado_path && (
          <button type="button" onClick={props.onVerRecibo}>
            <Eye size={16} /> Ver recibo assinado
          </button>
        )}
        {envio && (
          <span className={`badge ${envio.status === 'assinado' ? 'ok' : envio.status === 'rejeitado' ? 'perigo' : 'info'}`}>
            Autentique: {envio.status === 'assinado' ? 'assinado' : envio.status === 'rejeitado' ? 'recusado' : 'aguardando assinatura'}
          </span>
        )}
        {!bloqueada && (
          <button type="button" className="danger" style={{ marginLeft: 'auto' }} onClick={props.onRemover}>
            <UserMinus size={16} /> Tirar desta semana
          </button>
        )}
      </div>
      {!bloqueada && f && (
        <p className="sub" style={{ marginBottom: 0 }}>
          O envio pela Autentique fica disponível depois de fechar a semana (para o recibo não mudar depois de assinado).
        </p>
      )}
    </div>
  )
}
