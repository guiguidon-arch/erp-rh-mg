import type { ReactNode } from 'react'
import { ArrowRight, CheckCircle2, Circle } from 'lucide-react'
import type { ItemChecklist } from '../../lib/prazos'

interface Props {
  itens: ItemChecklist[]
  onIrPara?: (aba: NonNullable<ItemChecklist['aba']>) => void
  /** Conteúdo extra ao lado de um item (ex.: botão para marcar como feito) */
  acoes?: Record<string, ReactNode>
}

export function ListaChecklist({ itens, onIrPara, acoes }: Props) {
  return (
    <ul className="checklist">
      {itens.map((item) => (
        <li key={item.chave} className={item.ok ? 'feito' : ''}>
          {item.ok ? (
            <CheckCircle2 size={18} className="check-ok" aria-label="Concluído" />
          ) : (
            <Circle size={18} className="check-pendente" aria-label="Pendente" />
          )}
          <span className="checklist-texto">
            <span>{item.rotulo}</span>
            {!item.ok && item.dica && <span className="sub">{item.dica}</span>}
          </span>
          {acoes?.[item.chave]}
          {!item.ok && item.aba && onIrPara && item.aba !== 'admissao' && (
            <button type="button" className="link-btn" onClick={() => onIrPara(item.aba!)}>
              Resolver <ArrowRight size={14} />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
