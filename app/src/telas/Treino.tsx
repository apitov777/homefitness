import { useEffect, useState } from 'react'
import type { Contexto } from '../App'
import { DIAS_SEMANA, descreverDias, erroTexto, fmt, lerNumero, somarDias, type Pessoa } from '../dados'
import {
  ATIVIDADES, carregarTreinos, diaDaSemana, diasEntre, inicioSemana, kcalTreino, nomeTreino, rotuloDia, salvarTreino, ultimoPeso, type Treino as TreinoPlano,
} from '../semana'
import {
  apagarSessao, carregarEvolucao, carregarExerciciosFeitos, carregarSeriesDaSessao, carregarSeriesPorGrupo, carregarSessoes, comPendentes, descreverSeries, GRUPOS,
  marcarTreino, registrarAvulso, seriesPlanejadas, type Exercicio, type Grupo, type PontoEvolucao, type Sessao,
} from '../treino'
import { comCopia } from '../local'
import { useHoje } from '../uso'
import { Chave, EscolherPessoa, Segmentos, Vazio } from './Comuns'
import EditorFicha from './EditorFicha'
import Folha from './Folha'
import Grafico from './Grafico'
import Icone from './Icones'
import MontarTreino from './MontarTreino'
import { EditorAtividade, MetaDoTreino } from './Treinos'

type Parte = 'hoje' | 'fichas' | 'evolucao'
type Editando = { tipo: 'ficha'; t: TreinoPlano | null } | { tipo: 'atividade'; t: TreinoPlano | null } | { tipo: 'montar' } | null

const resumoExercicios = (t: TreinoPlano, max = 3) =>
  t.exercicios.slice(0, max).map((e) => e.exercicio.nome).join(', ') + (t.exercicios.length > max ? ` e mais ${t.exercicios.length - max}` : '')

export default function Treino({ ctx, versao }: { ctx: Contexto; versao: number }) {
  const hoje = useHoje()
  const [parte, setParte] = useState<Parte>('hoje')
  const [sel, setSel] = useState(ctx.eu?.id ?? ctx.pessoas[0]?.id)
  const [treinos, setTreinos] = useState<TreinoPlano[] | null>(null)
  const [lidas, setSessoes] = useState<Sessao[]>([])
  const [peso, setPeso] = useState<number | null>(null)
  const [editando, setEditando] = useState<Editando>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const pessoa = ctx.pessoas.find((p) => p.id === sel)
  const seg = inicioSemana(hoje)

  useEffect(() => {
    if (!sel) return
    let vivo = true
    ;(async () => {
      try {
        const ts = await carregarTreinos([sel])
        if (!vivo) return
        setTreinos(ts)
        setErro(null)
        const [ss, p] = await comCopia('sessoes.' + sel, () => Promise.all([carregarSessoes([sel], somarDias(seg, -84), somarDias(seg, 6)), ultimoPeso(sel)]))
        if (!vivo) return
        setSessoes(ss)
        setPeso(p)
      } catch (e) {
        if (vivo) setErro(erroTexto(e))
      }
    })()
    return () => { vivo = false }
  }, [sel, tick, versao, seg])

  if (!pessoa || !sel) return null
  const mudou = () => { setTick((x) => x + 1); ctx.dadosMudaram() }
  const sessoes = comPendentes(lidas, sel, somarDias(seg, -84), somarDias(seg, 6))
  const fim = (salvou: boolean) => { setEditando(null); if (salvou) mudou() }

  if (editando?.tipo === 'ficha')
    return <EditorFicha pessoa={pessoa} familiaId={ctx.familiaId} original={editando.t} ordem={treinos?.length ?? 0} onFim={fim} />
  if (editando?.tipo === 'montar') return <MontarTreino pessoa={pessoa} atuais={treinos ?? []} onFim={fim} />

  return (
    <div className="tela">
      <h1>Treino</h1>
      <EscolherPessoa pessoas={ctx.pessoas} sel={sel} onSel={(id) => { setSel(id); setTreinos(null); setSessoes([]) }} />
      <Segmentos partes={[{ id: 'hoje', nome: 'Hoje' }, { id: 'fichas', nome: 'Fichas' }, { id: 'evolucao', nome: 'Evolução' }]} sel={parte} onSel={setParte} />
      {erro && <p className="erro">{erro}</p>}
      {!treinos && !erro && <p className="dica">Carregando…</p>}

      {treinos && !treinos.length && parte !== 'evolucao' && (
        <Vazio icone="treino" titulo="Nenhum treino ainda" texto="Diga em que dias, onde e há quanto tempo treina, e o app monta as fichas com séries, repetições e descanso.">
          <button type="button" className="primario" onClick={() => setEditando({ tipo: 'montar' })}>Montar treino para mim</button>
          <div className="linha">
            <button type="button" onClick={() => setEditando({ tipo: 'ficha', t: null })}>Criar minha ficha</button>
            <button type="button" onClick={() => setEditando({ tipo: 'atividade', t: null })}>Outra atividade</button>
          </div>
        </Vazio>
      )}

      {treinos && parte === 'hoje' && (
        <ParteHoje ctx={ctx} pessoa={pessoa} treinos={treinos} sessoes={sessoes} peso={peso} hoje={hoje} onMudou={mudou} onErro={setErro} versao={tick + versao} />
      )}
      {treinos && treinos.length > 0 && parte === 'fichas' && (
        <Fichas ctx={ctx} pessoa={pessoa} treinos={treinos} peso={peso} onEditar={setEditando} onErro={setErro} />
      )}
      {parte === 'evolucao' && <Evolucao pessoa={pessoa} hoje={hoje} sessoes={sessoes} peso={peso} onMudou={mudou} versao={tick + versao} />}

      {editando?.tipo === 'atividade' && <EditorAtividade pessoaId={sel} original={editando.t} peso={peso} onFim={fim} />}
    </div>
  )
}

