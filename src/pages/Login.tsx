import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { ERRO_LINK_KEY, SESSAO_EXPIRADA_KEY, supabase } from '../lib/supabase'

function traduzirErro(mensagem: string): string {
  if (mensagem.includes('Invalid login credentials')) return 'E-mail ou senha inválidos.'
  if (mensagem.includes('Email not confirmed')) return 'Este e-mail ainda não foi confirmado. Confirme antes de entrar.'
  if (mensagem.toLowerCase().includes('fetch')) return 'Não foi possível conectar ao servidor. Verifique sua internet.'
  return mensagem
}

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const { signIn } = useAuth()
  const navigate = useNavigate()

  const [sessaoExpirada] = useState(() => {
    const expirou = sessionStorage.getItem(SESSAO_EXPIRADA_KEY) === '1'
    if (expirou) sessionStorage.removeItem(SESSAO_EXPIRADA_KEY)
    return expirou
  })

  const [erroLink] = useState(() => {
    const mensagem = sessionStorage.getItem(ERRO_LINK_KEY)
    if (mensagem) sessionStorage.removeItem(ERRO_LINK_KEY)
    return mensagem
  })

  const [aviso, setAviso] = useState<string | null>(null)
  const [enviandoLink, setEnviandoLink] = useState(false)

  async function esqueciSenha() {
    setError(null)
    setAviso(null)
    if (!email) {
      setError('Digite seu e-mail no campo acima e clique de novo em "Esqueci minha senha".')
      return
    }
    setEnviandoLink(true)
    const { error: erroEnvio } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    })
    setEnviandoLink(false)
    if (erroEnvio) {
      setError(
        /rate limit|seconds/i.test(erroEnvio.message)
          ? 'Muitos pedidos seguidos. Aguarde alguns minutos e tente de novo.'
          : erroEnvio.message
      )
      return
    }
    setAviso(`Se ${email} tiver acesso ao sistema, vai chegar um e-mail com um link para criar uma nova senha.`)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)

    const { error: signInError } = await signIn(email, password)

    setSubmitting(false)

    if (signInError) {
      setError(traduzirErro(signInError))
      return
    }

    navigate('/')
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-page)' }}>
      <form
        onSubmit={handleSubmit}
        className="card"
        style={{ width: '100%', maxWidth: 360, display: 'flex', flexDirection: 'column', gap: 12, padding: 32 }}
      >
        <img
          src="/logo.png"
          alt=""
          style={{ height: 48, width: 'auto', margin: '0 auto 12px' }}
          onError={(e) => (e.currentTarget.style.display = 'none')}
        />
        <h1 style={{ marginBottom: 8, fontSize: 22, textAlign: 'center' }}>ERP RH</h1>

        {sessaoExpirada && (
          <p style={{ fontSize: 14, color: 'var(--text-muted)', textAlign: 'center', margin: 0 }}>
            Sua sessão expirou. Faça login novamente.
          </p>
        )}

        {erroLink && <p className="error-text" style={{ textAlign: 'center', margin: 0 }}>{erroLink}</p>}

        <label htmlFor="email">E-mail</label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="email"
        />

        <label htmlFor="password">Senha</label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="current-password"
        />

        {error && <p className="error-text">{error}</p>}
        {aviso && <p style={{ fontSize: 14, color: 'var(--text-muted)', margin: 0 }}>{aviso}</p>}

        <button type="submit" className="primary" disabled={submitting} style={{ marginTop: 8 }}>
          {submitting ? 'Entrando...' : 'Entrar'}
        </button>

        <button
          type="button"
          onClick={esqueciSenha}
          disabled={enviandoLink}
          style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 14, textDecoration: 'underline', cursor: 'pointer' }}
        >
          {enviandoLink ? 'Enviando...' : 'Esqueci minha senha'}
        </button>
      </form>
    </div>
  )
}
