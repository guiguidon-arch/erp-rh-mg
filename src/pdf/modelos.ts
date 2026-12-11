// Tudo que é pesado para gerar PDF fica aqui. Este arquivo só é baixado pelo
// navegador quando alguém gera um PDF (import dinâmico em lib/gerarPdf.ts),
// deixando a abertura do sistema bem mais rápida.
export { pdf } from '@react-pdf/renderer'
export { FichaRegistro } from './FichaRegistro'
export { ContratoExperiencia } from './ContratoExperiencia'
export { ContratoPrestacaoServicosPF } from './ContratoPrestacaoServicosPF'
export { ContratoPrestacaoServicos } from './ContratoPrestacaoServicos'
export { FichaEpi } from './FichaEpi'
export { RelacaoPagamentos, RecibosPagamento, ResumoContabilidade } from './Pagamentos'
