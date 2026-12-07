import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { DEFINIR_SENHA_KEY, supabase } from '../lib/supabase'

const TAMANHO_MINIMO = 8

// Traduz as mensagens mais comuns do Supabase Auth para português.
function traduzirErro(mensagem: string): string {
  if (/different from the old password/i.test(mensagem)) {
    return 'A nova senha precisa ser diferente da senha atual.'
  }
  if (/at least|weak|password should/i.test(mensagem)) {
    return 'Senha fraca. Use pelo menos 8 caracteres, misturando letras e números.'
  }
  if (/session|jwt|not authenticated/i.test(mensagem)) {
    return 'Sua sessão expirou. Saia e entre novamente para trocar a senha.'
  }
  return mensagem
}

export default function TrocarSenha() {
  const navigate = useNavigate()
  // "convite" ou "recuperacao" quando a pessoa chegou por link de e-mail
  const [modo] = useState(() => sessionStorage.getItem(DEFINIR_SENHA_KEY))
  const [novaSenha, setNovaSenha] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [sucesso, setSucesso] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setErro(null)

    if (novaSenha.length < TAMANHO_MINIMO) {
      setErro(`A senha precisa ter pelo menos ${TAMANHO_MINIMO} caracteres.`)
      return
    }
    if (novaSenha !== confirmacao) {
      setErro('As duas senhas digitadas não são iguais.')
      return
    }

    setSalvando(true)
    const { error } = await supabase.auth.updateUser({ password: novaSenha })
    setSalvando(false)

    if (error) {
      setErro(traduzirErro(error.message))
      return
    }

    sessionStorage.removeItem(DEFINIR_SENHA_KEY)
    setNovaSenha('')
    setConfirmacao('')
    setSucesso(true)
  }

  return (
    <div>
      <h1>{modo ? 'Defina sua senha' : 'Trocar senha'}</h1>

      {modo && !sucesso && (
        <p style={{ maxWidth: 480, color: 'var(--text-muted)' }}>
          {modo === 'convite'
            ? 'Bem-vindo(a) ao ERP RH da M&G! Para concluir seu acesso, crie uma senha. Você vai usá-la junto com seu e-mail para entrar no sistema.'
            : 'Crie uma nova senha para sua conta.'}
        </p>
      )}

      {sucesso ? (
        <div style={{ maxWidth: 480 }}>
          <p>
            {modo ? 'Senha criada com sucesso. Use seu e-mail e essa senha para entrar no sistema.' : 'Senha alterada com sucesso. Use a nova senha no próximo login.'}
          </p>
          <button type="button" className="primary" onClick={() => navigate('/')} style={{ marginTop: 16 }}>
            Voltar ao sistema
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} style={{ maxWidth: 480, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label htmlFor="novaSenha">Nova senha</label>
          <input
            id="novaSenha"
            type="password"
            autoComplete="new-password"
            value={novaSenha}
            onChange={(e) => setNovaSenha(e.target.value)}
            required
          />
          <small style={{ color: 'var(--text-muted)' }}>Mínimo de {TAMANHO_MINIMO} caracteres.</small>

          <label htmlFor="confirmacao" style={{ marginTop: 8 }}>
            Repita a nova senha
          </label>
          <input
            id="confirmacao"
            type="password"
            autoComplete="new-password"
            value={confirmacao}
            onChange={(e) => setConfirmacao(e.target.value)}
            required
          />

          {erro && <p className="error-text">{erro}</p>}

          <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
            <button type="submit" className="primary" disabled={salvando}>
              {salvando ? 'Salvando...' : modo ? 'Criar senha' : 'Salvar nova senha'}
            </button>
            {!modo && (
              <button type="button" onClick={() => navigate(-1)}>
                Cancelar
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  )
}
