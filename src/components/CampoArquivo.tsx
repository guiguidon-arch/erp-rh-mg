import { useState, type DragEvent } from 'react'
import { FileCheck2, Upload } from 'lucide-react'

interface Props {
  id: string
  arquivo: File | null
  onChange: (arquivo: File | null) => void
  dica?: string
  accept?: string
}

/**
 * Campo de arquivo no lugar do botão cinza padrão do navegador:
 * dá para clicar e escolher, ou arrastar o arquivo para dentro.
 */
export function CampoArquivo({ id, arquivo, onChange, dica = 'PDF, JPG ou PNG', accept }: Props) {
  const [arrastando, setArrastando] = useState(false)

  function soltar(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setArrastando(false)
    const solto = event.dataTransfer.files?.[0]
    if (solto) onChange(solto)
  }

  return (
    <label
      htmlFor={id}
      className={`dropzone${arrastando ? ' arrastando' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setArrastando(true)
      }}
      onDragLeave={() => setArrastando(false)}
      onDrop={soltar}
    >
      <span className="dropzone-icone">{arquivo ? <FileCheck2 size={18} /> : <Upload size={18} />}</span>
      <span className="dropzone-texto">
        {arquivo ? (
          <>
            {arquivo.name}
            <span className="dropzone-dica">Clique para trocar o arquivo</span>
          </>
        ) : (
          <>
            Arraste o arquivo aqui ou <span className="link">escolha no computador</span>
            <span className="dropzone-dica">{dica}</span>
          </>
        )}
      </span>
      <input
        id={id}
        type="file"
        accept={accept}
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }}
        onChange={(e) => {
          onChange(e.target.files?.[0] ?? null)
          e.target.value = ''
        }}
      />
    </label>
  )
}
