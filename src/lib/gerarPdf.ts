import type { DocumentProps } from '@react-pdf/renderer'
import type { ReactElement } from 'react'

export type ModelosPdf = typeof import('../pdf/modelos')

/**
 * Gera o PDF. Recebe uma função que monta o documento com os modelos, que
 * são carregados só agora (import dinâmico) — o gerador de PDF é a parte
 * mais pesada do sistema e não precisa ser baixado para abrir as telas.
 */
export async function gerarBlobPdf(montar: (m: ModelosPdf) => ReactElement<DocumentProps>): Promise<Blob> {
  const modelos = await import('../pdf/modelos')
  return modelos.pdf(montar(modelos)).toBlob()
}

export async function gerarEAbrirPdf(montar: (m: ModelosPdf) => ReactElement<DocumentProps>, nomeArquivo: string) {
  const blob = await gerarBlobPdf(montar)
  const url = URL.createObjectURL(blob)

  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivo
  a.click()

  window.open(url, '_blank')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
