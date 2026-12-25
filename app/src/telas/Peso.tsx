import { useEffect, useMemo, useState } from 'react'
import type { Contexto } from '../App'
import { supabase } from '../supabase'
import { carregarMetasVigentes, erroTexto, fmt, hojeISO, lerNumero, salvarMeta, somarDias, type Meta, type Pessoa } from '../dados'
import {
  avaliarRitmo, CAMPOS_CORPO, carregarMedidas, carregarResumo, metaComKcal, metaRefeita, ritmo, salvarMedida, semanasAteMeta, tendencia, tirarCampos,
  type CampoMedida, type Medida, type NovaMeta, type Resumo,
} from '../peso'
import { comCopia } from '../local'
import { inicioSemana, rotuloDia, rotuloSemana } from '../semana'
import { useHoje } from '../uso'
import { EscolherPessoa, Segmentos, Vazio } from './Comuns'
import Folha from './Folha'
import Grafico from './Grafico'

export type PartePeso = 'peso' | 'medidas' | 'semana'
const PERIODOS = [{ dias: 30, nome: '30 dias' }, { dias: 90, nome: '3 meses' }, { dias: 180, nome: '6 meses' }, { dias: 0, nome: 'Tudo' }]
const sinal = (n: number, casas = 1) => `${n >= 0 ? '+' : '−'}${fmt(Math.abs(n), casas)}`
const kg = (n: number) => `${n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`

export default function Peso({ ctx, parteInicial = 'peso', versao }: { ctx: Contexto; parteInicial?: PartePeso; versao: number }) {
  const hoje = useHoje()
  const [parte, setParte] = useState<PartePeso>(parteInicial)
  const [sel, setSel] = useState(ctx.eu?.id ?? ctx.pessoas[0]?.id)
  const [medidas, setMedidas] = useState<Medida[] | null>(null)
  const [meta, setMeta] = useState<Meta | undefined>(undefined)
  const [erro, setErro] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const pessoa = ctx.pessoas.find((p) => p.id === sel)

  useEffect(() => {
    if (!sel) return
    let vivo = true
    comCopia('peso.' + sel, () => Promise.all([carregarMedidas(sel), carregarMetasVigentes([sel])]))
      .then(([ms, mt]) => {
        if (!vivo) return
        setMedidas(ms)
        setMeta(mt[sel])
        setErro(null)
      })
      .catch((e) => vivo && setErro(erroTexto(e)))
    return () => { vivo = false }
  }, [sel, tick, versao])

  if (!pessoa || !sel) return null
  const mudou = () => { setTick((t) => t + 1); ctx.dadosMudaram() }

  return (
    <div className="tela">
      <h1>Peso</h1>
      <EscolherPessoa pessoas={ctx.pessoas} sel={sel} onSel={(id) => { setSel(id); setMedidas(null) }} />
      <Segmentos partes={[{ id: 'peso', nome: 'Peso' }, { id: 'medidas', nome: 'Medidas' }, { id: 'semana', nome: 'Semana' }]} sel={parte} onSel={setParte} />
      {erro && <p className="erro">{erro}</p>}
      {!medidas && !erro && <p className="dica">Carregando…</p>}
      {medidas && parte === 'peso' && <PartePesagem key={sel} ctx={ctx} pessoa={pessoa} medidas={medidas} meta={meta} hoje={hoje} onMudou={mudou} />}
      {medidas && parte === 'medidas' && <ParteMedidas key={sel} pessoa={pessoa} medidas={medidas} hoje={hoje} onMudou={mudou} />}
      {parte === 'semana' && <ParteSemana key={sel} pessoa={pessoa} meta={meta} hoje={hoje} versao={tick + versao} />}
    </div>
  )
}

