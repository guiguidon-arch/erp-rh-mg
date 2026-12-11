// PDFs da aba Pagamentos: relação semanal, recibos e resumo para a contabilidade.
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import { EMPRESA } from '../lib/empresa'
import { formatarData } from '../lib/formatters'
import {
  CATEGORIAS_CONTABEIS,
  descreverPagamento,
  detalheItem,
  formatarDocumento,
  formatarMoeda,
  formatarNumero,
  periodoFolha,
  rotuloCategoria,
  totaisPagamento,
  valorItem,
  valorPorExtenso,
  type FolhaPagamento,
  type GrupoObra,
  type LinhaResumoContabil,
  type PagamentoFolha,
} from '../lib/pagamentos'

const s = StyleSheet.create({
  paisagem: { paddingTop: 70, paddingBottom: 50, paddingHorizontal: 30, fontSize: 8, fontFamily: 'Helvetica', color: '#1a1a1a' },
  retrato: { paddingTop: 80, paddingBottom: 60, paddingHorizontal: 40, fontSize: 9, fontFamily: 'Helvetica', color: '#1a1a1a' },
  cabecalho: { position: 'absolute', top: 22, left: 30, right: 30, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', borderBottomWidth: 1, borderBottomColor: '#ccc', paddingBottom: 6 },
  logo: { height: 26, width: 'auto', objectFit: 'contain' },
  rodape: { position: 'absolute', left: 30, right: 30, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7, color: '#555', borderTopWidth: 1, borderTopColor: '#ccc', paddingTop: 4 },
  titulo: { fontSize: 12, fontWeight: 700, textAlign: 'right' },
  subtitulo: { fontSize: 8, color: '#555', textAlign: 'right' },
  obra: { marginTop: 10, marginBottom: 2, padding: 4, backgroundColor: '#b8962e', color: '#fff', fontSize: 9, fontWeight: 700 },
  th: { flexDirection: 'row', backgroundColor: '#f0ead6', paddingVertical: 3, fontWeight: 700, borderBottomWidth: 0.5, borderBottomColor: '#999' },
  tr: { flexDirection: 'row', paddingTop: 3 },
  detalhe: { paddingLeft: '23%', paddingRight: 4, paddingBottom: 3, color: '#555', fontSize: 7, borderBottomWidth: 0.5, borderBottomColor: '#ddd' },
  subtotal: { flexDirection: 'row', justifyContent: 'flex-end', paddingVertical: 3, fontWeight: 700 },
  total: { marginTop: 12, flexDirection: 'row', justifyContent: 'flex-end', padding: 6, backgroundColor: '#f0ead6', fontSize: 10, fontWeight: 700 },
  direita: { textAlign: 'right' },
})

function Rodape({ paisagem }: { paisagem?: boolean }) {
  return (
    <View style={{ ...s.rodape, top: paisagem ? 560 : 800 }} fixed>
      <Text>
        {EMPRESA.razaoSocial} • CNPJ {EMPRESA.cnpj}
      </Text>
      <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
    </View>
  )
}

function Cabecalho({ titulo, subtitulo, paisagem }: { titulo: string; subtitulo: string; paisagem?: boolean }) {
  return (
    <View style={{ ...s.cabecalho, left: paisagem ? 30 : 40, right: paisagem ? 30 : 40 }} fixed>
      <Image src="/logo.png" style={s.logo} />
      <View>
        <Text style={s.titulo}>{titulo}</Text>
        <Text style={s.subtitulo}>{subtitulo}</Text>
      </View>
    </View>
  )
}

const somaLiquido = (ps: PagamentoFolha[]) => ps.reduce((t, p) => t + totaisPagamento(p).liquido, 0)

// ---------------- Relação semanal ----------------

const col = { n: '3%', nome: '20%', funcao: '10%', prov: '9%', desc: '8%', liq: '9%', pag: '26%', obs: '15%' }

export function RelacaoPagamentos({ folha, grupos }: { folha: FolhaPagamento; grupos: GrupoObra[] }) {
  const total = grupos.reduce((t, g) => t + somaLiquido(g.pagamentos), 0)
  const pessoas = grupos.reduce((t, g) => t + g.pagamentos.length, 0)
  return (
    <Document title={`Relação de pagamentos ${periodoFolha(folha)}`}>
      <Page size="A4" orientation="landscape" style={s.paisagem}>
        <Cabecalho
          paisagem
          titulo="RELAÇÃO DE PAGAMENTOS"
          subtitulo={`Semana ${periodoFolha(folha)}${folha.data_pagamento ? ` • Pagamento em ${formatarData(folha.data_pagamento)}` : ''}${folha.status === 'aberta' ? ' • RASCUNHO (semana aberta)' : ''}`}
        />

        {grupos.map((g) => (
          <View key={g.obra}>
            <View wrap={false}>
              <Text style={s.obra}>{g.obra.toUpperCase()}</Text>
              <View style={s.th}>
                <Text style={{ width: col.n }}>Nº</Text>
                <Text style={{ width: col.nome }}>Nome</Text>
                <Text style={{ width: col.funcao }}>Função</Text>
                <Text style={{ width: col.prov, ...s.direita }}>Proventos</Text>
                <Text style={{ width: col.desc, ...s.direita }}>Descontos</Text>
                <Text style={{ width: col.liq, ...s.direita }}>Líquido</Text>
                <Text style={{ width: col.pag, paddingLeft: 8 }}>Pagamento</Text>
                <Text style={{ width: col.obs }}>Observação</Text>
              </View>
            </View>
            {g.pagamentos.map((p, i) => {
              const t = totaisPagamento(p)
              return (
                <View key={p.id} wrap={false}>
                  <View style={s.tr}>
                    <Text style={{ width: col.n }}>{i + 1}</Text>
                    <Text style={{ width: col.nome, fontWeight: 700 }}>{p.nome}</Text>
                    <Text style={{ width: col.funcao }}>{p.funcao ?? '—'}</Text>
                    <Text style={{ width: col.prov, ...s.direita }}>{formatarMoeda(t.proventos)}</Text>
                    <Text style={{ width: col.desc, ...s.direita }}>{t.descontos ? `- ${formatarMoeda(t.descontos)}` : '—'}</Text>
                    <Text style={{ width: col.liq, ...s.direita, fontWeight: 700 }}>{formatarMoeda(t.liquido)}</Text>
                    <Text style={{ width: col.pag, paddingLeft: 8 }}>
                      {descreverPagamento(p)}
                      {p.favorecido ? `\nFavorecido: ${p.favorecido}` : ''}
                    </Text>
                    <Text style={{ width: col.obs }}>{p.observacao ?? ''}</Text>
                  </View>
                  <Text style={s.detalhe}>
                    {p.itens.length === 0
                      ? 'Sem lançamentos'
                      : p.itens
                          .map((it) => {
                            const d = detalheItem(it)
                            return `${it.tipo === 'desconto' ? '(-) ' : ''}${rotuloCategoria(it.categoria)}${d ? ` (${d})` : ''}: ${formatarMoeda(valorItem(it))}`
                          })
                          .join('   •   ')}
                  </Text>
                </View>
              )
            })}
            <View style={s.subtotal} wrap={false}>
              <Text>
                Subtotal {g.obra} ({g.pagamentos.length} {g.pagamentos.length === 1 ? 'pessoa' : 'pessoas'}):{' '}
                {formatarMoeda(somaLiquido(g.pagamentos))}
              </Text>
            </View>
          </View>
        ))}

        <View style={s.total} wrap={false}>
          <Text>
            TOTAL GERAL ({pessoas} pagamentos): {formatarMoeda(total)}
          </Text>
        </View>
        {folha.observacao ? <Text style={{ marginTop: 8 }}>Observações: {folha.observacao}</Text> : null}

        <Rodape paisagem />
      </Page>
    </Document>
  )
}

// ---------------- Recibos (dois por página) ----------------

const r = StyleSheet.create({
  pagina: { paddingVertical: 24, paddingHorizontal: 36, fontSize: 9, fontFamily: 'Helvetica', color: '#1a1a1a' },
  recibo: { height: 385, paddingVertical: 8 },
  corte: { borderTopWidth: 1, borderTopColor: '#999', borderStyle: 'dashed', marginVertical: 4 },
  topo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#ccc', paddingBottom: 4, marginBottom: 6 },
  logo: { height: 24, width: 'auto', objectFit: 'contain' },
  titulo: { fontSize: 11, fontWeight: 700 },
  valorCaixa: { borderWidth: 1, borderColor: '#b8962e', padding: 4, fontSize: 11, fontWeight: 700 },
  texto: { lineHeight: 1.25, marginBottom: 6 },
  linhaItem: { flexDirection: 'row', paddingVertical: 1.5, borderBottomWidth: 0.5, borderBottomColor: '#e5e5e5' },
  assinatura: { marginTop: 22, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  linhaAss: { width: '55%', borderTopWidth: 1, borderTopColor: '#000', paddingTop: 2, textAlign: 'center' },
})

function Recibo({ folha, p, obra }: { folha: FolhaPagamento; p: PagamentoFolha; obra: string }) {
  const t = totaisPagamento(p)
  const proventos = p.itens.filter((i) => i.tipo === 'provento')
  const descontos = p.itens.filter((i) => i.tipo === 'desconto')
  const dataPag = folha.data_pagamento ? formatarData(folha.data_pagamento) : '____/____/________'
  return (
    <View style={r.recibo} wrap={false}>
      <View style={r.topo}>
        <Image src="/logo.png" style={r.logo} />
        <Text style={r.titulo}>RECIBO DE PAGAMENTO</Text>
        <Text style={r.valorCaixa}>{formatarMoeda(t.liquido)}</Text>
      </View>

      <Text style={r.texto}>
        Recebi de <Text style={{ fontWeight: 700 }}>{EMPRESA.razaoSocial}</Text>, CNPJ {EMPRESA.cnpj}, a importância líquida de{' '}
        <Text style={{ fontWeight: 700 }}>
          {formatarMoeda(t.liquido)} ({valorPorExtenso(t.liquido)})
        </Text>
        , referente ao período de {periodoFolha(folha)}, na obra {obra}, conforme discriminado abaixo:
      </Text>

      <View>
        {proventos.map((i) => (
          <View key={i.id} style={r.linhaItem}>
            <Text style={{ width: '32%' }}>{rotuloCategoria(i.categoria)}</Text>
            <Text style={{ width: '50%', color: '#555' }}>{detalheItem(i)}</Text>
            <Text style={{ width: '18%', textAlign: 'right' }}>{formatarMoeda(valorItem(i))}</Text>
          </View>
        ))}
        {descontos.map((i) => (
          <View key={i.id} style={r.linhaItem}>
            <Text style={{ width: '32%' }}>(-) {rotuloCategoria(i.categoria)}</Text>
            <Text style={{ width: '50%', color: '#555' }}>{detalheItem(i)}</Text>
            <Text style={{ width: '18%', textAlign: 'right' }}>- {formatarMoeda(valorItem(i))}</Text>
          </View>
        ))}
        <View style={{ ...r.linhaItem, borderBottomWidth: 0, fontWeight: 700 }}>
          <Text style={{ width: '82%', textAlign: 'right' }}>
            Proventos {formatarMoeda(t.proventos)}
            {t.descontos ? `  −  Descontos ${formatarMoeda(t.descontos)}` : ''}  =  Líquido
          </Text>
          <Text style={{ width: '18%', textAlign: 'right' }}>{formatarMoeda(t.liquido)}</Text>
        </View>
      </View>

      <Text style={{ marginTop: 4 }}>
        Forma de pagamento: {descreverPagamento(p)}
        {p.favorecido ? ` (favorecido: ${p.favorecido}, a pedido do recebedor)` : ''}
      </Text>

      <Text style={{ ...r.texto, marginTop: 5 }}>
        Declaro ter recebido o valor acima e dou quitação dos valores aqui discriminados.
      </Text>

      <View style={r.assinatura}>
        <Text>Data: {dataPag}</Text>
        <View style={r.linhaAss}>
          <Text style={{ fontWeight: 700 }}>{p.nome}</Text>
          <Text>
            {p.documento ? `${p.documento.replace(/\D/g, '').length > 11 ? 'CNPJ' : 'CPF'} ${formatarDocumento(p.documento)}` : 'CPF: ______________________'}
            {p.funcao ? ` • ${p.funcao}` : ''}
          </Text>
        </View>
      </View>
    </View>
  )
}

export function RecibosPagamento({ folha, itens }: { folha: FolhaPagamento; itens: Array<{ p: PagamentoFolha; obra: string }> }) {
  // Duas vias de recibos por folha A4, com linha de corte no meio
  const paginas: Array<typeof itens> = []
  for (let i = 0; i < itens.length; i += 2) paginas.push(itens.slice(i, i + 2))
  return (
    <Document title={`Recibos ${periodoFolha(folha)}`}>
      {paginas.map((par, n) => (
        <Page key={n} size="A4" style={r.pagina}>
          <Recibo folha={folha} p={par[0].p} obra={par[0].obra} />
          {par[1] && (
            <>
              <View style={r.corte} />
              <Recibo folha={folha} p={par[1].p} obra={par[1].obra} />
            </>
          )}
        </Page>
      ))}
    </Document>
  )
}

// ---------------- Resumo para a contabilidade ----------------

export type { GrupoObra, LinhaResumoContabil }

export function ResumoContabilidade({ folha, linhas }: { folha: FolhaPagamento; linhas: LinhaResumoContabil[] }) {
  const largura = `${Math.floor(58 / CATEGORIAS_CONTABEIS.length)}%`
  return (
    <Document title={`Resumo para a contabilidade ${periodoFolha(folha)}`}>
      <Page size="A4" orientation="landscape" style={s.paisagem}>
        <Cabecalho paisagem titulo="RESUMO PARA A CONTABILIDADE" subtitulo={`Semana ${periodoFolha(folha)}`} />
        <Text style={{ marginBottom: 8, color: '#444' }}>
          Horas extras, bônus, feriados, sábados e domingos pagos na semana, por funcionário, para avaliação da inclusão na folha de
          pagamento. Quantidades em horas (HE) ou dias; valores pagos entre parênteses.
        </Text>
        <View style={s.th}>
          <Text style={{ width: '22%' }}>Funcionário</Text>
          <Text style={{ width: '12%' }}>Obra</Text>
          <Text style={{ width: '8%' }}>Contrato</Text>
          {CATEGORIAS_CONTABEIS.map((c) => (
            <Text key={c.id} style={{ width: largura, ...s.direita }}>
              {c.rotulo.replace(' trabalhado', '')}
            </Text>
          ))}
        </View>
        {linhas.map((l, i) => (
          <View key={i} style={{ ...s.tr, paddingBottom: 3, borderBottomWidth: 0.5, borderBottomColor: '#ddd' }} wrap={false}>
            <Text style={{ width: '22%' }}>{l.nome}</Text>
            <Text style={{ width: '12%' }}>{l.obra}</Text>
            <Text style={{ width: '8%' }}>{l.tipoContrato}</Text>
            {CATEGORIAS_CONTABEIS.map((c) => {
              const v = l.quantidades[c.id]
              return (
                <Text key={c.id} style={{ width: largura, ...s.direita }}>
                  {v ? `${formatarNumero(v.quantidade)} (${formatarMoeda(v.valor)})` : '—'}
                </Text>
              )
            })}
          </View>
        ))}
        {linhas.length === 0 && <Text style={{ marginTop: 8 }}>Nenhum lançamento dessas categorias nesta semana.</Text>}
        <Rodape paisagem />
      </Page>
    </Document>
  )
}
