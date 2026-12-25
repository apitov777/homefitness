import { useEffect, useMemo, useState } from 'react'
import type { Contexto } from '../App'
import { supabase } from '../supabase'
import {
  ALIMENTOS_USADOS, escolherPratos, gruposDeDias, montarDia, pratosPara, totalDoDia, trocarPrato, type AlimentoPorNome, type Escolha, type GrupoDeDias, type RefeicaoGerada,
} from '../cardapio'
import {
  apagarDieta, carregarAlimentos, carregarComposicao, descreverDias, emMedidas, erroTexto, fmt, hojeISO, nomeTipo, salvarDieta, salvarPlanoRefeicao, somarDias,
  type Composicao, type MedidaCaseira, type Pessoa, type TipoRefeicao,
} from '../dados'
import { letra, modeloDoDia, type ModeloRefeicao } from '../dietas'
import { carregarMetasDia, diaDaSemana } from '../semana'

interface Base { alimentos: Map<string, AlimentoPorNome & { medidas: MedidaCaseira[] }>; comp: Map<string, Composicao>; grupos: Map<string, GrupoDeDias[]> }

export interface DietaMontada { pessoa: Pessoa; grupo: GrupoDeDias; refeicoes: RefeicaoGerada[] }

/** Estado das dietas em montagem, usado pela tela própria e por "Montar minha rotina". */
export function useDietas(pessoas: Pessoa[], versao = 0) {
  const [base, setBase] = useState<Base | null>(null)
  const [refeicoes, setRefeicoes] = useState<ModeloRefeicao[]>(modeloDoDia(5))
  const [trocas, setTrocas] = useState<Record<string, Escolha>>({})
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        const hoje = hojeISO()
        const [lista, metas] = await Promise.all([carregarAlimentos(), carregarMetasDia(pessoas.map((p) => p.id), hoje, somarDias(hoje, 6))])
        const usados = new Set(ALIMENTOS_USADOS)
        const alimentos = new Map(lista.filter((a) => a.lista_dieta && usados.has(a.nome)).map((a) => [a.nome, { id: a.id, nome: a.nome, medidas: a.medidas_caseiras }]))
        const comp = await carregarComposicao([...alimentos.values()].map((a) => a.id))
        const grupos = new Map(pessoas.map((p) => [p.id, gruposDeDias(metas.filter((m) => m.pessoa_id === p.id && m.kcal).map((m) => ({
          dow: diaDaSemana(m.data), kcal: m.kcal!, treino_kcal: m.treino_kcal, proteina_g: m.proteina_g ?? (m.kcal! * 0.2) / 4, gordura_g: m.gordura_g ?? (m.kcal! * 0.28) / 9,
        })))]))
        if (vivo) { setBase({ alimentos, comp, grupos }); setErro(null) }
      } catch (e) {
        if (vivo) setErro(erroTexto(e))
      }
    })()
    return () => { vivo = false }
  }, [pessoas.map((p) => p.id).join(), versao])

  const casa = pessoas.map((p) => p.restricoes ?? [])
  const tipos = refeicoes.map((r) => r.tipo).join()
  const escolhas = useMemo(() => {
    if (!base) return new Map<string, Escolha>()
    return new Map(pessoas.map((p) => [p.id, trocas[p.id] ?? escolherPratos(refeicoes, p.restricoes ?? [], casa, base.alimentos)]))
  }, [base, tipos, trocas, pessoas])

  const dietas = useMemo<DietaMontada[]>(() => {
    if (!base) return []
    return pessoas.flatMap((p) => (base.grupos.get(p.id) ?? []).map((grupo) => ({
      pessoa: p, grupo,
      refeicoes: montarDia({ refeicoes, meta: grupo.meta, escolha: escolhas.get(p.id)!, restricoes: p.restricoes ?? [], alimentos: base.alimentos, comp: base.comp }),
    })))
  }, [base, refeicoes, escolhas, pessoas])

  function mudarQuantas(n: number) {
    setRefeicoes(modeloDoDia(n))
    setTrocas({})
  }
  const mudarHora = (i: number, hora: string) => setRefeicoes((rs) => rs.map((r, k) => (k === i ? { ...r, hora } : r)))

  /** Troca o prato para quem tem o mesmo prato nessa opção: a panela continua uma só. */
  function trocar(pessoaId: string, tipo: TipoRefeicao, i: number) {
    if (!base) return
    const antigo = escolhas.get(pessoaId)?.[tipo]?.[i]
    setTrocas((t) => {
      const novo = { ...t }
      for (const p of pessoas) {
        const e = escolhas.get(p.id)!
        if (e[tipo]?.[i] === antigo) novo[p.id] = trocarPrato(e, tipo, i, pratosPara(tipo, p.restricoes ?? [], casa, base.alimentos).map((x) => x.nome))
      }
      return novo
    })
  }

  return { base, refeicoes, dietas, erro, mudarQuantas, mudarHora, trocar }
}

