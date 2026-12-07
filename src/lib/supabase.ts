import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Variáveis VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY não configuradas. Copie .env.example para .env e preencha os valores do seu projeto Supabase.'
  )
}

export const SESSAO_EXPIRADA_KEY = 'erp-rh-sessao-expirada'
/** Marcado quando a pessoa chega por link de convite ou "esqueci minha senha" */
export const DEFINIR_SENHA_KEY = 'erp-rh-definir-senha'
/** Mensagem a mostrar no login quando o link do e-mail é inválido/expirado */
export const ERRO_LINK_KEY = 'erp-rh-erro-link'

// Links enviados por e-mail pelo Supabase (convite, recuperação de senha)
// chegam com informações depois do "#" no endereço. Lemos isso ANTES de criar
// o cliente, porque o supabase-js apaga essa parte do endereço ao processá-la.
{
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const tipo = hash.get('type')
  if (tipo === 'invite' || tipo === 'recovery') {
    sessionStorage.setItem(DEFINIR_SENHA_KEY, tipo === 'invite' ? 'convite' : 'recuperacao')
  }
  if (hash.get('error')) {
    const codigo = hash.get('error_code') ?? ''
    sessionStorage.setItem(
      ERRO_LINK_KEY,
      /expired|otp/i.test(codigo)
        ? 'Este link expirou ou já foi usado. Peça um novo convite ou clique em "Esqueci minha senha".'
        : `O link não é válido: ${hash.get('error_description') ?? codigo}`
    )
  }
}

let supabaseRef: SupabaseClient
let saindoPorSessaoInvalida = false

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: {
    fetch: async (input, init) => {
      const response = await fetch(input, init)

      if (response.status === 401 && !saindoPorSessaoInvalida) {
        try {
          const corpo = await response.clone().json()
          if (typeof corpo?.message === 'string' && /jwt/i.test(corpo.message)) {
            saindoPorSessaoInvalida = true
            sessionStorage.setItem(SESSAO_EXPIRADA_KEY, '1')
            await supabaseRef.auth.signOut()
            saindoPorSessaoInvalida = false
          }
        } catch {
          // resposta não era JSON ou não tinha o formato esperado — ignora
        }
      }

      return response
    },
  },
})

supabaseRef = supabase