function ParteHoje({ ctx, pessoa, treinos, sessoes, peso, hoje, onMudou, onErro, versao }: {
  ctx: Contexto; pessoa: Pessoa; treinos: TreinoPlano[]; sessoes: Sessao[]; peso: number | null; hoje: string
  onMudou: () => void; onErro: (e: string | null) => void; versao: number
}) {
  const [ocupado, setOcupado] = useState(false)
  const [avulsa, setAvulsa] = useState(false)
  const [escolhendo, setEscolhendo] = useState(false)
  const dow = diaDaSemana(hoje)
  const seg = inicioSemana(hoje)
  const deHoje = treinos.filter((t) => t.dias.includes(dow))
  const feitasHoje = sessoes.filter((s) => s.data === hoje && s.status === 'feito')
  const semana = diasEntre(seg, somarDias(seg, 6))
  const daSemana = sessoes.filter((s) => s.data >= seg && s.status === 'feito')
  const previstos = treinos.reduce((n, t) => n + t.dias.length, 0)
  const fichas = treinos.filter((t) => t.exercicios.length)
  const ativa = ctx.sessaoAtiva?.pessoaId === pessoa.id ? ctx.sessaoAtiva : null

  let proximo: { t: TreinoPlano; data: string } | null = null
  for (let i = 1; i <= 7 && !proximo; i++) {
    const d = somarDias(hoje, i)
    const t = treinos.find((x) => x.dias.includes(diaDaSemana(d)))
    if (t) proximo = { t, data: d }
  }

  async function agir(f: () => Promise<unknown>) {
    setOcupado(true)
    onErro(null)
    try {
      await f()
      onMudou()
    } catch (e) {
      onErro(erroTexto(e))
    }
    setOcupado(false)
  }

  return (
    <>
      {deHoje.map((t) => {
        const s = sessoes.find((x) => x.treino_plano_id === t.id && x.data === hoje && x.status !== 'andamento')
        const k = kcalTreino(s?.status === 'feito' ? { met: s.met, minutos: s.minutos ?? t.minutos, kcal_informada: s.kcal_informada } : t, peso)
        const andando = ativa?.treinoId === t.id
        return (
          <section key={t.id} className={'cartao treino-cartao' + (s?.status === 'feito' ? ' feito' : '')}>
            <div className="refeicao-topo">
              <strong>{nomeTreino(t)}</strong>
              {t.hora && !s && <span className="hora">{t.hora}</span>}
              {s?.status === 'feito' && <span className="selo">feito</span>}
              {s?.status === 'pulado' && <span className="selo neutro">não fui</span>}
              <span className="kcal">{s?.status === 'pulado' ? '' : k != null ? `≈ ${fmt(k)} kcal` : ''}</span>
            </div>
            <p className="dica">
              {s?.status === 'feito' ? `${s.minutos ?? t.minutos} min${s.esforco ? ` · esforço ${s.esforco} de 10` : ''}` : <>
                {t.minutos} min{t.exercicios.length ? ` · ${t.exercicios.length} exercícios: ${resumoExercicios(t)}` : ''}
              </>}
            </p>
            {!s && t.exercicios.length > 0 && (
              <div className="linha">
                <button type="button" className="primario" disabled={ocupado} onClick={() => (andando ? ctx.abrirSessao() : ctx.iniciarTreino(t, pessoa.id))}>
                  {andando ? 'Continuar treino' : 'Começar treino'}
                </button>
              </div>
            )}
            {!s && !t.exercicios.length && (
              <button type="button" className="primario" disabled={ocupado} onClick={() => agir(() => marcarTreino(pessoa.id, t, hoje, 'feito'))}>Marcar como feito</button>
            )}
            {!s && !andando && (
              <div className="acoes">
                {t.exercicios.length > 0 && <button type="button" className="link" disabled={ocupado} onClick={() => agir(() => marcarTreino(pessoa.id, t, hoje, 'feito'))}>Já fiz, sem anotar cargas</button>}
                <button type="button" className="link" disabled={ocupado} onClick={() => agir(() => marcarTreino(pessoa.id, t, hoje, 'pulado'))}>Hoje não vou</button>
              </div>
            )}
            {s && <button type="button" className="link" disabled={ocupado} onClick={() => {
              if (s.status === 'pulado' || confirm('Apagar este treino e as séries anotadas?')) agir(() => apagarSessao(s.id))
            }}>{s.status === 'pulado' ? 'Desfazer' : 'Apagar registro'}</button>}
          </section>
        )
      })}
      {feitasHoje.filter((s) => !deHoje.some((t) => t.id === s.treino_plano_id)).map((s) => (
        <section key={s.id} className="cartao treino-cartao feito">
          <div className="refeicao-topo"><strong>{s.nome}</strong><span className="selo">feito</span>
            <span className="kcal">{(() => { const k = kcalTreino({ met: s.met, minutos: s.minutos ?? 0, kcal_informada: s.kcal_informada }, peso); return k != null ? `≈ ${fmt(k)} kcal` : '' })()}</span>
          </div>
          <p className="dica">{s.minutos} min</p>
          <button type="button" className="link" disabled={ocupado} onClick={() => confirm('Apagar este registro?') && agir(() => apagarSessao(s.id))}>Apagar registro</button>
        </section>
      ))}

      {treinos.length > 0 && !deHoje.length && (
        <section className="cartao">
          <h2>Dia de descanso</h2>
          <p className="dica">{proximo ? `Próximo treino: ${nomeTreino(proximo.t)}, ${rotuloDia(proximo.data)}${proximo.t.hora ? ` às ${proximo.t.hora}` : ''}.` : ''} O músculo cresce entre um treino e outro.</p>
          {ativa && <button type="button" className="primario" onClick={ctx.abrirSessao}>Continuar {ativa.nome}</button>}
        </section>
      )}

      {treinos.length > 0 && (
        <section className="cartao">
          <h2>Semana</h2>
          <ol className="tira-treino">
            {semana.map((d) => {
              const feito = daSemana.some((s) => s.data === d)
              const previsto = treinos.some((t) => t.dias.includes(diaDaSemana(d)))
              const estado = feito ? 'feito' : !previsto ? 'livre' : d < hoje ? 'perdido' : 'previsto'
              return (
                <li key={d} className={estado + (d === hoje ? ' hoje' : '')} aria-label={`${rotuloDia(d)}: ${{ feito: 'treino feito', livre: 'descanso', perdido: 'treino não feito', previsto: 'treino previsto' }[estado]}`}>
                  <small>{DIAS_SEMANA[diaDaSemana(d)]}</small>
                  <span>{feito ? <Icone nome="certo" tamanho={18} /> : Number(d.slice(8))}</span>
                </li>
              )
            })}
          </ol>
          <p className="total-plano"><strong>{daSemana.length}</strong> de {previstos} {previstos === 1 ? 'treino' : 'treinos'} · {fmt(daSemana.reduce((n, s) => n + (s.minutos ?? 0), 0))} min</p>
        </section>
      )}

      <div className="linha botoes-lado">
        <button type="button" onClick={() => (fichas.length ? setEscolhendo(true) : ctx.iniciarTreino(null, pessoa.id))}>{fichas.length ? 'Treinar outra ficha' : 'Treino livre'}</button>
        <button type="button" onClick={() => setAvulsa(true)}>Registrar atividade</button>
      </div>

      <details className="acordeao cartao-acordeao">
        <summary>Meta de comida e treino<small>{pessoa.meta_pelo_treino ? 'acompanha o treino' : 'fixa'}</small></summary>
        <MetaDoTreino ctx={ctx} sel={pessoa.id} versao={versao} />
      </details>

      {escolhendo && (
        <Folha titulo="Qual ficha?" acao="Fechar" onFechar={() => setEscolhendo(false)}>
          <ul className="lista-exercicios">
            {fichas.map((t) => (
              <li key={t.id}><button type="button" onClick={() => { setEscolhendo(false); ctx.iniciarTreino(t, pessoa.id) }}><strong>{nomeTreino(t)}</strong><small>{resumoExercicios(t)}</small></button></li>
            ))}
            <li><button type="button" onClick={() => { setEscolhendo(false); ctx.iniciarTreino(null, pessoa.id) }}><strong>Treino livre</strong><small>Começa vazio e você escolhe os exercícios</small></button></li>
          </ul>
        </Folha>
      )}
      {avulsa && <Avulsa pessoa={pessoa} hoje={hoje} peso={peso} onFim={(salvou) => { setAvulsa(false); if (salvou) onMudou() }} />}
    </>
  )
}

