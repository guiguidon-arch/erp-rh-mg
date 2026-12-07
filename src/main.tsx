import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { AuthProvider } from './contexts/AuthContext.tsx'
import { limparMarcaDeRecarga, recarregarUmaVez } from './components/ErrorBoundary.tsx'

// Publicação nova enquanto o sistema estava aberto: arquivos antigos somem e o
// navegador não consegue abrir a próxima tela. Recarrega sozinho (uma vez).
window.addEventListener('vite:preloadError', (evento) => {
  if (recarregarUmaVez()) evento.preventDefault()
})
limparMarcaDeRecarga()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