/** Balança do dia: já vem com o último peso, é só acertar os décimos. Usada também em Hoje. */
export function PesagemRapida({ pessoa, ultimo, data, onSalvo, compacta }: {
  pessoa: Pessoa; ultimo: number | null; data: string; onSalvo: (peso: number) => void; compacta?: boolean
}) {
  const [valor, setValor] = useState(ultimo ? fmt(ultimo, 1) : '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const passo = (d: number) => setValor((v) => fmt(Math.round((lerNumero(v) + d) * 10) / 10, 1))

  async function salvar() {
    const p = lerNumero(valor)
    if (p < 30 || p > 350) return setErro('Informe um peso entre 30 e 350 kg.')
    // Dedo errado muda a média da semana inteira: confere quando o salto é grande.
    if (ultimo && Math.abs(p - ultimo) > Math.max(3, ultimo * 0.03) && !confirm(`${fmt(p, 1)} kg está ${fmt(Math.abs(p - ultimo), 1)} kg ${p > ultimo ? 'acima' : 'abaixo'} da última pesagem. Está certo?`)) return
    setSalvando(true)
    setErro(null)
    try {
      await salvarMedida(pessoa.id, data, { peso_kg: Math.round(p * 100) / 100 })
      onSalvo(p)
    } catch (e) {
      setErro(erroTexto(e))
    }
    setSalvando(false)
  }

  return (
    <form className={'balanca' + (compacta ? ' compacta' : '')} onSubmit={(e) => { e.preventDefault(); salvar() }}>
      <div className="balanca-linha">
        <button type="button" aria-label="Menos 0,1 kg" onClick={() => passo(-0.1)}>−</button>
        <span className="balanca-valor"><input inputMode="decimal" aria-label="Peso em kg" value={valor} placeholder="0,0" onFocus={(e) => e.target.select()} onChange={(e) => setValor(e.target.value)} /><small>kg</small></span>
        <button type="button" aria-label="Mais 0,1 kg" onClick={() => passo(0.1)}>+</button>
      </div>
      {erro && <p className="erro">{erro}</p>}
      <button className="primario" disabled={salvando || !lerNumero(valor)}>{salvando ? 'Salvando…' : 'Salvar peso'}</button>
    </form>
  )
}

function PartePesagem({ ctx, pessoa, medidas, meta, hoje, onMudou }: { ctx: Contexto; pessoa: Pessoa; medidas: Medida[]; meta: Meta | undefined; hoje: string; onMudou: () => void }) {
  const [periodo, setPeriodo] = useState(90)
  const [editando, setEditando] = useState<{ data: string; peso: number | null } | null>(null)
  const [refazer, setRefazer] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const pontos = useMemo(() => tendencia(medidas), [medidas])
  const doPeriodo = useMemo(() => (periodo ? pontos.filter((p) => p.data > somarDias(hoje, -periodo)) : pontos), [pontos, periodo, hoje])
  const pesagens = medidas.filter((m) => m.peso_kg != null)
  const deHoje = pesagens.find((m) => m.data === hoje)
  const ultimo = pontos[pontos.length - 1]
  const r = ritmo(medidas, hoje)
  const alvo = pessoa.peso_meta_kg != null ? Number(pessoa.peso_meta_kg) : null

  return (
    <>
      <section className="cartao">
        <h2>{deHoje && !refazer ? 'Peso de hoje' : 'Pesar agora'}</h2>
        {deHoje && !refazer ? (
          <div className="balanca-feita">
            <strong>{kg(deHoje.peso_kg!)}</strong>
            <button type="button" className="link" onClick={() => setRefazer(true)}>Corrigir</button>
          </div>
        ) : (
          <>
            <PesagemRapida pessoa={pessoa} ultimo={ultimo?.bruto ?? null} data={hoje} onSalvo={() => { setRefazer(false); onMudou() }} />
            <p className="dica">De manhã, em jejum e depois do banheiro, 2 a 3 vezes por semana.</p>
          </>
        )}
        <button type="button" className="link" onClick={() => setEditando({ data: somarDias(hoje, -1), peso: null })}>Anotar peso de outro dia</button>
      </section>

      {ultimo && (
        <section className="cartao">
          <div className="numeros">
            <span><small>Média 7 dias</small><strong>{fmt(ultimo.valor, 1)}</strong>kg</span>
            <span><small>Ritmo</small><strong>{r ? sinal(r.kgSemana, 2) : '–'}</strong>kg/semana</span>
            <span><small>{alvo ? 'Falta' : 'Desde o início'}</small><strong>{alvo ? fmt(Math.abs(alvo - ultimo.valor), 1) : sinal(ultimo.valor - pontos[0].valor)}</strong>kg</span>
          </div>
          <div className="chips" role="group" aria-label="Período">
            {PERIODOS.map((p) => <button key={p.dias} type="button" className={periodo === p.dias ? 'ativa' : ''} onClick={() => setPeriodo(p.dias)}>{p.nome}</button>)}
          </div>
          {doPeriodo.length > 0
            ? <Grafico pontos={doPeriodo} unidade="kg" nomeLinha="Média de 7 dias" nomeBruto="Pesagem" meta={alvo ? { valor: alvo, nome: 'Meta' } : null} descricao={`Peso de ${pessoa.nome}`} />
            : <p className="dica">Nenhuma pesagem neste período.</p>}
          {doPeriodo.length < 4 && doPeriodo.length > 0 && <p className="dica">Com 4 pesagens em 10 dias ou mais, o app calcula o ritmo e diz se a meta de comida está certa.</p>}
        </section>
      )}

      {meta && ultimo && <Conselho pessoa={pessoa} medidas={medidas} meta={meta} hoje={hoje} onErro={setErro} onAplicar={async (nova, texto) => {
        await salvarMeta(pessoa.id, nova, meta)
        setMsg(texto)
        onMudou()
      }} />}
      {msg && <p className="ok">{msg}</p>}
      {erro && <p className="erro">{erro}</p>}

      <PesoDesejado ctx={ctx} pessoa={pessoa} atual={ultimo?.valor ?? null} kgSemana={r?.kgSemana ?? null} />

      {pesagens.length > 0 && (
        <details className="acordeao cartao-acordeao">
          <summary>Pesagens<small>{pesagens.length}</small></summary>
          <ul className="ingredientes corpo">
            {[...pesagens].reverse().slice(0, 60).map((m) => (
              <li key={m.id}><span>{rotuloDia(m.data)}{m.data.slice(0, 4) !== hoje.slice(0, 4) ? `/${m.data.slice(0, 4)}` : ''}</span>
                <span>{kg(m.peso_kg!)} <button type="button" className="link inline" onClick={() => setEditando({ data: m.data, peso: m.peso_kg })}>editar</button></span></li>
            ))}
          </ul>
        </details>
      )}

      {editando && (
        <Folha titulo={editando.peso ? 'Editar pesagem' : 'Peso de outro dia'} acao="Fechar" onFechar={() => setEditando(null)}>
          <label>Dia<input type="date" value={editando.data} max={hoje} disabled={!!editando.peso} onChange={(e) => e.target.value && setEditando({ ...editando, data: e.target.value })} /></label>
          <PesagemRapida pessoa={pessoa} ultimo={editando.peso ?? ultimo?.bruto ?? null} data={editando.data} onSalvo={() => { setEditando(null); onMudou() }} />
          {editando.peso && <button type="button" className="link perigo" onClick={async () => {
            const m = pesagens.find((x) => x.data === editando.data)
            if (!m || !confirm(`Apagar o peso de ${rotuloDia(m.data)}?`)) return
            try {
              await tirarCampos(m, ['peso_kg'])
              setEditando(null)
              onMudou()
            } catch (e) { setErro(erroTexto(e)) }
          }}>Apagar pesagem</button>}
        </Folha>
      )}
    </>
  )
}

/** O que a balança diz da meta: refazer a conta, manter ou mexer de 100 a 150 kcal. */
export function Conselho({ pessoa, medidas, meta, hoje, onAplicar, onErro }: {
  pessoa: Pessoa; medidas: Medida[]; meta: Meta; hoje: string
  onAplicar: (nova: NovaMeta, texto: string) => Promise<void>; onErro: (e: string | null) => void
}) {
  const [ocupado, setOcupado] = useState(false)
  const refeita = metaRefeita(pessoa, medidas, meta)
  const pontos = tendencia(medidas)
  const r = ritmo(medidas, hoje)
  const peso = pontos[pontos.length - 1]?.valor

  async function aplicar(nova: NovaMeta, texto: string) {
    setOcupado(true)
    onErro(null)
    try {
      await onAplicar(nova, texto)
    } catch (e) {
      onErro(erroTexto(e))
    }
    setOcupado(false)
  }

  if (refeita) {
    const { nova, motivo } = refeita
    return (
      <section className="cartao conselho">
        <h2>A meta de comida ficou desatualizada</h2>
        <p>
          {motivo === 'peso' ? 'O peso mudou bastante desde que a meta foi feita.' : 'O cadastro de hoje dá outra conta: o nível de atividade ou o objetivo mudou depois da meta.'}{' '}
          A meta passa de {fmt(meta.kcal)} para <strong>{fmt(nova.kcal)} kcal</strong> por dia, com proteína {fmt(nova.proteinaG)} g, carboidrato {fmt(nova.carboidratoG)} g e gordura {fmt(nova.gorduraG)} g.
        </p>
        <button type="button" className="primario" disabled={ocupado} onClick={() => aplicar(nova, `Meta de ${pessoa.nome} atualizada para ${fmt(nova.kcal)} kcal. Ajuste a dieta em Dieta › Dietas.`)}>Atualizar meta</button>
      </section>
    )
  }
  if (!r || !peso) return null
  const a = avaliarRitmo(r, meta, peso, hoje)
  if (!a) return null
  const pct = (r.kgSemana / peso) * 100
  const base = `${sinal(r.kgSemana, 2)} kg por semana (${sinal(pct, 1)}%), contra ${sinal(a.esperado, 2)} kg esperado pela meta de ${fmt(meta.kcal)} kcal.`
  return (
    <section className={'cartao conselho ' + a.situacao}>
      <h2>{a.situacao === 'no_ritmo' ? 'No ritmo certo' : a.situacao === 'acima' ? 'Acima do esperado' : 'Abaixo do esperado'}</h2>
      <p>{base}</p>
      {a.situacao === 'no_ritmo' && <p className="dica">Continue com a mesma meta.</p>}
      {a.motivoSemAjuste === 'recente' && <p className="dica">A meta tem menos de 2 semanas. Espere completar antes de mexer: no começo, água e sal pesam mais que gordura.</p>}
      {a.motivoSemAjuste === 'limite' && <p className="dica">A comida já está no limite seguro. Melhor somar movimento (uma caminhada ou mais um treino) do que cortar mais.</p>}
      {a.novaKcal && (
        <>
          <p>Antes de mexer, confira se os dias estão sendo registrados inteiros. Se estão, passe a meta para <strong>{fmt(a.novaKcal)} kcal</strong> ({sinal(a.novaKcal - meta.kcal, 0)} kcal por dia) e olhe de novo em 2 semanas.</p>
          <button type="button" className="primario" disabled={ocupado} onClick={() => aplicar(metaComKcal(meta, a.novaKcal!), `Meta de ${pessoa.nome} ajustada para ${fmt(a.novaKcal)} kcal.`)}>Ajustar meta</button>
        </>
      )}
    </section>
  )
}

function PesoDesejado({ ctx, pessoa, atual, kgSemana }: { ctx: Contexto; pessoa: Pessoa; atual: number | null; kgSemana: number | null }) {
  const alvo = pessoa.peso_meta_kg != null ? Number(pessoa.peso_meta_kg) : null
  const [valor, setValor] = useState(alvo ? fmt(alvo, 1) : '')
  const [erro, setErro] = useState<string | null>(null)
  const [aberto, setAberto] = useState(false)
  const semanas = alvo && atual && kgSemana != null ? semanasAteMeta(atual, alvo, kgSemana) : null
  const minimoSaudavel = pessoa.altura_cm ? 18.5 * (Number(pessoa.altura_cm) / 100) ** 2 : null

  async function salvar(v: number | null) {
    if (v != null && (v < 30 || v > 350)) return setErro('Informe um peso entre 30 e 350 kg.')
    if (v != null && minimoSaudavel && v < minimoSaudavel) return setErro(`Para ${fmt(pessoa.altura_cm)} cm, menos de ${fmt(minimoSaudavel, 1)} kg é baixo peso (IMC abaixo de 18,5). Converse com um médico ou nutricionista antes de buscar isso.`)
    const { error } = await supabase.from('pessoa').update({ peso_meta_kg: v }).eq('id', pessoa.id)
    if (error) return setErro(erroTexto(error))
    setErro(null)
    setAberto(false)
    await ctx.recarregarPessoas()
  }

  return (
    <section className="cartao">
      <div className="refeicao-topo"><h2>Peso desejado</h2>{alvo && !aberto && <strong className="kcal">{kg(alvo)}</strong>}</div>
      {alvo && atual && !aberto && (
        <p className="dica">
          {semanas === 0 ? 'Você chegou.' : semanas ? `No ritmo de agora, chega por volta de ${dataEm(semanas)} (${semanas} ${semanas === 1 ? 'semana' : 'semanas'}).` : `Faltam ${fmt(Math.abs(alvo - atual), 1)} kg.`}
        </p>
      )}
      {!alvo && !aberto && <p className="dica">Sem peso desejado. Com ele, o gráfico mostra a linha da meta e a previsão de chegada.</p>}
      {aberto ? (
        <>
          <label>Quero chegar em<span className="com-unidade"><input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />kg</span></label>
          {erro && <p className="erro">{erro}</p>}
          <div className="linha">
            <button type="button" className="primario" onClick={() => salvar(lerNumero(valor))}>Salvar</button>
          </div>
          {alvo && <button type="button" className="link perigo" onClick={() => salvar(null)}>Tirar</button>}
        </>
      ) : <button type="button" className="link" onClick={() => setAberto(true)}>{alvo ? 'Mudar' : 'Definir'}</button>}
    </section>
  )
}

const dataEm = (semanas: number) => new Date(somarDias(hojeISO(), semanas * 7) + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })

