import { Component, type ErrorInfo, type ReactNode } from 'react'

const CHAVE_RECARGA = 'erp-rh-recarregou-apos-erro'

/**
 * Depois de uma publicação nova, quem estava com o sistema aberto ainda tem a
 * versão antiga, que tenta baixar arquivos que não existem mais. Nesse caso
 * a solução é simplesmente recarregar a página (uma vez só, para não entrar
 * em loop).
 */
export function ehErroDeVersaoAntiga(erro: unknown): boolean {
  const msg = erro instanceof Error ? `${erro.name} ${erro.message}` : String(erro)
  return /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk|error loading dynamically/i.test(msg)
}

export function recarregarUmaVez(): boolean {
  if (sessionStorage.getItem(CHAVE_RECARGA)) return false
  sessionStorage.setItem(CHAVE_RECARGA, String(Date.now()))
  window.location.reload()
  return true
}

/** Chamado quando a página abre bem: libera uma nova recarga automática no futuro. */
export function limparMarcaDeRecarga() {
  setTimeout(() => sessionStorage.removeItem(CHAVE_RECARGA), 10_000)
}

interface Props {
  children: ReactNode
}

interface State {
  erro: Error | null
}

/**
 * Se algum erro inesperado acontecer numa tela, mostra uma mensagem com
 * botão de recarregar em vez de deixar a página inteira em branco.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { erro: null }

  static getDerivedStateFromError(erro: Error): State {
    return { erro }
  }

  componentDidCatch(erro: Error, info: ErrorInfo) {
    console.error('Erro na tela:', erro, info.componentStack)
    if (ehErroDeVersaoAntiga(erro)) recarregarUmaVez()
  }

  render() {
    if (!this.state.erro) return this.props.children
    const versaoAntiga = ehErroDeVersaoAntiga(this.state.erro)
    return (
      <div style={{ padding: '24px 0' }}>
        <h1 style={{ fontSize: 22 }}>{versaoAntiga ? 'O sistema foi atualizado' : 'Algo deu errado nesta tela'}</h1>
        <p style={{ color: 'var(--text-muted)', maxWidth: 560 }}>
          {versaoAntiga
            ? 'Há uma versão nova do sistema. Recarregue a página para continuar.'
            : 'Seus dados estão salvos. Recarregue a página; se o problema continuar, avise o responsável pelo sistema com a mensagem abaixo.'}
        </p>
        {!versaoAntiga && (
          <pre
            style={{
              fontSize: 12,
              background: 'var(--bg-subtle)',
              padding: 12,
              borderRadius: 8,
              whiteSpace: 'pre-wrap',
              maxWidth: 720,
            }}
          >
            {this.state.erro.message}
          </pre>
        )}
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" className="primary" onClick={() => window.location.reload()}>
            Recarregar a página
          </button>
          <button
            type="button"
            onClick={() => {
              this.setState({ erro: null })
              window.location.assign('/')
            }}
          >
            Ir para o Início
          </button>
        </div>
      </div>
    )
  }
}
