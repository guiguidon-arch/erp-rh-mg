import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { DEFINIR_SENHA_KEY } from '../lib/supabase'

export default function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return <p style={{ textAlign: 'center', marginTop: 40 }}>Carregando...</p>
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  // Quem entrou por convite ou recuperação precisa definir a senha antes de usar o sistema
  if (sessionStorage.getItem(DEFINIR_SENHA_KEY) && location.pathname !== '/trocar-senha') {
    return <Navigate to="/trocar-senha" replace />
  }

  return <>{children}</>
}
