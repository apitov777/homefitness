import { useEffect, useMemo, useState } from 'react'
import type { Contexto } from '../App'
import { supabase } from '../supabase'
import {
  buscarAlimentos, carregarAlimentos, carregarComposicao, carregarDietas, carregarMetasVigentes, carregarPlanos, DIAS_SEMANA,
  descreverDias, erroTexto, fmt, lerNumero, nomeTipo, salvarPlanoRefeicao, somarItens, TIPOS_REFEICAO,
  type AlimentoResumo, type Composicao, type Dieta, type Meta, type Pessoa, type PlanoRefeicao, type TipoRefeicao,
} from '../dados'
import { porcaoDe } from '../semana'
import Dietas from './Dietas'
import FavoritasSemana from './FavoritasSemana'
import Semana from './Semana'
import MontarDieta from './MontarDieta'
import { EscolherPessoa, Segmentos } from './Comuns'

interface ItemEditado { alimento: AlimentoResumo | { id: string; nome: string }; gramas: string }

const num = lerNumero

function EditorRefeicao({ pessoa, original, onFim }: { pessoa: Pessoa; original: PlanoRefeicao | null; onFim: (salvou: boolean) => void }) {
  const [tipo, setTipo] = useState<TipoRefeicao>(original?.tipo ?? 'almoco')
  const [nome, setNome] = useState(original?.nome ?? '')
  const [hora, setHora] = useState(original?.hora.slice(0, 5) ?? '12:00')
  const [dias, setDias] = useState<number[]>(original?.dias ?? [0, 1, 2, 3, 4, 5, 6])
  const [avisar, setAvisar] = useState(original?.avisar ?? true)
  const [itens, setItens] = useState<ItemEditado[]>(
    original?.plano_item.map((i) => ({ alimento: i.alimento, gramas: String(i.quantidade_g) })) ?? [],
  )
  const [termo, setTermo] = useState('')
  const [alimentos, setAlimentos] = useState<AlimentoResumo[]>([])
  const [comp, setComp] = useState<Map<string, Composicao>>(new Map())
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    carregarAlimentos().then(setAlimentos).catch((e) => setErro(erroTexto(e)))
  }, [])
  useEffect(() => {
    carregarComposicao(itens.map((i) => i.alimento.id)).then(setComp).catch((e) => setErro(erroTexto(e)))
  }, [itens.length])

  const resultados = useMemo(() => buscarAlimentos(alimentos, termo), [alimentos, termo])
  const tot = somarItens(itens.map((i) => ({ alimento: i.alimento, quantidade_g: num(i.gramas) })), comp)

  async function salvar() {
    setErro(null)
    if (!dias.length) return setErro('Escolha pelo menos um dia da semana.')
    if (!hora) return setErro('Informe o horário.')
    setSalvando(true)
    try {
      // Refeição de uma dieta: aqui só a opção A muda; a dieta, o alvo e as outras opções seguem como estão.
      await salvarPlanoRefeicao({
        id: original?.id ?? null, pessoa_id: pessoa.id, tipo, nome, hora, dias, avisar,
        itens: itens.map((i) => ({ alimento_id: i.alimento.id, quantidade_g: num(i.gramas) })),
        dieta_id: original?.dieta_id ?? null, kcal_alvo: original?.kcal_alvo ?? null,
        opcoes: (original?.plano_opcao ?? []).map((o) => ({ nome: o.nome, itens: o.plano_opcao_item.map((i) => ({ alimento_id: i.alimento.id, quantidade_g: i.quantidade_g })) })),
      })
      onFim(true)
    } catch (e) {
      setErro(erroTexto(e))
    } finally {
      setSalvando(false)
    }
  }

  return (
    <section className="cartao editor">
      <h2>{original ? 'Editar refeição' : 'Nova refeição'} de {pessoa.nome}</h2>
      {original?.dieta_id && (
        <p className="dica">Esta refeição faz parte de uma dieta: aqui você muda a opção A. Os dias, o alvo e as opções B e C ficam em Dietas.</p>
      )}
      <div className="linha">
        <label>
          Refeição
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoRefeicao)}>
            {TIPOS_REFEICAO.map((t) => <option key={t.valor} value={t.valor}>{t.nome}</option>)}
          </select>
        </label>
        <label>Horário<input type="time" value={hora} onChange={(e) => setHora(e.target.value)} /></label>
      </div>
      <label>Nome (opcional)<input value={nome} placeholder="ex.: pós-treino com whey" onChange={(e) => setNome(e.target.value)} /></label>
      <fieldset className="quem">
        <legend>Dias</legend>
        <div className="dias">
          {DIAS_SEMANA.map((d, i) => (
            <button
              key={d}
              type="button"
              className={dias.includes(i) ? 'ativa' : ''}
              onClick={() => setDias((xs) => (xs.includes(i) ? xs.filter((x) => x !== i) : [...xs, i]))}
            >
              {d}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} />
        Avisar no horário
      </label>

      <h2>Alimentos</h2>
      <FavoritasSemana
        pessoas={[pessoa]}
        tipo={tipo}
        onEscolher={(r) => setItens((xs) => [...xs, { alimento: { id: r.alimento_id, nome: r.nome }, gramas: String(porcaoDe(r)) }])}
      />
      {itens.map((it, idx) => {
        const c = comp.get(it.alimento.id)
        return (
          <div key={idx} className="item-plano">
            <span className="nome">{it.alimento.nome}</span>
            <span className="com-unidade">
              <input
                inputMode="decimal"
                aria-label={`Gramas de ${it.alimento.nome}`}
                value={it.gramas}
                onChange={(e) => setItens((xs) => xs.map((x, i) => (i === idx ? { ...x, gramas: e.target.value } : x)))}
              />
              g
            </span>
            <small>{fmt(((c?.energia ?? 0) * num(it.gramas)) / 100)} kcal</small>
            <button className="apagar" onClick={() => setItens((xs) => xs.filter((_, i) => i !== idx))} aria-label="Remover">×</button>
          </div>
        )
      })}
      <input className="busca" type="search" placeholder="Adicionar outro alimento: arroz, ovo, frango…" value={termo} onChange={(e) => setTermo(e.target.value)} />
      {termo && (
        <ul className="resultados">
          {resultados.map((a) => (
            <li key={a.id}>
              <button onClick={() => { setTermo(''); setItens((xs) => [...xs, { alimento: a, gramas: '100' }]) }}>
                {a.nome}
                <small>{a.familia_id ? `${a.fonte} · da família` : a.categoria}</small>
              </button>
            </li>
          ))}
          {!resultados.length && <li className="dica">Nada encontrado. Cadastre pelo rótulo em Perfil.</li>}
        </ul>
      )}
      {itens.length > 0 && (
        <p className="total-plano">
          <strong>{fmt(tot.energia)} kcal</strong> · proteína {fmt(tot.proteina, 1)} g · carboidrato {fmt(tot.carboidrato, 1)} g ·
          gordura {fmt(tot.gordura, 1)} g
        </p>
      )}
      {erro && <p className="erro">{erro}</p>}
      <div className="linha">
        <button onClick={() => onFim(false)}>Cancelar</button>
        <button className="primario" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar refeição'}</button>
      </div>
    </section>
  )
}