/** Atividade que aconteceu fora do plano: uma corrida, um futebol. */
function Avulsa({ pessoa, hoje, peso, onFim }: { pessoa: Pessoa; hoje: string; peso: number | null; onFim: (salvou: boolean) => void }) {
  const [atividade, setAtividade] = useState('Caminhada 5 km/h')
  const [data, setData] = useState(hoje)
  const [minutos, setMinutos] = useState('30')
  const [relogio, setRelogio] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const met = ATIVIDADES.find((a) => a.nome === atividade)?.met ?? null
  const min = Math.round(lerNumero(minutos))
  const kcal = kcalTreino({ met, minutos: min, kcal_informada: lerNumero(relogio) || null }, peso)

  async function salvar() {
    if (min < 1 || min > 600) return setErro('Informe os minutos.')
    setSalvando(true)
    try {
      await registrarAvulso(pessoa.id, { data, nome: atividade, minutos: min, met, kcal: lerNumero(relogio) || null })
      onFim(true)
    } catch (e) {
      setErro(erroTexto(e))
      setSalvando(false)
    }
  }
  return (
    <Folha titulo="Registrar atividade" acao="Fechar" onFechar={() => onFim(false)}>
      <label>Atividade<select value={atividade} onChange={(e) => setAtividade(e.target.value)}>{ATIVIDADES.map((a) => <option key={a.nome}>{a.nome}</option>)}</select></label>
      <div className="linha">
        <label>Dia<input type="date" value={data} max={hoje} onChange={(e) => e.target.value && setData(e.target.value)} /></label>
        <label>Duração<span className="com-unidade"><input inputMode="numeric" value={minutos} onChange={(e) => setMinutos(e.target.value)} />min</span></label>
      </div>
      <label>Calorias ativas do relógio (opcional)<span className="com-unidade"><input inputMode="numeric" value={relogio} onChange={(e) => setRelogio(e.target.value)} />kcal</span></label>
      {kcal != null && <p className="formula">≈ <strong>{fmt(kcal)} kcal</strong> de gasto.</p>}
      {erro && <p className="erro">{erro}</p>}
      <button type="button" className="primario" disabled={salvando} onClick={salvar}>Registrar</button>
    </Folha>
  )
}

