import { lazy, Suspense } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import Login from './pages/Login'
import Inicio from './pages/Inicio'
import ProtectedRoute from './routes/ProtectedRoute'
import Layout from './components/Layout'
import { ErrorBoundary } from './components/ErrorBoundary'

// Cada tela é baixada só quando é aberta (a tela inicial já vem junto)
const FuncionariosList = lazy(() => import('./pages/funcionarios/FuncionariosList'))
const FuncionarioForm = lazy(() => import('./pages/funcionarios/FuncionarioForm'))
const FuncionarioDetalhes = lazy(() => import('./pages/funcionarios/FuncionarioDetalhes'))
const ObrasList = lazy(() => import('./pages/obras/ObrasList'))
const ObraForm = lazy(() => import('./pages/obras/ObraForm'))
const PrestadoresList = lazy(() => import('./pages/prestadores/PrestadoresList'))
const PrestadorForm = lazy(() => import('./pages/prestadores/PrestadorForm'))
const PrestadorDetalhes = lazy(() => import('./pages/prestadores/PrestadorDetalhes'))
const TrocarSenha = lazy(() => import('./pages/TrocarSenha'))
const Auditoria = lazy(() => import('./pages/Auditoria'))
const PagamentosList = lazy(() => import('./pages/pagamentos/PagamentosList'))
const FolhaPagamentoDetalhes = lazy(() => import('./pages/pagamentos/FolhaPagamentoDetalhes'))

function Telas() {
  // A chave faz o "protetor contra tela branca" zerar ao trocar de tela
  const { pathname } = useLocation()
  return (
    <ErrorBoundary key={pathname}>
      <Suspense fallback={<p>Carregando...</p>}>
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/funcionarios" element={<FuncionariosList />} />
          <Route path="/funcionarios/novo" element={<FuncionarioForm />} />
          <Route path="/funcionarios/:id" element={<FuncionarioDetalhes />} />
          <Route path="/funcionarios/:id/editar" element={<FuncionarioForm />} />
          <Route path="/obras" element={<ObrasList />} />
          <Route path="/obras/nova" element={<ObraForm />} />
          <Route path="/obras/:id/editar" element={<ObraForm />} />
          <Route path="/prestadores" element={<PrestadoresList />} />
          <Route path="/prestadores/novo" element={<PrestadorForm />} />
          <Route path="/prestadores/:id" element={<PrestadorDetalhes />} />
          <Route path="/prestadores/:id/editar" element={<PrestadorForm />} />
          <Route path="/trocar-senha" element={<TrocarSenha />} />
          <Route path="/auditoria" element={<Auditoria />} />
          <Route path="/pagamentos" element={<PagamentosList />} />
          <Route path="/pagamentos/:id" element={<FolhaPagamentoDetalhes />} />
          <Route path="*" element={<p>Página não encontrada.</p>} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  )
}

function App() {
  return (
    <ErrorBoundary>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/*"
          element={
            <ProtectedRoute>
              <Layout>
                <Telas />
              </Layout>
            </ProtectedRoute>
          }
        />
      </Routes>
    </ErrorBoundary>
  )
}

export default App
