import { Fragment, useEffect, useMemo, useState } from 'react'
import type { Contexto } from '../App'
import { supabase } from '../supabase'
import {
  carregarComposicao, carregarDietas, carregarMetasVigentes, carregarPlanos, erroTexto, fmt, hojeISO, somarDias,
  TIPOS_REFEICAO,
  type Checagem, type Composicao, type Dieta, type Meta, type Pessoa, type PlanoRefeicao, type TipoRefeicao,
} from '../dados'
import { dietaDoDia } from '../dietas'
import { andamentoDia, ehAMais, feitasDoPlano } from '../hoje'
import { carregarAlarmes } from '../alarmes'
import { estadoAvisos, type EstadoAvisos } from '../avisos'
import { saudacao } from '../dia'
import { comCopia } from '../local'
import { useHoje } from '../uso'
import { idadeEm } from '../calc'
import { carregarDias, carregarMetasDia, carregarTreinos, diaDaSemana, type MetaDia, type Treino } from '../semana'
import ChecklistDia from './ChecklistDia'
import { Avatar } from './Familia'
import Icone from './Icones'
import CartaoInstalar from './Instalar'
import RegistroRapido from './RegistroRapido'

interface ItemDia {
  id: string
  quantidade_g: number
  medida_caseira: string | null
  alimento: { id: string; nome: string }
}

interface RefeicaoDia {
  id: string
  pessoa_id: string
  tipo: TipoRefeicao
  hora: string | null
  refeicao_grupo_id: string | null
  refeicao_grupo: { descricao: string | null } | null
  item_refeicao: ItemDia[]
}

interface Recomendacao {
  nutriente: { codigo: string; nome: string; unidade: string }
  sexo: string
  idade_min: number
  idade_max: number
  rda: number | null
  ai: number | null
}

// Micronutrientes que a TACO traz e que pesam nos exames acompanhados.
const MICROS = ['ferro', 'calcio', 'magnesio', 'zinco', 'potassio', 'sodio', 'vit_c', 'vit_a', 'b6', 'fibra']

function somar(itens: ItemDia[], comp: Map<string, Composicao>): Composicao {
  const t: Composicao = {}
  for (const it of itens) {
    const c = comp.get(it.alimento.id) ?? {}
    for (const [k, v] of Object.entries(c)) t[k] = (t[k] ?? 0) + (v * it.quantidade_g) / 100
  }
  return t
}

function Barra({ rotulo, valor, meta, unidade }: { rotulo: string; valor: number; meta?: number | null; unidade: string }) {
  const pct = meta ? Math.min(100, (valor / meta) * 100) : 0
  const passou = meta ? valor > meta * 1.05 : false
  return (
    <div className="barra">
      <div className="barra-topo">
        <span>{rotulo}</span>
        <span>
          {fmt(valor)}{meta ? ` / ${fmt(meta)}` : ''} {unidade}
        </span>
      </div>
      {meta ? (
        <div className="trilho">
          <div className={'enchimento' + (passou ? ' passou' : '')} style={{ width: pct + '%' }} />
        </div>
      ) : null}
    </div>
  )
}

/** Tudo que a tela mostra de um dia, em formato que cabe na cópia do celular. */
interface DiaLido {
  chave: string
  refeicoes: RefeicaoDia[]
  planos: PlanoRefeicao[]
  metasDia: MetaDia[]
  treinos: Treino[]
  checagens: Checagem[]
  dietas: Dieta[]
  comp: [string, Composicao][]
  metas: Record<string, Meta>
}
const VAZIO: Omit<DiaLido, 'chave'> = { refeicoes: [], planos: [], metasDia: [], treinos: [], checagens: [], dietas: [], comp: [], metas: {} }
const lidos = new Map<string, DiaLido>()