function Fichas({ ctx, pessoa, treinos, peso, onEditar, onErro }: {
  ctx: Contexto; pessoa: Pessoa; treinos: TreinoPlano[]; peso: number | null; onEditar: (e: Editando) => void; onErro: (e: string | null) => void
}) {
  const [msg, setMsg] = useState<string | null>(null)
  const outras = ctx.pessoas.filter((p) => p.id !== pessoa.id)
  const semFicha = treinos.filter((t) => !t.exercicios.length)
  const series = seriesPlanejadas(treinos)
  const fracos = GRUPOS.filter((g) => ['peito', 'costas', 'quadriceps', 'posterior', 'ombros'].includes(g.valor) && (series.get(g.valor) ?? 0) < 6)

  async function copiar(t: TreinoPlano, para: Pessoa) {
    onErro(null)
    try {
      await salvarTreino({ ...t, id: null, pessoa_id: para.id, kcal_informada: t.met ? null : t.kcal_informada })
      setMsg(`${nomeTreino(t)} copiado para ${para.nome}. As cargas são de cada um.`)
    } catch (e) {
      onErro(erroTexto(e))
    }
  }

  return (
    <>
      {msg && <p className="ok">{msg}</p>}
      {[...treinos.filter((t) => t.exercicios.length), ...semFicha].map((t) => {
        const k = kcalTreino(t, peso)
        return (
          <section key={t.id} className="cartao">
            <div className="refeicao-topo">
              <strong>{nomeTreino(t)}</strong>
              {t.hora && t.avisar && <Icone nome="sino" tamanho={16} />}
              <span className="kcal">{k != null ? `≈ ${fmt(k)} kcal` : ''}</span>
            </div>
            <small className="dica">{descreverDias(t.dias)}{t.hora ? ` às ${t.hora}` : ', sem horário'} · {t.minutos} min</small>
            {t.exercicios.length > 0 && (
              <ul className="ingredientes ficha-lista">
                {t.exercicios.map((e, i) => <li key={i}><span>{e.exercicio.nome}</span><span>{descreverSeries(e)}</span></li>)}
              </ul>
            )}
            <div className="acoes">
              <button type="button" className="link" onClick={() => onEditar({ tipo: t.exercicios.length ? 'ficha' : 'atividade', t })}>Editar</button>
              {outras.map((o) => <button key={o.id} type="button" className="link" onClick={() => copiar(t, o)}>Copiar para {o.nome}</button>)}
            </div>
          </section>
        )
      })}
      {series.size > 0 && (
        <section className="cartao">
          <h2>Séries por semana no plano</h2>
          <BarrasGrupo valores={series} />
          {fracos.length > 0 && <p className="dica">Pouco volume para {fracos.map((g) => g.nome.toLowerCase()).join(', ')}. Mais uma ou duas séries por semana já ajudam.</p>}
        </section>
      )}
      <button type="button" className="primario" onClick={() => onEditar({ tipo: 'ficha', t: null })}>＋ Nova ficha</button>
      <div className="linha botoes-lado">
        <button type="button" onClick={() => onEditar({ tipo: 'montar' })}>Montar para mim</button>
        <button type="button" onClick={() => onEditar({ tipo: 'atividade', t: null })}>Outra atividade</button>
      </div>
    </>
  )
}

