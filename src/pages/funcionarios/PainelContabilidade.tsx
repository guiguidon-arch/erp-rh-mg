import { useState } from 'react'
import { Eye, Mail, Paperclip, Send, X } from 'lucide-react'
import { emailContabilidade, type RespostaContabilidade, type TipoEnvioContabilidade } from '../../lib/contabilidade'
import { formatarData } from '../../lib/formatters'

interface Props {
  funcionarioId: string
  tipo: TipoEnvioContabilidade
  enviadoEm: string | null
  onEnviado: () => void
}

/**
 * Envio do "pacote" para a contabilidade por e-mail: primeiro mostra a prévia
 * (destinatários, texto e anexos) e só envia depois de confirmar.
 */
export function PainelContabilidade({ funcionarioId, tipo, enviadoEm, onEnviado }: Props) {
  const [previa, setPrevia] = useState<RespostaContabilidade | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)

  async function verPrevia() {
    setCarregando(true)
    setAviso(null)
    try {
      setPrevia(await emailContabilidade(funcionarioId, tipo, false))
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Erro ao montar a prévia.')
    } finally {
      setCarregando(false)
    }
  }

  async function enviar() {
    if (!previa) return
    if (!window.confirm(`Enviar este e-mail para ${previa.para.join(', ')}?`)) return
    setEnviando(true)
    setAviso(null)
    try {
      const r = await emailContabilidade(funcionarioId, tipo, true)
      if (r.enviado) {
        setPrevia(null)
        setAviso(null)
        onEnviado()
      }
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Erro ao enviar.')
    } finally {
      setEnviando(false)
    }
  }

  const titulo = tipo === 'admissao' ? 'Admissão' : 'Desligamento'

  return (
    <div>
      <p style={{ margin: '0 0 12px', color: 'var(--text-muted)', fontSize: 14 }}>
        Envia por e-mail à contabilidade os dados do cadastro e os documentos anexados
        {tipo === 'admissao'
          ? ' (RG/CPF, comprovante, ASO, documentos assinados).'
          : ' (tipo de desligamento, aviso prévio, último dia e prazo de pagamento).'}
      </p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" onClick={verPrevia} disabled={carregando || enviando}>
          <Eye size={16} /> {carregando ? 'Montando...' : 'Ver prévia do e-mail'}
        </button>
        {enviadoEm ? (
          <span className="badge ok">Enviado em {formatarData(enviadoEm)}</span>
        ) : (
          <span className="badge aviso">{titulo} ainda não enviada</span>
        )}
      </div>
      {aviso && <p style={{ color: 'var(--danger)', margin: '10px 0 0' }}>{aviso}</p>}

      {previa && (
        <div className="previa-email">
          <div className="previa-cabecalho">
            <div>
              <strong>Para:</strong>{' '}
              {previa.para.length > 0 ? previa.para.join(', ') : <em>não configurado</em>}
              {previa.copia.length > 0 && (
                <>
                  {' '}
                  · <strong>Cópia:</strong> {previa.copia.join(', ')}
                </>
              )}
            </div>
            <div>
              <strong>Assunto:</strong> {previa.assunto}
            </div>
            <button
              type="button"
              className="icon-btn"
              title="Fechar prévia"
              aria-label="Fechar prévia"
              onClick={() => setPrevia(null)}
              style={{ position: 'absolute', top: 8, right: 8 }}
            >
              <X size={16} />
            </button>
          </div>
          <iframe title="Prévia do e-mail" sandbox="" srcDoc={previa.html} className="previa-corpo" />
          {previa.anexos.length > 0 && (
            <ul className="previa-anexos">
              {previa.anexos.map((a) => (
                <li key={a.nome} style={{ opacity: a.incluido ? 1 : 0.6 }}>
                  <Paperclip size={14} /> {a.nome} <span className="sub">({a.tamanhoKb} KB)</span>
                  {!a.incluido && a.motivo && <span className="badge aviso">{a.motivo}</span>}
                </li>
              ))}
            </ul>
          )}
          {!previa.configurado ? (
            <p style={{ margin: '12px 0 0', color: 'var(--text-muted)' }}>
              <Mail size={14} /> Envio de e-mail ainda não configurado no servidor (falta:{' '}
              {previa.faltando.join(', ')}). A prévia já mostra o que será enviado.
            </p>
          ) : (
            <div style={{ marginTop: 12 }}>
              <button type="button" className="primary" onClick={enviar} disabled={enviando}>
                <Send size={16} /> {enviando ? 'Enviando...' : 'Enviar agora'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