/** As refeições de sempre: horários e gramas que valem para os dias da semana marcados. */
function Refeicoes({ ctx, sel }: { ctx: Contexto; sel: string | undefined }) {
  const [dia, setDia] = useState(new Date().getDay())
  const [planos, setPlanos] = useState<PlanoRefeicao[]>([])
  const [comp, setComp] = useState<Map<string, Composicao>>(new Map())
  const [metas, setMetas] = useState<Record<string, Meta>>({})
  const [dietas, setDietas] = useState<Dieta[]>([])
  const [editando, setEditando] = useState<PlanoRefeicao | 'nova' | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const pessoa = ctx.pessoas.find((p) => p.id === sel)
  const outras = ctx.pessoas.filter((p) => p.id !== sel)

  useEffect(() => {
    if (!sel) return
    ;(async () => {
      try {
        const ps = await carregarPlanos([sel])
        const [c, m, ds] = await Promise.all([
          carregarComposicao([...new Set(ps.flatMap((p) => p.plano_item.map((i) => i.alimento.id)))]),
          carregarMetasVigentes([sel]),
          carregarDietas([sel]),
        ])
        setPlanos(ps)
        setComp(c)
        setMetas(m)
        setDietas(ds)
      } catch (e) {
        setErro(erroTexto(e))
      }
    })()
  }, [sel, tick])

  const doDia = planos.filter((p) => p.dias.includes(dia))
  const tot = somarItens(doDia.flatMap((p) => p.plano_item), comp)
  const meta = sel ? metas[sel] : undefined

  async function apagar(p: PlanoRefeicao) {
    if (!confirm(`Tirar ${p.nome ?? nomeTipo(p.tipo)} das ${p.hora.slice(0, 5)} do plano?`)) return
    // Desativa em vez de apagar, para manter as marcações dos dias anteriores.
    const { error } = await supabase.from('plano_refeicao').update({ ativo: false }).eq('id', p.id)
    if (error) setErro(erroTexto(error))
    else setTick((t) => t + 1)
  }

  async function copiar(p: PlanoRefeicao, para: Pessoa) {
    setMsg(null)
    const { error } = await supabase.rpc('salvar_plano_refeicao', {
      p_id: null, p_pessoa: para.id, p_tipo: p.tipo, p_nome: p.nome, p_hora: p.hora.slice(0, 5), p_dias: p.dias,
      p_avisar: p.avisar, p_itens: p.plano_item.map((i) => ({ alimento_id: i.alimento.id, quantidade_g: i.quantidade_g })),
    })
    if (error) setErro(erroTexto(error))
    else setMsg(`Copiada para ${para.nome}. Ajuste as gramas no plano de ${para.nome}.`)
  }

  if (pessoa && editando) {
    return (
      <EditorRefeicao
        pessoa={pessoa}
        original={editando === 'nova' ? null : editando}
        onFim={(salvou) => { setEditando(null); if (salvou) setTick((t) => t + 1) }}
      />
    )
  }

  return (
    <>
      <p className="dica">
        O que você come em cada horário nos dias marcados. Na Semana dá para trocar uma refeição por uma receita só naquele dia.
      </p>
      <section className="cartao">
        <div className="dias">
          {DIAS_SEMANA.map((d, i) => (
            <button key={d} className={dia === i ? 'ativa' : ''} onClick={() => setDia(i)}>{d}</button>
          ))}
        </div>
        <p className="total-plano">
          {doDia.length} {doDia.length === 1 ? 'refeição' : 'refeições'} · <strong>{fmt(tot.energia)} kcal</strong>
          {meta && <> de {fmt(meta.kcal)} kcal da meta ({fmt(((tot.energia ?? 0) / meta.kcal) * 100)}%)</>}
        </p>
        <p className="dica">
          Proteína {fmt(tot.proteina)}{meta?.proteina_g ? ` de ${fmt(meta.proteina_g)}` : ''} g · carboidrato {fmt(tot.carboidrato)}
          {meta?.carboidrato_g ? ` de ${fmt(meta.carboidrato_g)}` : ''} g · gordura {fmt(tot.gordura)}{meta?.gordura_g ? ` de ${fmt(meta.gordura_g)}` : ''} g
        </p>
        {!meta && <p className="dica">Sem meta ainda: faça o cadastro em Perfil para comparar.</p>}
      </section>

      {erro && <p className="erro">{erro}</p>}
      {msg && <p className="ok">{msg}</p>}

      {planos.map((p) => {
        const t = somarItens(p.plano_item, comp)
        const fora = !p.dias.includes(dia)
        return (
          <section key={p.id} className={'cartao refeicao-plano' + (fora ? ' fora' : '')}>
            <div className="refeicao-topo">
              <span className="hora">{p.hora.slice(0, 5)}</span>
              <strong>{p.nome ?? nomeTipo(p.tipo)}</strong>
              {p.avisar && <span aria-label="com aviso" title="com aviso">🔔</span>}
              <span className="kcal">{fmt(t.energia)} kcal</span>
            </div>
            <small className="dica">
              {p.nome ? `${nomeTipo(p.tipo)} · ` : ''}{descreverDias(p.dias)}{fora ? ' · não neste dia' : ''}
              {p.dieta_id && <> · <span className="selo">dieta: {dietas.find((d) => d.id === p.dieta_id)?.nome ?? '…'}</span></>}
              {p.plano_opcao.length > 0 && <> <span className="selo neutro">{p.plano_opcao.length + 1} opções</span></>}
            </small>
            <ul className="itens">
              {p.plano_item.map((i) => (
                <li key={i.id}>{i.alimento.nome} · {fmt(i.quantidade_g)} g</li>
              ))}
            </ul>
            <small className="dica">Proteína {fmt(t.proteina, 1)} g · carboidrato {fmt(t.carboidrato, 1)} g · gordura {fmt(t.gordura, 1)} g</small>
            <div className="acoes">
              <button className="link" onClick={() => setEditando(p)}>Editar</button>
              {outras.map((o) => (
                <button key={o.id} className="link" onClick={() => copiar(p, o)}>Copiar para {o.nome}</button>
              ))}
              <button className="link perigo" onClick={() => apagar(p)}>Tirar do plano</button>
            </div>
          </section>
        )
      })}
      {!planos.length && <p className="dica">Nenhuma refeição no plano ainda. Monte o dia com os horários e as gramas de cada alimento.</p>}

      <button className="primario" onClick={() => setEditando('nova')}>＋ Adicionar refeição ao plano</button>
      <button type="button" className="link" onClick={() => ctx.irPara('alarmes')}>Alarmes das refeições</button>
    </>
  )
}