/** Grava as dietas. As refeições soltas do plano (fora de dieta) saem para não somar em dobro; o que já foi comido fica. */
export async function salvarDietas(dietas: DietaMontada[]): Promise<void> {
  const criadas: string[] = []
  try {
    for (const d of dietas) {
      const id = await salvarDieta({ id: null, pessoa_id: d.pessoa.id, nome: d.grupo.nome, kcal_alvo: d.grupo.meta.kcal, dias: d.grupo.dias })
      criadas.push(id)
      for (const r of d.refeicoes) {
        const [a, ...outras] = r.opcoes.map((o) => ({ nome: o.prato, itens: o.itens.map((i) => ({ alimento_id: i.alimento.id, quantidade_g: i.quantidade_g })) }))
        if (!a) continue
        await salvarPlanoRefeicao({
          id: null, pessoa_id: d.pessoa.id, tipo: r.tipo, nome: '', hora: r.hora, dias: d.grupo.dias, avisar: true, itens: a.itens, dieta_id: id, kcal_alvo: r.alvo, opcoes: outras,
        })
      }
    }
  } catch (e) {
    // Caiu no meio: não deixa meia dieta no plano.
    await Promise.allSettled(criadas.map(apagarDieta))
    throw e
  }
  const { error } = await supabase.from('plano_refeicao').update({ ativo: false })
    .in('pessoa_id', [...new Set(dietas.map((d) => d.pessoa.id))]).is('dieta_id', null).eq('ativo', true)
  if (error) throw error
}

export function PerguntasDieta({ d }: { d: ReturnType<typeof useDietas> }) {
  return (
    <>
      <fieldset className="quem">
        <legend>Refeições por dia</legend>
        <div className="dias">
          {[3, 4, 5, 6].map((n) => <button key={n} type="button" className={d.refeicoes.length === n ? 'ativa' : ''} aria-pressed={d.refeicoes.length === n} onClick={() => d.mudarQuantas(n)}>{n}</button>)}
        </div>
      </fieldset>
      <div className="horarios">
        {d.refeicoes.map((r, i) => (
          <label key={r.tipo}>{nomeTipo(r.tipo)}<input type="time" value={r.hora} onChange={(e) => e.target.value && d.mudarHora(i, e.target.value)} /></label>
        ))}
      </div>
    </>
  )
}