async function lerDia(ids: string[], data: string): Promise<DiaLido> {
  const [{ data: refs, error }, ps, { data: chs, error: e2 }, dietas, metasDia, treinos, metas] = await Promise.all([
    supabase
      .from('refeicao')
      .select('id, pessoa_id, tipo, hora, refeicao_grupo_id, refeicao_grupo:refeicao_grupo_id(descricao), item_refeicao(id, quantidade_g, medida_caseira, alimento:alimento_id(id, nome))')
      .in('pessoa_id', ids)
      .eq('data', data)
      .eq('planejada', false)
      .order('hora', { nullsFirst: true }),
    carregarPlanos(ids),
    supabase.from('plano_checagem').select('id, plano_refeicao_id, data, status, refeicao_id, opcao_id').eq('data', data),
    carregarDietas(ids), carregarMetasDia(ids, data, data), carregarTreinos(ids), carregarMetasVigentes(ids),
  ])
  if (error ?? e2) throw error ?? e2
  const refeicoes = refs as unknown as RefeicaoDia[]
  const diasDoPlano = await carregarDias(ps.map((p) => p.id), data, data)
  // Onde a Semana trocou a refeição neste dia, valem os itens do dia.
  const planos = ps.map((p) => {
    const d = diasDoPlano.find((x) => x.plano_refeicao_id === p.id)
    return d ? { ...p, plano_item: d.plano_dia_item, plano_opcao: [] } : p
  })
  const comp = await carregarComposicao([...new Set([
    ...refeicoes.flatMap((r) => r.item_refeicao.map((i) => i.alimento.id)),
    ...planos.flatMap((p) => p.plano_item.map((i) => i.alimento.id)),
    ...planos.flatMap((p) => p.plano_opcao.flatMap((o) => o.plano_opcao_item.map((i) => i.alimento.id))),
  ])])
  return { chave: data + ids.join(), refeicoes, planos, metasDia, treinos, checagens: chs as Checagem[], dietas, comp: [...comp], metas }
}