function ParteMedidas({ pessoa, medidas, hoje, onMudou }: { pessoa: Pessoa; medidas: Medida[]; hoje: string; onMudou: () => void }) {
  const com = (c: CampoMedida) => medidas.filter((m) => m[c] != null)
  const disponiveis = CAMPOS_CORPO.filter((c) => com(c.campo).length)
  const [ver, setVer] = useState<CampoMedida>(disponiveis[0]?.campo ?? 'cintura_cm')
  const [form, setForm] = useState(false)
  const campo = CAMPOS_CORPO.find((c) => c.campo === ver)!
  const serie = com(ver).map((m) => ({ data: m.data, valor: m[ver]! }))
  const cintura = com('cintura_cm').at(-1)
  const razao = cintura && pessoa.altura_cm ? cintura.cintura_cm! / Number(pessoa.altura_cm) : null

  return (
    <>
      {!disponiveis.length && !form && (
        <Vazio icone="regua" titulo="Nenhuma medida ainda" texto="A fita mostra o que a balança esconde: dá para perder gordura e ganhar músculo com o mesmo peso. Meça a cada 2 semanas.">
          <button type="button" className="primario" onClick={() => setForm(true)}>Anotar medidas</button>
        </Vazio>
      )}
      {disponiveis.length > 0 && (
        <>
          <section className="cartao">
            <table className="tabela">
              <thead><tr><th>Medida</th><th>Atual</th><th>Desde o início</th></tr></thead>
              <tbody>
                {disponiveis.map((c) => {
                  const l = com(c.campo)
                  const u = l[l.length - 1]
                  return (
                    <tr key={c.campo}>
                      <td>{c.nome}<small className="bloco">{rotuloDia(u.data)}</small></td>
                      <td>{fmt(u[c.campo], 1)} {c.unidade}</td>
                      <td>{l.length > 1 ? `${sinal(u[c.campo]! - l[0][c.campo]!)} ${c.unidade}` : '–'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {razao && <p className="dica">Cintura ÷ altura: {fmt(razao, 2)}. Abaixo de 0,5 é a referência de menor risco para o coração.</p>}
          </section>
          <button type="button" className="primario" onClick={() => setForm(true)}>Anotar medidas de hoje</button>
          <section className="cartao">
            <div className="chips" role="group" aria-label="Medida">
              {disponiveis.map((c) => <button key={c.campo} type="button" className={ver === c.campo ? 'ativa' : ''} onClick={() => setVer(c.campo)}>{c.nome}</button>)}
            </div>
            <Grafico pontos={serie} unidade={campo.unidade} nomeLinha={campo.nome} descricao={`${campo.nome} de ${pessoa.nome}`} />
          </section>
        </>
      )}
      {form && <FormMedidas pessoa={pessoa} medidas={medidas} hoje={hoje} onFim={(s) => { setForm(false); if (s) onMudou() }} />}
    </>
  )
}

function FormMedidas({ pessoa, medidas, hoje, onFim }: { pessoa: Pessoa; medidas: Medida[]; hoje: string; onFim: (salvou: boolean) => void }) {
  const [data, setData] = useState(hoje)
  const doDia = medidas.find((m) => m.data === data)
  const [v, setV] = useState<Partial<Record<CampoMedida, string>>>({})
  const [erro, setErro] = useState<string | null>(null)
  const ultima = (c: CampoMedida) => [...medidas].reverse().find((m) => m[c] != null)?.[c]

  async function salvar() {
    const valores: Partial<Record<CampoMedida, number>> = {}
    for (const c of CAMPOS_CORPO) {
      const s = v[c.campo]
      if (!s?.trim()) continue
      const n = lerNumero(s)
      if (n < c.min || n > c.max) return setErro(`${c.nome}: informe entre ${c.min} e ${c.max} ${c.unidade}.`)
      valores[c.campo] = Math.round(n * 10) / 10
    }
    if (!Object.keys(valores).length) return setErro('Preencha pelo menos uma medida.')
    try {
      await salvarMedida(pessoa.id, data, valores)
      onFim(true)
    } catch (e) {
      setErro(erroTexto(e))
    }
  }

  return (
    <Folha titulo="Anotar medidas" acao="Fechar" onFechar={() => onFim(false)}>
      <label>Dia<input type="date" value={data} max={hoje} onChange={(e) => e.target.value && setData(e.target.value)} /></label>
      {CAMPOS_CORPO.map((c) => (
        <label key={c.campo}>
          {c.nome} ({c.unidade})
          <input inputMode="decimal" value={v[c.campo] ?? (doDia?.[c.campo] != null ? fmt(doDia[c.campo], 1) : '')} placeholder={ultima(c.campo) ? `última: ${fmt(ultima(c.campo), 1)}` : ''} onChange={(e) => setV({ ...v, [c.campo]: e.target.value })} />
          <small>{c.dica}</small>
        </label>
      ))}
      {erro && <p className="erro">{erro}</p>}
      <button type="button" className="primario" onClick={salvar}>Salvar medidas</button>
    </Folha>
  )
}

function ParteSemana({ pessoa, meta, hoje, versao }: { pessoa: Pessoa; meta: Meta | undefined; hoje: string; versao: number }) {
  const [de, setDe] = useState(inicioSemana(hoje))
  const [r, setR] = useState<Resumo | null>(null)
  const [fechados, setFechados] = useState<Resumo | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const ate = somarDias(de, 6)
  const atual = de === inicioSemana(hoje)

  useEffect(() => {
    let vivo = true
    // O conselho olha só os dias já fechados: às 10 da manhã, faltar proteína é normal.
    Promise.all([carregarResumo(pessoa.id, de, ate), atual && de < hoje ? carregarResumo(pessoa.id, de, somarDias(hoje, -1)) : null])
      .then(([x, y]) => { if (vivo) { setR(x); setFechados(atual ? y : x); setErro(null) } })
      .catch((e) => vivo && setErro(erroTexto(e)))
    return () => { vivo = false }
  }, [pessoa.id, de, ate, versao, atual, hoje])

  const dias = atual ? Math.min(7, Math.round((Date.parse(hoje) - Date.parse(de)) / 86400000) + 1) : 7
  const difPeso = r?.peso_medio != null && r.peso_medio_anterior != null ? r.peso_medio - r.peso_medio_anterior : null
  const linhas = r ? [
    { nome: 'Dias registrados', valor: `${r.dias_registrados} de ${dias}`, bom: r.dias_registrados >= dias - 1 },
    { nome: 'Dias na meta de kcal', valor: `${r.dias_na_meta} de ${dias}`, bom: r.dias_na_meta >= Math.ceil(dias * 0.7) },
    { nome: 'Calorias por dia', valor: r.kcal_media ? `${fmt(r.kcal_media)} de ${fmt(r.kcal_meta_media)} kcal` : '–', bom: !!r.kcal_media && !!r.kcal_meta_media && Math.abs(r.kcal_media / r.kcal_meta_media - 1) <= 0.1 },
    { nome: 'Proteína por dia', valor: r.proteina_media ? `${fmt(r.proteina_media)} de ${fmt(r.proteina_meta)} g` : '–', bom: !!r.proteina_media && !!r.proteina_meta && r.proteina_media >= r.proteina_meta * 0.9 },
    { nome: 'Treinos', valor: `${r.treinos_feitos}${r.treinos_previstos ? ` de ${r.treinos_previstos}` : ''} · ${fmt(r.minutos_treino)} min`, bom: r.treinos_feitos > 0 && r.treinos_feitos >= r.treinos_previstos },
    { nome: 'Água por dia', valor: r.agua_media_ml ? `${fmt(r.agua_media_ml)}${meta?.agua_ml ? ` de ${fmt(meta.agua_ml)}` : ''} mL` : '–', bom: !!r.agua_media_ml && !!meta?.agua_ml && r.agua_media_ml >= Number(meta.agua_ml) * 0.9 },
    { nome: 'Peso médio', valor: r.peso_medio ? `${kg(r.peso_medio)}${difPeso != null ? ` (${sinal(difPeso)} kg)` : ''}` : '–', bom: r.pesagens >= 2 },
  ] : []

  return (
    <>
      <div className="cabecalho-data">
        <button type="button" onClick={() => setDe(somarDias(de, -7))} aria-label="Semana anterior">‹</button>
        <strong className="periodo">{rotuloSemana(de, ate)}</strong>
        <button type="button" disabled={atual} onClick={() => setDe(somarDias(de, 7))} aria-label="Próxima semana">›</button>
      </div>
      {erro && <p className="erro">{erro}</p>}
      {r && (
        <section className="cartao">
          <h2>{atual ? 'Semana até agora' : 'Resumo da semana'}</h2>
          <ul className="relatorio">
            {linhas.map((l) => <li key={l.nome} className={l.bom ? 'bom' : ''}><span>{l.nome}</span><strong>{l.valor}{l.bom && <span className="so-leitor"> (no alvo)</span>}</strong></li>)}
          </ul>
          <p className="dica">{proximoPasso(fechados, atual ? dias - 1 : 7)}</p>
        </section>
      )}
    </>
  )
}

/** Uma coisa só para melhorar, na ordem em que faz mais diferença. */
export function proximoPasso(r: Resumo | null, dias: number): string {
  if (!r || dias < 2) return 'A semana está começando. Registre as refeições e marque o treino: o conselho aparece com 2 dias fechados.'
  if (r.dias_registrados < Math.ceil(dias * 0.7)) return 'Comece por registrar todos os dias: sem isso, os outros números enganam.'
  if (r.pesagens < 2 && dias >= 5) return 'Pese pelo menos 2 vezes na semana para a média valer.'
  if (r.proteina_media && r.proteina_meta && r.proteina_media < r.proteina_meta * 0.85) return `Suba a proteína: faltaram ${fmt(r.proteina_meta - r.proteina_media)} g por dia. Um pouco mais de frango, ovo, peixe, iogurte ou feijão em cada refeição resolve.`
  if (r.kcal_media && r.kcal_meta_media && r.kcal_media > r.kcal_meta_media * 1.1) return `Passou ${fmt(r.kcal_media - r.kcal_meta_media)} kcal por dia em média. Olhe o que entrou como "a mais".`
  if (r.kcal_media && r.kcal_meta_media && r.kcal_media < r.kcal_meta_media * 0.9) return `Ficou ${fmt(r.kcal_meta_media - r.kcal_media)} kcal por dia abaixo da meta. Comer de menos também atrapalha o treino e a massa magra.`
  if (r.treinos_previstos && r.treinos_feitos < r.treinos_previstos && dias === 7) return `Faltaram ${r.treinos_previstos - r.treinos_feitos} treinos. Se virar rotina, diminua os dias na ficha: 3 feitos valem mais que 5 no papel.`
  return 'Tudo no lugar. Repita a semana.'
}
