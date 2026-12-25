import { useEffect, useMemo, useRef, useState } from 'react'
import { erroTexto, fmt, lerNumero } from '../dados'
import { comPrazo } from '../local'
import { kcalTreino, rotuloDia } from '../semana'
import { bipe, manterTelaAcesa, prepararSom } from '../som'
import {
  carregarEvolucao, carregarUltimas, descreverSeries, minutosDecorridos, montarExercicioSessao, nomeGrupo, recordes, seriesFeitas, terminarSessao,
  type ExercicioSessao, type PontoEvolucao, type SerieEd, type SessaoLocal,
} from '../treino'
import EscolherExercicio from './EscolherExercicio'
import { exercicioPadrao } from './EditorFicha'
import Folha from './Folha'
import Icone from './Icones'

const relogio = (s: number) => {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return `${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

function descreverUltima(e: ExercicioSessao): string | null {
  if (!e.ultima?.series.length) return null
  const tempo = e.exercicio.medida === 'segundos'
  // "40 kg × 10, 10, 9": junta as séries seguidas com a mesma carga.
  const grupos: { carga: number | null; vals: number[] }[] = []
  for (const s of e.ultima.series) {
    const v = (tempo ? s.segundos : s.reps) ?? 0
    const g = grupos[grupos.length - 1]
    if (g && g.carga === s.carga_kg) g.vals.push(v)
    else grupos.push({ carga: s.carga_kg, vals: [v] })
  }
  return `${rotuloDia(e.ultima.data)}: ` + grupos.map((g) => `${g.carga ? `${fmt(g.carga, 2)} kg × ` : ''}${g.vals.join(', ')}${tempo ? ' s' : ''}`).join(' · ')
}

export interface ResultadoSessao { nome: string; situacao: 'enviada' | 'guardada'; minutos: number; series: number; volume: number; kcal: number | null; recordes: { nome: string; texto: string }[] }

export default function SessaoTreino({ sessao: s, familiaId, peso, onMudar, onMinimizar, onDescartar, onFim }: {
  sessao: SessaoLocal
  familiaId: string
  peso: number | null
  onMudar: (f: (s: SessaoLocal) => SessaoLocal) => void
  onMinimizar: () => void
  onDescartar: () => void
  onFim: (r: ResultadoSessao) => void
}) {
  const [agora, setAgora] = useState(Date.now())
  const primeiroAberto = s.exercicios.findIndex((e) => e.linhas.some((l) => !l.feita))
  const [aberto, setAberto] = useState<number | null>(primeiroAberto < 0 ? null : primeiroAberto)
  const [escolhendo, setEscolhendo] = useState<'novo' | number | null>(null)
  const [terminando, setTerminando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const avisado = useRef<number | null>(s.descanso && s.descanso.ate <= Date.now() ? s.descanso.ate : null)

  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 250)
    const soltar = manterTelaAcesa()
    return () => { clearInterval(t); soltar() }
  }, [])

  const resta = s.descanso ? Math.ceil((s.descanso.ate - agora) / 1000) : null
  useEffect(() => {
    if (!s.descanso || resta === null || resta > 0 || avisado.current === s.descanso.ate) return
    avisado.current = s.descanso.ate
    // Voltou para o app minutos depois: já não faz sentido apitar.
    if (resta > -3) bipe()
  }, [resta, s.descanso])

  const feitas = s.exercicios.reduce((t, e) => t + e.linhas.filter((l) => l.feita).length, 0)
  const total = s.exercicios.reduce((t, e) => t + e.linhas.length, 0)

  const mudarEx = (i: number, f: (e: ExercicioSessao) => ExercicioSessao) =>
    onMudar((x) => ({ ...x, exercicios: x.exercicios.map((e, k) => (k === i ? f(e) : e)) }))

  function mudarSerie(i: number, j: number, v: Partial<SerieEd>) {
    // Mudou a carga de uma série: as próximas que faltam acompanham.
    mudarEx(i, (e) => ({ ...e, linhas: e.linhas.map((l, k) => (k === j ? { ...l, ...v } : k > j && !l.feita && v.carga !== undefined ? { ...l, carga: v.carga } : l)) }))
  }

  function marcar(i: number, j: number) {
    prepararSom()
    const e = s.exercicios[i]
    const feita = !e.linhas[j].feita
    if (feita && !lerNumero(e.linhas[j].valor)) return setErro(`Informe ${e.exercicio.medida === 'segundos' ? 'os segundos' : 'as repetições'} de ${e.exercicio.nome}.`)
    setErro(null)
    const exercicios = s.exercicios.map((x, k) => (k === i ? { ...x, linhas: x.linhas.map((l, m) => (m === j ? { ...l, feita } : l)) } : x))
    const sobra = exercicios.some((x) => x.linhas.some((l) => !l.feita))
    onMudar((x) => ({
      ...x, exercicios,
      descanso: feita ? (sobra && e.descanso_s ? { ate: Date.now() + e.descanso_s * 1000, total: e.descanso_s } : null) : x.descanso,
    }))
    if (feita && exercicios[i].linhas.every((l) => l.feita)) {
      const prox = exercicios.findIndex((x, k) => k > i && x.linhas.some((l) => !l.feita))
      setAberto(prox >= 0 ? prox : exercicios.findIndex((x) => x.linhas.some((l) => !l.feita)))
    }
  }

  async function trocarOuAdicionar(ex: ExercicioSessao['exercicio']) {
    const alvo = escolhendo
    setEscolhendo(null)
    const base = typeof alvo === 'number' && s.exercicios[alvo].exercicio.medida === ex.medida ? { ...s.exercicios[alvo], exercicio: ex, observacao: null } : exercicioPadrao(ex)
    const ultimas = await carregarUltimas(s.pessoaId, [ex.id]).catch(() => ({}) as Awaited<ReturnType<typeof carregarUltimas>>)
    const novo = montarExercicioSessao(base, ultimas[ex.id] ?? null)
    if (typeof alvo === 'number') {
      onMudar((x) => ({ ...x, exercicios: x.exercicios.map((e, k) => (k === alvo ? novo : e)) }))
      setAberto(alvo)
    } else {
      onMudar((x) => ({ ...x, exercicios: [...x.exercicios, novo] }))
      setAberto(s.exercicios.length)
    }
  }

  return (
    <div className="sessao">
      <header className="sessao-topo">
        <button type="button" className="link" onClick={onMinimizar}>‹ Voltar</button>
        <span className="sessao-tempo"><strong>{relogio(Math.max(0, (agora - s.inicio) / 1000))}</strong><small>{feitas} de {total} séries</small></span>
        <button type="button" className="terminar" onClick={() => setTerminando(true)}>Terminar</button>
      </header>
      <div className="trilho sessao-trilho"><div className="enchimento" style={{ width: `${total ? (feitas / total) * 100 : 0}%` }} /></div>

      <div className="sessao-corpo">
        <h1>{s.nome}</h1>
        {erro && <p className="erro">{erro}</p>}
        {s.exercicios.map((e, i) => {
          const ok = e.linhas.length > 0 && e.linhas.every((l) => l.feita)
          const tempo = e.exercicio.medida === 'segundos'
          const semCarga = e.exercicio.equipamento === 'corpo'
          const ultima = descreverUltima(e)
          return (
            <section key={e.exercicio.id + i} className={'cartao exercicio' + (ok ? ' completo' : '')}>
              <button type="button" className="ficha-linha" aria-expanded={aberto === i} onClick={() => setAberto(aberto === i ? null : i)}>
                <span className="membro-texto">
                  <strong>{e.exercicio.nome}</strong>
                  <small>{nomeGrupo(e.exercicio.grupo)} · {descreverSeries(e)} · {e.linhas.filter((l) => l.feita).length} de {e.linhas.length} feitas</small>
                </span>
                {ok ? <span className="selo"><Icone nome="certo" tamanho={14} /></span> : <Icone nome={aberto === i ? 'subir' : 'descer'} tamanho={18} />}
              </button>
              {aberto === i && (
                <>
                  <p className={'sugestao ' + e.sugestao.motivo}>{e.sugestao.texto}</p>
                  {ultima && <p className="dica ultima">Última vez, {ultima}</p>}
                  {e.observacao && <p className="dica">{e.observacao}</p>}
                  <table className="series">
                    <thead><tr><th>Série</th><th>{semCarga ? 'Carga extra (kg)' : 'Carga (kg)'}</th><th>{tempo ? 'Segundos' : 'Repetições'}</th><th><span className="so-leitor">Feita</span></th></tr></thead>
                    <tbody>
                      {e.linhas.map((l, j) => (
                        <tr key={j} className={l.feita ? 'feita' : ''}>
                          <td>{j + 1}</td>
                          <td><input inputMode="decimal" aria-label={`Carga da série ${j + 1}`} value={l.carga} placeholder={semCarga ? '0' : '–'} onFocus={(ev) => ev.target.select()} onChange={(ev) => mudarSerie(i, j, { carga: ev.target.value })} /></td>
                          <td><input inputMode="numeric" aria-label={`${tempo ? 'Segundos' : 'Repetições'} da série ${j + 1}`} value={l.valor} onFocus={(ev) => ev.target.select()} onChange={(ev) => mudarSerie(i, j, { valor: ev.target.value })} /></td>
                          <td><button type="button" className={'marcar' + (l.feita ? ' feita' : '')} aria-pressed={l.feita} aria-label={`Série ${j + 1} feita`} onClick={() => marcar(i, j)}><Icone nome="certo" tamanho={20} /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="acoes">
                    <button type="button" className="link" onClick={() => mudarEx(i, (x) => ({ ...x, linhas: [...x.linhas, { carga: x.linhas[x.linhas.length - 1]?.carga ?? '', valor: x.linhas[x.linhas.length - 1]?.valor ?? String(x.reps_min), feita: false }] }))}>＋ Série</button>
                    {e.linhas.length > 1 && !e.linhas[e.linhas.length - 1].feita && <button type="button" className="link" onClick={() => mudarEx(i, (x) => ({ ...x, linhas: x.linhas.slice(0, -1) }))}>− Série</button>}
                    <button type="button" className="link" onClick={() => setEscolhendo(i)}>Trocar</button>
                    <button type="button" className="link perigo" onClick={() => {
                      if (e.linhas.some((l) => l.feita) && !confirm(`Tirar ${e.exercicio.nome} e as séries marcadas?`)) return
                      onMudar((x) => ({ ...x, exercicios: x.exercicios.filter((_, k) => k !== i) }))
                      setAberto(null)
                    }}>Tirar</button>
                  </div>
                  {e.exercicio.dica && <details><summary>Como fazer</summary><p className="dica">{e.exercicio.dica}</p></details>}
                </>
              )}
            </section>
          )
        })}
        <button type="button" className="largo" onClick={() => setEscolhendo('novo')}>＋ Exercício</button>
        <button type="button" className="link perigo centro-bloco" onClick={() => { if (!feitas || confirm('Descartar este treino? As séries marcadas serão perdidas.')) onDescartar() }}>Descartar treino</button>
      </div>

      {resta !== null && s.descanso && (
        <div className={'descanso' + (resta <= 0 ? ' acabou' : '')} role="timer">
          <div className="descanso-barra" style={{ width: `${Math.max(0, Math.min(100, ((s.descanso.ate - agora) / (s.descanso.total * 1000)) * 100))}%` }} />
          <span className="descanso-texto"><strong>{resta > 0 ? relogio(resta) : 'Próxima série'}</strong><small>{resta > 0 ? 'descanso' : 'descanso terminado'}</small></span>
          {resta > 0 && <button type="button" onClick={() => onMudar((x) => (x.descanso ? { ...x, descanso: { ...x.descanso, ate: x.descanso.ate - 15000 } } : x))}>−15 s</button>}
          {resta > 0 && <button type="button" onClick={() => onMudar((x) => (x.descanso ? { ...x, descanso: { ate: x.descanso.ate + 15000, total: x.descanso.total + 15 } } : x))}>+15 s</button>}
          <button type="button" className="forte" onClick={() => onMudar((x) => ({ ...x, descanso: null }))}>{resta > 0 ? 'Pular' : 'OK'}</button>
        </div>
      )}

      {escolhendo !== null && (
        <EscolherExercicio
          familiaId={familiaId}
          titulo={escolhendo === 'novo' ? 'Adicionar exercício' : `Trocar ${s.exercicios[escolhendo].exercicio.nome}`}
          grupoInicial={escolhendo === 'novo' ? null : s.exercicios[escolhendo].exercicio.grupo}
          jaTem={s.exercicios.map((x) => x.exercicio.id)}
          onFechar={() => setEscolhendo(null)}
          onEscolher={trocarOuAdicionar}
        />
      )}
      {terminando && <Terminar sessao={s} peso={peso} feitas={feitas} total={total} onFechar={() => setTerminando(false)} onFim={onFim} onDescartar={onDescartar} />}
    </div>
  )
}

const ESFORCO = ['', 'muito leve', 'muito leve', 'leve', 'leve', 'moderado', 'moderado', 'puxado', 'puxado', 'muito puxado', 'no limite']

function Terminar({ sessao: s, peso, feitas, total, onFechar, onFim, onDescartar }: {
  sessao: SessaoLocal; peso: number | null; feitas: number; total: number
  onFechar: () => void; onFim: (r: ResultadoSessao) => void; onDescartar: () => void
}) {
  // Esqueceu o treino aberto: sugere a duração prevista em vez de "9 horas".
  const decorridos = minutosDecorridos(s)
  const esquecido = decorridos > Math.max(150, s.minutosPlano * 2.5)
  const [minutos, setMinutos] = useState(String(esquecido ? s.minutosPlano : decorridos))
  const [esforco, setEsforco] = useState<number | null>(null)
  const [relogioKcal, setRelogioKcal] = useState('')
  const [obs, setObs] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const min = Math.min(600, Math.max(1, Math.round(lerNumero(minutos))))
  const kcal = kcalTreino({ met: s.met, minutos: min, kcal_informada: lerNumero(relogioKcal) || null }, peso)
  const volume = useMemo(() => seriesFeitas(s).reduce((t, x) => t + (x.carga_kg ?? 0) * (x.reps ?? 0), 0), [s])

  async function salvar() {
    setErro(null)
    setSalvando(true)
    try {
      const ids = [...new Set(seriesFeitas(s).map((x) => x.exercicio_id))]
      const historico: Record<string, PontoEvolucao[]> = {}
      try {
        await comPrazo(Promise.all(ids.map(async (id) => { historico[id] = await carregarEvolucao(s.pessoaId, id) })), 3000, () => [])
      } catch { /* sem sinal não dá para comparar com o histórico; o treino é salvo do mesmo jeito */ }
      const situacao = await terminarSessao(s, { minutos: min, esforco, kcal: lerNumero(relogioKcal) || null, observacao: obs.trim() })
      onFim({ nome: s.nome, situacao, minutos: min, series: feitas, volume, kcal, recordes: recordes(s, historico) })
    } catch (e) {
      setErro(erroTexto(e))
      setSalvando(false)
    }
  }

  return (
    <Folha titulo="Terminar treino" acao="Voltar" onFechar={onFechar}>
      {feitas === 0 ? (
        <>
          <p>Nenhuma série marcada. Marque o que fez no ✓ de cada série, ou descarte o treino.</p>
          <button type="button" className="largo" onClick={onDescartar}>Descartar treino</button>
        </>
      ) : (
        <>
          <div className="numeros">
            <span><small>Séries</small><strong>{feitas}</strong>de {total}</span>
            <span><small>Volume</small><strong>{fmt(volume)}</strong>kg</span>
            <span><small>Gasto</small><strong>{kcal != null ? `≈ ${fmt(kcal)}` : '–'}</strong>kcal</span>
          </div>
          {esquecido && <p className="aviso">O treino ficou aberto por {fmt(decorridos / 60, 1)} h. Coloquei a duração prevista; ajuste se precisar.</p>}
          <div className="linha">
            <label>Duração<span className="com-unidade"><input inputMode="numeric" value={minutos} onChange={(e) => setMinutos(e.target.value)} />min</span></label>
            <label>Calorias do relógio<span className="com-unidade"><input inputMode="numeric" placeholder="opcional" value={relogioKcal} onChange={(e) => setRelogioKcal(e.target.value)} />kcal</span></label>
          </div>
          <fieldset className="quem">
            <legend>Esforço{esforco ? `: ${esforco} de 10, ${ESFORCO[esforco]}` : ' (opcional)'}</legend>
            <div className="dias">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <button key={n} type="button" className={esforco === n ? 'ativa' : ''} aria-pressed={esforco === n} onClick={() => setEsforco(esforco === n ? null : n)}>{n}</button>
              ))}
            </div>
          </fieldset>
          <label>Observação (opcional)<input value={obs} placeholder="ex.: ombro incomodou no supino" onChange={(e) => setObs(e.target.value)} /></label>
          {feitas < total && <p className="dica">{total - feitas} {total - feitas === 1 ? 'série ficou' : 'séries ficaram'} sem marcar e não {total - feitas === 1 ? 'entra' : 'entram'} no histórico.</p>}
          {erro && <p className="erro">{erro}</p>}
          <button type="button" className="primario" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar treino'}</button>
        </>
      )}
    </Folha>
  )
}