export default function Hoje({ ctx, versao, onRegistrar }: { ctx: Contexto; versao: number; onRegistrar: () => void }) {
  const hoje = useHoje()
  const [data, setData] = useState(hoje)
  // O dia virou com o app aberto: quem estava em hoje continua em hoje.
  const [hojeAntes, setHojeAntes] = useState(hoje)
  if (hojeAntes !== hoje) {
    setHojeAntes(hoje)
    if (data === hojeAntes) setData(hoje)
  }
  const [avisos, setAvisos] = useState<EstadoAvisos | null>(null)
  const [temPesagem, setTemPesagem] = useState(true)
  const [lido, setLido] = useState<DiaLido | null>(null)
  const [recs, setRecs] = useState<Recomendacao[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [abertoMicros, setAbertoMicros] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  // Pessoa aberta embaixo da meta da família: quem está logado, por padrão.
  const [sel, setSel] = useState<string | null>(null)

  const ids = useMemo(() => ctx.pessoas.map((p) => p.id), [ctx.pessoas])
  const pessoaSel = ctx.pessoas.find((p) => p.id === sel) ?? ctx.eu ?? ctx.pessoas[0]

  // O que já foi lido deste dia aparece na hora ao trocar de aba; a leitura nova entra por cima.
  const chave = data + ids.join()
  const dia = lido?.chave === chave ? lido : lidos.get(chave) ?? null
  useEffect(() => {
    let vivo = true
    const ler = () => lerDia(ids, data)
    ;(data === hojeISO() ? comCopia('hoje', ler) : ler())
      .then((d) => {
        // Sem internet e com a cópia de outro dia: não serve para este.
        if (d.chave !== chave) throw new Error('Failed to fetch')
        lidos.set(chave, d)
        if (vivo) { setLido(d); setErro(null) }
      })
      .catch((e) => vivo && setErro(erroTexto(e)))
    return () => { vivo = false }
  }, [chave, versao, tick])

  const { refeicoes, planos, metasDia, treinos, checagens, dietas, metas } = dia ?? VAZIO
  const comp = useMemo(() => new Map(dia?.comp ?? []), [dia])

  useEffect(() => {
    supabase
      .from('nutriente_recomendacao')
      .select('sexo, idade_min, idade_max, rda, ai, nutriente:nutriente_id(codigo, nome, unidade)')
      .then(({ data }) => setRecs((data ?? []) as unknown as Recomendacao[]))
  }, [])

  useEffect(() => {
    estadoAvisos().then(setAvisos).catch(() => undefined)
    if (ctx.eu) carregarAlarmes([ctx.eu.id]).then((as) => setTemPesagem(as.some((a) => a.tipo === 'pesagem'))).catch(() => undefined)
  }, [ctx.eu?.id, versao])

  const grupoCompartilhado = useMemo(() => {
    const cont = new Map<string, number>()
    for (const r of refeicoes) if (r.refeicao_grupo_id) cont.set(r.refeicao_grupo_id, (cont.get(r.refeicao_grupo_id) ?? 0) + 1)
    return cont
  }, [refeicoes])

  async function apagar(r: RefeicaoDia, p: Pessoa) {
    const nome = TIPOS_REFEICAO.find((t) => t.valor === r.tipo)?.nome
    if (!confirm(`Apagar ${nome} de ${p.nome}?`)) return
    const { error } = await supabase.from('refeicao').delete().eq('id', r.id)
    if (error) alert(erroTexto(error))
    else setTick((t) => t + 1)
  }

  function recomendacao(p: Pessoa, codigo: string): number | null {
    if (!p.sexo || !p.data_nascimento) return null
    const idade = idadeEm(p.data_nascimento, new Date(data + 'T12:00:00'))
    const r = recs.find((x) => x.nutriente.codigo === codigo && x.sexo === p.sexo && idade >= x.idade_min && idade <= x.idade_max)
    return r ? Number(r.rda ?? r.ai) : null
  }

  const ehHoje = data === hoje
  const diaSemana = new Date(data + 'T12:00:00').getDay()
  // Refeição registrada → como veio do plano (feita ou trocada).
  const doPlano = new Map(checagens.filter((c) => c.refeicao_id).map((c) => [c.refeicao_id as string, c.status]))

  /** O dia de uma pessoa: o que comeu, a meta do dia (acompanha o treino quando ela escolheu) e o plano. */
  function diaDe(p: Pessoa) {
    const minhas = refeicoes.filter((r) => r.pessoa_id === p.id)
    const tot = somar(minhas.flatMap((r) => r.item_refeicao), comp)
    const md = metasDia.find((x) => x.pessoa_id === p.id)
    const vigente = metas[p.id]
    const m = md?.kcal ? {
      ...vigente, kcal: md.kcal, proteina_g: md.proteina_g, carboidrato_g: md.carboidrato_g, gordura_g: md.gordura_g,
    } : vigente
    const planoDia = planos.filter((x) => x.pessoa_id === p.id && x.dias.includes(diaSemana))
    return { minhas, tot, md, m, planoDia, feitas: feitasDoPlano(planoDia, checagens), andamento: andamentoDia(tot.energia ?? 0, m?.kcal) }
  }

  const eu = ctx.eu
  const falta = eu && dia && !erro ? [
    !treinos.some((t) => t.pessoa_id === eu.id) && 'treino',
    !dietas.some((d) => d.pessoa_id === eu.id && d.dias.length) && !planos.some((p) => p.pessoa_id === eu.id) && 'dieta',
    !temPesagem && 'alarmes',
  ].filter((x): x is string => !!x) : []

  return (
    <div className="tela">
      <header className="topo-hoje">
        <h1>{eu ? `${saudacao(new Date().getHours())}, ${eu.nome.split(' ')[0]}` : 'Hoje'}</h1>
        <button type="button" className="botao-icone" aria-label={avisos && avisos !== 'ligado' ? 'Alarmes: desligados neste aparelho' : 'Alarmes'} onClick={() => ctx.irPara('alarmes')}>
          <Icone nome="sino" />{avisos && avisos !== 'ligado' && <span className="ponto" />}
        </button>
        {eu && <button type="button" className="botao-icone" aria-label="Perfil" onClick={() => ctx.irPara('perfil')}><Avatar id={eu.id} nome={eu.nome} /></button>}
      </header>
      <div className="cabecalho-data">
        <button onClick={() => setData(somarDias(data, -1))} aria-label="Dia anterior">‹</button>
        <input type="date" aria-label="Dia" value={data} onChange={(e) => e.target.value && setData(e.target.value)} />
        <button onClick={() => setData(somarDias(data, 1))} aria-label="Próximo dia">›</button>
      </div>
      {!ehHoje && <button className="link centro-bloco" onClick={() => setData(hoje)}>Voltar para hoje</button>}
      {erro && <p className="erro">{erro}</p>}
      {ehHoje && falta.length > 0 && (
        <button type="button" className="cartao entrada-familia montar-rotina" onClick={() => ctx.irPara('rotina')}>
          <span className="icone-entrada" aria-hidden><Icone nome="magica" tamanho={20} /></span>
          <span className="membro-texto"><strong>Montar minha rotina</strong><small>Falta {falta.join(', ').replace(/, ([^,]*)$/, ' e $1')}. O app monta tudo na sua meta.</small></span>
          <span className="seta" aria-hidden>›</span>
        </button>
      )}
      {ehHoje && !falta.length && avisos === 'desligado' && (
        <p className="aviso-caixa">Os alarmes estão desligados neste aparelho. <button type="button" className="link inline" onClick={() => ctx.irPara('alarmes')}>Ligar</button></p>
      )}
      {!dia && !erro && <p className="dica">Carregando…</p>}

      {dia && <section className="cartao familia-hoje">
        <h2>Meta do dia</h2>
        <div className="pessoas-hoje">
          {ctx.pessoas.map((p) => {
            const d = diaDe(p)
            const anel = d.m?.kcal
              ? `conic-gradient(${d.andamento.estado === 'passou' ? 'var(--alerta)' : 'var(--verde)'} 0 ${(d.andamento.pct * 100).toFixed(1)}%, var(--linha) ${(d.andamento.pct * 100).toFixed(1)}% 100%)`
              : 'conic-gradient(var(--linha) 0 100%)'
            return (
              <button
                key={p.id}
                type="button"
                className={'pessoa-hoje' + (p.id === pessoaSel?.id ? ' ativa' : '')}
                aria-pressed={p.id === pessoaSel?.id}
                onClick={() => setSel(p.id)}
              >
                <span className="anel-dia" style={{ background: anel }} role="img" aria-label={`${p.nome}: ${fmt(d.tot.energia ?? 0)} de ${d.m?.kcal ? fmt(d.m.kcal) : '–'} kcal`}>
                  <span><b>{fmt(d.tot.energia ?? 0)}</b><small>{d.m?.kcal ? `de ${fmt(d.m.kcal)} kcal` : 'kcal'}</small></span>
                </span>
                <strong>{p.nome}</strong>
                <small className={d.andamento.estado}>{d.andamento.texto}</small>
                {d.planoDia.length > 0 && <small>{d.feitas} de {d.planoDia.length} do plano</small>}
              </button>
            )
          })}
        </div>
        {ctx.pessoas.length > 1 && <p className="dica">Cada um contra a própria meta. Toque na pessoa para registrar o dia dela.</p>}
      </section>}
      <CartaoInstalar dispensavel />

      {dia && pessoaSel && (() => {
        const p = pessoaSel
        const { minhas, tot, md, m, planoDia } = diaDe(p)
        const kcalRegistrada = new Map(minhas.map((r) => [r.id, somar(r.item_refeicao, comp).energia ?? 0]))
        return (
          <Fragment key={p.id}>
          <ChecklistDia key={p.id + data} ctx={ctx} pessoa={p} data={data} ehHoje={ehHoje} treinos={treinos.filter((t) => t.pessoa_id === p.id)} meta={metas[p.id]} metaDia={md} versao={versao} />
          <section className="cartao">
            <h2>Comida{ctx.pessoas.length > 1 ? ` de ${p.nome}` : ''}</h2>
            <Barra rotulo="Energia" valor={tot.energia ?? 0} meta={m?.kcal} unidade="kcal" />
            <Barra rotulo="Proteína" valor={tot.proteina ?? 0} meta={m?.proteina_g} unidade="g" />
            <Barra rotulo="Carboidrato" valor={tot.carboidrato ?? 0} meta={m?.carboidrato_g} unidade="g" />
            <Barra rotulo="Gordura" valor={tot.gordura ?? 0} meta={m?.gordura_g} unidade="g" />
            {!m && <p className="dica">Sem meta ainda. Defina em Perfil.</p>}

            <button className="link" onClick={() => setAbertoMicros(abertoMicros === p.id ? null : p.id)}>
              {abertoMicros === p.id ? 'Esconder micronutrientes' : 'Ver micronutrientes'}
            </button>
            {abertoMicros === p.id && (
              <table className="tabela">
                <thead>
                  <tr><th>Nutriente</th><th>Hoje</th><th>Recomendado</th></tr>
                </thead>
                <tbody>
                  {MICROS.map((cod) => {
                    const ref = recs.find((x) => x.nutriente.codigo === cod)?.nutriente
                    const alvo = cod === 'fibra' ? (m?.fibra_g ?? recomendacao(p, cod)) : recomendacao(p, cod)
                    const v = tot[cod] ?? 0
                    const baixo = alvo && cod !== 'sodio' && v < alvo * 0.7
                    return (
                      <tr key={cod} className={baixo ? 'baixo' : ''}>
                        <td>{ref?.nome ?? cod}</td>
                        <td>{fmt(v, v < 10 ? 1 : 0)} {ref?.unidade}</td>
                        <td>{alvo ? `${fmt(alvo, 1)} ${ref?.unidade}${cod === 'sodio' ? ' (AI)' : ''}` : '–'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
            {abertoMicros === p.id && (!p.sexo || !p.data_nascimento) && (
              <p className="dica">Preencha sexo e data de nascimento em Perfil para ver o recomendado.</p>
            )}

            <RegistroRapido
              key={p.id + data}
              pessoa={p}
              familiaId={ctx.familiaId}
              planos={planoDia}
              checagens={checagens}
              kcalRegistrada={kcalRegistrada}
              comp={comp}
              data={data}
              dieta={dietaDoDia(dietas, p.id, diaDaSemana(data)) ?? null}
              onMudou={() => setTick((t) => t + 1)}
            />

            {minhas.length === 0 ? (
              <p className="dica">Nada registrado neste dia.</p>
            ) : (
              <ul className="refeicoes">
                {minhas.map((r) => {
                  const k = somar(r.item_refeicao, comp).energia ?? 0
                  const junto = r.refeicao_grupo_id && (grupoCompartilhado.get(r.refeicao_grupo_id) ?? 0) > 1
                  const origem = doPlano.get(r.id)
                  const descricao = r.refeicao_grupo?.descricao
                  return (
                    <li key={r.id}>
                      <div className="refeicao-topo">
                        <strong>{TIPOS_REFEICAO.find((t) => t.valor === r.tipo)?.nome}</strong>
                        {r.hora && <span className="hora">{r.hora.slice(0, 5)}</span>}
                        {junto && <span className="selo">juntos</span>}
                        {origem === 'feita' && <span className="selo">plano</span>}
                        {origem === 'trocada' && <span className="selo neutro">no lugar do plano</span>}
                        {descricao && (ehAMais(descricao) ? <span className="selo alto">a mais</span> : <span className="selo neutro">{descricao}</span>)}
                        <span className="kcal">{fmt(k)} kcal</span>
                        <button className="apagar" onClick={() => apagar(r, p)} aria-label="Apagar">×</button>
                      </div>
                      <ul className="itens">
                        {r.item_refeicao.map((i) => (
                          <li key={i.id}>
                            {i.alimento.nome} · {fmt(i.quantidade_g)} g{i.medida_caseira ? ` (${i.medida_caseira})` : ''}
                          </li>
                        ))}
                      </ul>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
          </Fragment>
        )
      })()}

      <button className={'primario' + (ctx.sessaoAtiva ? '' : ' flutuante')} onClick={onRegistrar}>＋ Registrar refeição</button>
    </div>
  )
}
