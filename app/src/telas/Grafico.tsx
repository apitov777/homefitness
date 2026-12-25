import { useEffect, useState } from 'react'
import { fmt, somarDias } from '../dados'
import { diasDesde, marcasRedondas, metaCabe } from '../grafico'

export interface Ponto {
  data: string
  /** Valor da linha. */
  valor: number
  /** Medida do dia, em pontinho; sem ela, só a linha. */
  bruto?: number | null
}

const ALTURA = 210
const M = { topo: 16, dir: 14, baixo: 26, esq: 40 }
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const diaMesAno = (iso: string) => `${diaMes(iso)}/${iso.slice(0, 4)}`

/** Linha no tempo com leitura ao tocar ou passar o dedo, linha da meta e a tabela com os mesmos números. */
export default function Grafico({ pontos, unidade, casas = 1, nomeLinha, nomeBruto, meta, folga = 4, descricao }: {
  pontos: Ponto[]
  unidade: string
  casas?: number
  nomeLinha: string
  nomeBruto?: string
  meta?: { valor: number; nome: string } | null
  /** Menor faixa do eixo, para uma oscilação pequena não parecer um precipício. */
  folga?: number
  descricao: string
}) {
  // Estado em vez de ref: a caixa só existe quando chegam os pontos, e é aí que a medida da largura começa.
  const [caixa, setCaixa] = useState<HTMLDivElement | null>(null)
  const [largura, setLargura] = useState(0)
  const [sel, setSel] = useState<number | null>(null)

  useEffect(() => {
    if (!caixa) return
    const ro = new ResizeObserver(([x]) => setLargura(Math.round(x.contentRect.width)))
    ro.observe(caixa)
    return () => ro.disconnect()
  }, [caixa])
  useEffect(() => setSel(null), [pontos])

  if (!pontos.length) return null
  const valores = pontos.flatMap((p) => (p.bruto != null ? [p.valor, p.bruto] : [p.valor]))
  let min = Math.min(...valores)
  let max = Math.max(...valores)
  const mostraMeta = !!meta && metaCabe(min, max, meta.valor, folga)
  if (mostraMeta) {
    min = Math.min(min, meta!.valor)
    max = Math.max(max, meta!.valor)
  }
  if (max - min < folga) {
    const meio = (max + min) / 2
    min = Math.max(0, meio - folga / 2)
    max = meio + folga / 2
  }
  const marcas = marcasRedondas(min, max)
  const [y0, y1] = [marcas[0], marcas[marcas.length - 1]]
  const primeiro = pontos[0].data
  const total = Math.max(1, diasDesde(pontos[pontos.length - 1].data, primeiro))
  const W = Math.max(0, largura - M.esq - M.dir)
  const H = ALTURA - M.topo - M.baixo
  const x = (d: string) => M.esq + (pontos.length === 1 ? W / 2 : (diasDesde(d, primeiro) / total) * W)
  const y = (v: number) => M.topo + H - ((v - y0) / (y1 - y0)) * H
  const linha = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(p.data).toFixed(1)} ${y(p.valor).toFixed(1)}`).join('')
  const ultimo = pontos[pontos.length - 1]
  const temBruto = pontos.some((p) => p.bruto != null)
  const nDatas = Math.min(total + 1, largura > 420 ? 5 : 4)
  const datas = pontos.length === 1 ? [primeiro] : Array.from({ length: nDatas }, (_, i) => somarDias(primeiro, Math.round((total * i) / (nDatas - 1))))
  const p = sel != null ? pontos[sel] : null

  function maisPerto(clientX: number) {
    const r = caixa!.getBoundingClientRect()
    const alvo = clientX - r.left
    let melhor = 0
    pontos.forEach((q, i) => { if (Math.abs(x(q.data) - alvo) < Math.abs(x(pontos[melhor].data) - alvo)) melhor = i })
    setSel(melhor)
  }

  return (
    <div className="grafico">
      {(temBruto || mostraMeta) && (
        <p className="grafico-legenda">
          <span><i className="traco" />{nomeLinha}</span>
          {temBruto && <span><i className="pontinho" />{nomeBruto}</span>}
        </p>
      )}
      <div
        ref={setCaixa}
        className="grafico-area"
        style={{ height: ALTURA }}
        tabIndex={0}
        role="img"
        aria-label={`${descricao}: de ${fmt(pontos[0].valor, casas)} ${unidade} em ${diaMesAno(primeiro)} para ${fmt(ultimo.valor, casas)} ${unidade} em ${diaMesAno(ultimo.data)}. Setas para ler ponto a ponto.`}
        onPointerDown={(e) => maisPerto(e.clientX)}
        onPointerMove={(e) => maisPerto(e.clientX)}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') setSel(null) }}
        onBlur={() => setSel(null)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
          e.preventDefault()
          const d = e.key === 'ArrowLeft' ? -1 : 1
          setSel((s) => Math.min(pontos.length - 1, Math.max(0, (s ?? pontos.length - (d < 0 ? 0 : 1)) + d)))
        }}
      >
        {largura > 0 && (
          <svg width={largura} height={ALTURA} aria-hidden>
            {marcas.map((v) => (
              <g key={v}>
                <line x1={M.esq} x2={largura - M.dir} y1={y(v)} y2={y(v)} className="grade" />
                <text x={M.esq - 6} y={y(v) + 4} textAnchor="end" className="eixo">{fmt(v, 2)}</text>
              </g>
            ))}
            {datas.map((d, i) => (
              <text key={d + i} x={x(d)} y={ALTURA - 8} textAnchor={datas.length === 1 ? 'middle' : i === 0 ? 'start' : i === datas.length - 1 ? 'end' : 'middle'} className="eixo">{diaMes(d)}</text>
            ))}
            {mostraMeta && (
              <>
                <line x1={M.esq} x2={largura - M.dir} y1={y(meta!.valor)} y2={y(meta!.valor)} className="linha-meta" />
                <text x={M.esq + 4} y={y(meta!.valor) + (y(meta!.valor) > M.topo + 14 ? -5 : 13)} className="rotulo-meta">{meta!.nome} {fmt(meta!.valor, casas)} {unidade}</text>
              </>
            )}
            {pontos.map((q, i) => q.bruto != null && <circle key={i} cx={x(q.data)} cy={y(q.bruto)} r={pontos.length > 60 ? 2 : 3} className="bruto" />)}
            {pontos.length > 1 && <path d={linha} className="serie" />}
            {p && <line x1={x(p.data)} x2={x(p.data)} y1={M.topo} y2={M.topo + H} className="mira" />}
            <circle cx={x((p ?? ultimo).data)} cy={y((p ?? ultimo).valor)} r={4.5} className="ponta" />
          </svg>
        )}
        {p && largura > 0 && (
          <div className="grafico-dica" style={{ left: Math.min(Math.max(x(p.data), 74), largura - 74) }}>
            <strong>{fmt(p.valor, casas)} {unidade}</strong>
            <small>{temBruto ? nomeLinha.toLowerCase() : diaMesAno(p.data)}</small>
            {p.bruto != null && <small>{fmt(p.bruto, casas)} {unidade} no dia</small>}
            {temBruto && <small>{diaMesAno(p.data)}</small>}
          </div>
        )}
      </div>
      <details>
        <summary>Ver em tabela</summary>
        <table className="tabela">
          <thead><tr><th>Data</th>{temBruto && <th>{nomeBruto}</th>}<th>{nomeLinha}</th></tr></thead>
          <tbody>
            {[...pontos].reverse().map((q, i) => (
              <tr key={i}><td>{diaMesAno(q.data)}</td>{temBruto && <td>{q.bruto != null ? `${fmt(q.bruto, casas)} ${unidade}` : '–'}</td>}<td>{fmt(q.valor, casas)} {unidade}</td></tr>
            ))}
            {meta && <tr><td>{meta.nome}</td>{temBruto && <td />}<td>{fmt(meta.valor, casas)} {unidade}</td></tr>}
          </tbody>
        </table>
      </details>
    </div>
  )
}
