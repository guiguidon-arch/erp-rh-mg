import { ClipboardCheck, Send } from 'lucide-react'
import { ListaChecklist } from './ListaChecklist'
import { PainelContabilidade } from './PainelContabilidade'
import type { ItemChecklist } from '../../lib/prazos'

interface Props {
  funcionarioId: string
  itens: ItemChecklist[]
  enviadoContabilidadeEm: string | null
  onIrPara: (aba: NonNullable<ItemChecklist['aba']>) => void
  onAtualizar: () => void
}

export function AbaAdmissao({ funcionarioId, itens, enviadoContabilidadeEm, onIrPara, onAtualizar }: Props) {
  const feitos = itens.filter((i) => i.ok).length
  return (
    <>
      <section className="painel">
        <h2>
          <ClipboardCheck size={18} /> Checklist de admissão
        </h2>
        <div className="progresso" aria-label={`${feitos} de ${itens.length} itens concluídos`}>
          <span className="progresso-barra" style={{ width: `${(feitos / Math.max(1, itens.length)) * 100}%` }} />
        </div>
        <p className="sub" style={{ margin: '6px 0 12px' }}>
          {feitos === itens.length ? 'Admissão completa.' : `${feitos} de ${itens.length} itens concluídos`}
        </p>
        <ListaChecklist itens={itens} onIrPara={onIrPara} />
      </section>

      <section className="painel">
        <h2>
          <Send size={18} /> Contabilidade
        </h2>
        <PainelContabilidade
          funcionarioId={funcionarioId}
          tipo="admissao"
          enviadoEm={enviadoContabilidadeEm}
          onEnviado={onAtualizar}
        />
      </section>
    </>
  )
}
