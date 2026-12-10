// Lista padrão de EPIs entregues na admissão. Para mudar um item ou o número
// do CA (Certificado de Aprovação), altere aqui. CAs atualizados pelo RH em
// 10/12/2026: bota 43.377, luva pigmentada 40.831, luva de raspa 7.546,
// máscara PFF2 47.152 e óculos 11.268.
export const EPIS_PADRAO: Array<{ quantidade: number; tipo_epi: string; numero_ca: string | null }> = [
  { quantidade: 1, tipo_epi: 'Capacete', numero_ca: '12.354' },
  { quantidade: 2, tipo_epi: 'Luva pigmentada', numero_ca: '40.831' },
  { quantidade: 1, tipo_epi: 'Protetor auricular', numero_ca: '14.470' },
  { quantidade: 1, tipo_epi: 'Óculos de proteção', numero_ca: '11.268' },
  { quantidade: 2, tipo_epi: 'Camisas com emblema', numero_ca: null },
  { quantidade: 1, tipo_epi: 'Bota de segurança', numero_ca: '43.377' },
  { quantidade: 1, tipo_epi: 'Capa de Chuva', numero_ca: '28.191' },
  { quantidade: 1, tipo_epi: 'Máscara de solda', numero_ca: null },
  { quantidade: 1, tipo_epi: 'Luva de raspa', numero_ca: '7.546' },
  { quantidade: 1, tipo_epi: 'Máscara PFF2', numero_ca: '47.152' },
  { quantidade: 1, tipo_epi: 'Luvas de Silicone', numero_ca: '16.460' },
]