export function PreviaDietas({ d, pessoas }: { d: ReturnType<typeof useDietas>; pessoas: Pessoa[] }) {
  const [sel, setSel] = useState(pessoas[0]?.id)
  const pessoa = pessoas.find((p) => p.id === sel) ?? pessoas[0]
  const minhas = d.dietas.filter((x) => x.pessoa.id === pessoa?.id)
  if (!d.base) return d.erro ? <p className="erro">{d.erro}</p> : <p className="dica">Calculando…</p>
  if (!pessoa) return null
  const semMeta = !(d.base.grupos.get(pessoa.id) ?? []).length
  const medidas = new Map([...d.base.alimentos.values()].map((a) => [a.id, a.medidas]))
  const restrito = (pessoa.restricoes ?? []).length > 0
  return (
    <>
      {pessoas.length > 1 && (
        <div className="chips" role="group" aria-label="Dieta de quem">
          {pessoas.map((p) => <button key={p.id} type="button" className={p.id === pessoa.id ? 'ativa' : ''} onClick={() => setSel(p.id)}>{p.nome}</button>)}
        </div>
      )}
      {semMeta && <p className="aviso-caixa">{pessoa.nome} está sem meta. Faça o cadastro em Perfil para o app calcular as gramas.</p>}
      {minhas.map((x) => {
        const t = totalDoDia(x.refeicoes)
        const semOpcao = x.refeicoes.filter((r) => !r.opcoes.length)
        const poucaProteina = t.proteina < x.grupo.meta.proteina_g * 0.9
        return (
          <section key={x.grupo.nome} className="cartao">
            <div className="refeicao-topo"><h2>{x.grupo.nome}</h2><span className="kcal">{descreverDias(x.grupo.dias)}</span></div>
            <p className="total-plano">
              <strong>{fmt(t.kcal)} kcal</strong> de {fmt(x.grupo.meta.kcal)} · proteína <strong>{fmt(t.proteina)} g</strong> de {fmt(x.grupo.meta.proteina_g)}
            </p>
            {x.refeicoes.map((r) => (
              <details key={r.tipo} className="acordeao">
                <summary><span className="em-duas">{nomeTipo(r.tipo)}<small>{r.opcoes.map((o) => o.prato).join(' · ') || 'sem prato'}</small></span></summary>
                <div className="corpo">
                  {r.opcoes.map((o, i) => (
                    <div key={o.prato} className="prato">
                      <div className="refeicao-topo"><strong>{letra(i)} · {o.prato}</strong><span className="kcal">{fmt(o.kcal)} kcal</span></div>
                      <ul className="ingredientes">
                        {o.itens.map((it) => {
                          const m = emMedidas(medidas.get(it.alimento.id), it.quantidade_g)
                          return <li key={it.alimento.id}><span>{it.alimento.nome}</span><span>{fmt(it.quantidade_g)} g{m && <small>{m}</small>}</span></li>
                        })}
                      </ul>
                      <button type="button" className="link" onClick={() => d.trocar(pessoa.id, r.tipo, i)}>Trocar prato</button>
                    </div>
                  ))}
                </div>
              </details>
            ))}
            {semOpcao.length > 0 && <p className="aviso">Com as restrições de {pessoa.nome}, faltou prato para {semOpcao.map((r) => nomeTipo(r.tipo).toLowerCase()).join(' e ')}. Monte essa refeição em Dietas.</p>}
            {poucaProteina && <p className="aviso">A proteína ficou {fmt(x.grupo.meta.proteina_g - t.proteina)} g abaixo da meta com estes alimentos.</p>}
          </section>
        )
      })}
      <p className="dica">
        Pesos dos alimentos prontos (cozidos ou grelhados), valores da TBCA. As opções A, B e C têm calorias parecidas: em Hoje, marque a que comeu.
        {restrito && ' Em pães, massas e outros industrializados, confira o rótulo: a tabela não mostra traços.'}
      </p>
    </>
  )
}

export default function MontarDieta({ ctx, sel, onFim }: { ctx: Contexto; sel: string; onFim: (salvou: boolean) => void }) {
  const [quem, setQuem] = useState<string[]>(ctx.pessoas.map((p) => p.id))
  const pessoas = useMemo(() => ctx.pessoas.filter((p) => quem.includes(p.id)).sort((a, b) => Number(b.id === sel) - Number(a.id === sel)), [ctx.pessoas, quem, sel])
  const d = useDietas(pessoas)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const prontas = d.dietas.length > 0 && d.dietas.every((x) => x.refeicoes.some((r) => r.opcoes.length))

  async function salvar() {
    setSalvando(true)
    setErro(null)
    try {
      await salvarDietas(d.dietas)
      ctx.dadosMudaram()
      onFim(true)
    } catch (e) {
      setErro(erroTexto(e))
      setSalvando(false)
    }
  }

  return (
    <>
      <button type="button" className="link voltar" onClick={() => onFim(false)}>‹ Dietas</button>
      <h2>Montar dieta para mim</h2>
      <p className="dica">Pratos comuns, os mesmos para todos, com as gramas de cada um calculadas para bater a própria meta.</p>
      {ctx.pessoas.length > 1 && (
        <fieldset className="quem">
          <legend>Para quem</legend>
          {ctx.pessoas.map((p) => (
            <label key={p.id} className="check"><input type="checkbox" checked={quem.includes(p.id)} onChange={(e) => setQuem((q) => (e.target.checked ? [...q, p.id] : q.filter((x) => x !== p.id)))} />{p.nome}</label>
          ))}
        </fieldset>
      )}
      <PerguntasDieta d={d} />
      <PreviaDietas d={d} pessoas={pessoas} />
      {erro && <p className="erro">{erro}</p>}
      <p className="dica">Os dias escolhidos passam a usar esta dieta. As dietas antigas ficam guardadas, sem dia marcado.</p>
      <button type="button" className="primario" disabled={!prontas || salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Usar esta dieta'}</button>
    </>
  )
}