type Parte = 'dietas' | 'semana' | 'refeicoes'

const PARTES: { id: Parte; nome: string }[] = [
  { id: 'dietas', nome: 'Dietas' },
  { id: 'semana', nome: 'Semana' },
  { id: 'refeicoes', nome: 'Refeições' },
]

export default function Plano({ ctx }: { ctx: Contexto }) {
  const [parte, setParte] = useState<Parte>('dietas')
  const [sel, setSel] = useState(ctx.eu?.id ?? ctx.pessoas[0]?.id)
  const [montando, setMontando] = useState(false)
  const [versao, setVersao] = useState(0)

  if (montando && sel)
    return <div className="tela"><MontarDieta ctx={ctx} sel={sel} onFim={(salvou) => { setMontando(false); if (salvou) setVersao((v) => v + 1); window.scrollTo(0, 0) }} /></div>

  return (
    <div className="tela">
      <h1>Dieta</h1>
      <EscolherPessoa pessoas={ctx.pessoas} sel={sel} onSel={setSel} />
      <Segmentos partes={PARTES} sel={parte} onSel={setParte} />
      {parte === 'dietas' && sel && <Dietas key={versao} ctx={ctx} sel={sel} onMontar={() => setMontando(true)} />}
      {parte === 'semana' && sel && <Semana ctx={ctx} sel={sel} onIrPara={(p) => (p === 'treinos' ? ctx.irPara('treino') : setParte(p))} />}
      {parte === 'refeicoes' && <Refeicoes ctx={ctx} sel={sel} />}
    </div>
  )
}