/** Séries por músculo contra a referência de 10 por semana. */
function BarrasGrupo({ valores }: { valores: Map<Grupo, number> }) {
  const max = Math.max(12, ...valores.values())
  return (
    <ul className="barras-grupo">
      {GRUPOS.map((g) => {
        const v = valores.get(g.valor) ?? 0
        return (
          <li key={g.valor}>
            <span>{g.nome}</span>
            <span className="trilho" role="img" aria-label={`${v} séries`}><i className="marca-alvo" style={{ left: `${(10 / max) * 100}%` }} /><b className="enchimento" style={{ width: `${(v / max) * 100}%` }} /></span>
            <span>{v}</span>
          </li>
        )
      })}
      <li className="dica">O traço marca 10 séries, a referência semanal por músculo para hipertrofia.</li>
    </ul>
  )
}

function Evolucao({ pessoa, hoje, sessoes, peso, onMudou, versao }: { pessoa: Pessoa; hoje: string; sessoes: Sessao[]; peso: number | null; onMudou: () => void; versao: number }) {
  const [exs, setExs] = useState<Exercicio[] | null>(null)
  const [sel, setSel] = useState('')
  const [pontos, setPontos] = useState<PontoEvolucao[]>([])
  const [grupos, setGrupos] = useState<Map<Grupo, number>>(new Map())
  const [estimada, setEstimada] = useState(false)
  const [quantos, setQuantos] = useState(8)
  const [erro, setErro] = useState<string | null>(null)
  const ex = exs?.find((e) => e.id === sel)

  useEffect(() => {
    let vivo = true
    Promise.all([carregarExerciciosFeitos(pessoa.id), carregarSeriesPorGrupo(pessoa.id, somarDias(hoje, -6), hoje)])
      .then(([l, g]) => {
        if (!vivo) return
        setExs(l)
        setGrupos(g)
        setSel((s) => (l.some((e) => e.id === s) ? s : l[0]?.id ?? ''))
      })
      .catch((e) => vivo && setErro(erroTexto(e)))
    return () => { vivo = false }
  }, [pessoa.id, hoje, versao])
  useEffect(() => {
    if (!sel) return setPontos([])
    let vivo = true
    carregarEvolucao(pessoa.id, sel).then((p) => vivo && setPontos(p)).catch((e) => vivo && setErro(erroTexto(e)))
    return () => { vivo = false }
  }, [pessoa.id, sel, versao])

  const feitas = sessoes.filter((s) => s.status === 'feito')
  const temCarga = pontos.some((p) => (p.carga_max ?? 0) > 0)
  const temRM = pontos.some((p) => p.um_rm != null)
  const serie = pontos.map((p) => ({
    data: p.data,
    valor: ex?.medida === 'segundos' ? p.melhor_segundos : temCarga ? (estimada ? p.um_rm : p.carga_max) : p.melhor_reps,
  })).filter((p): p is { data: string; valor: number } => p.valor != null)

  if (exs && !feitas.length && !exs.length)
    return <Vazio icone="grafico" titulo="Ainda sem histórico" texto="Depois do primeiro treino marcado, aqui aparecem as cargas, os recordes e as séries por músculo." />

  return (
    <>
      {erro && <p className="erro">{erro}</p>}
      {exs && exs.length > 0 && (
        <section className="cartao">
          <h2>Evolução por exercício</h2>
          <label>Exercício<select value={sel} onChange={(e) => setSel(e.target.value)}>{exs.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
          {temCarga && temRM && (
            <div className="linha-ajuste"><span>Mostrar 1RM estimada<small>quanto você levantaria uma vez só, pela fórmula de Epley</small></span><Chave ligada={estimada} onMudar={setEstimada} rotulo="Mostrar 1RM estimada" /></div>
          )}
          <Grafico
            pontos={serie}
            unidade={ex?.medida === 'segundos' ? 's' : temCarga ? 'kg' : 'reps'}
            casas={temCarga ? 1 : 0}
            nomeLinha={ex?.medida === 'segundos' ? 'Maior tempo' : temCarga ? (estimada ? '1RM estimada' : 'Maior carga') : 'Mais repetições'}
            folga={temCarga ? 5 : 4}
            descricao={`Evolução de ${ex?.nome ?? ''}`}
          />
          {serie.length > 1 && (
            <p className="total-plano">{serie[serie.length - 1].valor >= serie[0].valor ? '+' : '−'}{fmt(Math.abs(serie[serie.length - 1].valor - serie[0].valor), 1)} {ex?.medida === 'segundos' ? 's' : temCarga ? 'kg' : 'repetições'} desde {rotuloDia(serie[0].data)}, em {serie.length} treinos</p>
          )}
        </section>
      )}
      <section className="cartao">
        <h2>Séries nos últimos 7 dias</h2>
        <BarrasGrupo valores={grupos} />
      </section>
      <section className="cartao">
        <h2>Últimos treinos</h2>
        {!feitas.length && <p className="dica">Nenhum treino nas últimas 12 semanas.</p>}
        {feitas.slice(0, quantos).map((s) => <LinhaSessao key={s.id} s={s} peso={peso} onMudou={onMudou} />)}
        {feitas.length > quantos && <button type="button" className="link" onClick={() => setQuantos(quantos + 20)}>Ver mais</button>}
      </section>
    </>
  )
}

function LinhaSessao({ s, peso, onMudou }: { s: Sessao; peso: number | null; onMudou: () => void }) {
  const [linhas, setLinhas] = useState<Awaited<ReturnType<typeof carregarSeriesDaSessao>> | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const k = kcalTreino({ met: s.met, minutos: s.minutos ?? 0, kcal_informada: s.kcal_informada }, peso)
  const porEx: { nome: string; textos: string[] }[] = []
  for (const l of linhas ?? []) {
    const t = l.exercicio.medida === 'segundos' ? `${l.segundos} s` : `${l.carga_kg ? `${fmt(l.carga_kg, 2)} kg × ` : ''}${l.reps}`
    const u = porEx[porEx.length - 1]
    if (u?.nome === l.exercicio.nome) u.textos.push(t)
    else porEx.push({ nome: l.exercicio.nome, textos: [t] })
  }
  return (
    <details className="sessao-linha" onToggle={(e) => {
      if ((e.target as HTMLDetailsElement).open && !linhas) carregarSeriesDaSessao(s.id).then(setLinhas).catch((x) => setErro(erroTexto(x)))
    }}>
      <summary><span><strong>{s.nome}</strong><small>{rotuloDia(s.data)} · {s.minutos} min{k != null ? ` · ≈ ${fmt(k)} kcal` : ''}{s.esforco ? ` · esforço ${s.esforco}` : ''}</small></span></summary>
      {erro && <p className="erro">{erro}</p>}
      {linhas && !linhas.length && <p className="dica">Sem séries anotadas.</p>}
      <ul className="itens">{porEx.map((e, i) => <li key={i}><strong>{e.nome}</strong>: {e.textos.join(', ')}</li>)}</ul>
      {s.observacao && <p className="dica">{s.observacao}</p>}
      <button type="button" className="link perigo" onClick={async () => {
        if (!confirm(`Apagar ${s.nome} de ${rotuloDia(s.data)}?`)) return
        try { await apagarSessao(s.id); onMudou() } catch (e) { setErro(erroTexto(e)) }
      }}>Apagar treino</button>
    </details>
  )
}
