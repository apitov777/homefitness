import { useState } from 'react'
import { erroTexto, lerNumero, type Pessoa } from '../dados'
import { apagarTreino, salvarTreino, type Treino } from '../semana'
import { descreverSeries, minutosDaFicha, nomeGrupo, type Exercicio, type ExercicioDaFicha, type Grupo } from '../treino'
import { Chave, EscolherDias } from './Comuns'
import EscolherExercicio from './EscolherExercicio'
import Icone from './Icones'

const ANTES = [0, 10, 15, 30, 45, 60, 90, 120]
const DESCANSOS = [30, 45, 60, 75, 90, 120, 150, 180, 240]

/** Exercício novo já entra com uma prescrição usual: 3 séries, com a faixa certa para o tipo. */
export function exercicioPadrao(e: Exercicio): ExercicioDaFicha {
  const faixa = e.medida === 'segundos' ? { reps_min: 30, reps_max: 45, descanso_s: 45 } : { reps_min: 8, reps_max: 12, descanso_s: 90 }
  return { exercicio: e, series: 3, observacao: null, ...faixa }
}

export default function EditorFicha({ pessoa, familiaId, original, ordem, onFim }: {
  pessoa: Pessoa
  familiaId: string
  original: Treino | null
  /** Posição da ficha nova na lista. */
  ordem: number
  onFim: (salvou: boolean) => void
}) {
  const [nome, setNome] = useState(original?.nome ?? '')
  const [exs, setExs] = useState<ExercicioDaFicha[]>(original?.exercicios ?? [])
  const [dias, setDias] = useState<number[]>(original?.dias ?? [])
  const [hora, setHora] = useState(original?.hora ?? '')
  const [avisar, setAvisar] = useState(original?.avisar ?? true)
  const [antes, setAntes] = useState(original?.antecedencia_min ?? 30)
  const [minutos, setMinutos] = useState(original ? String(original.minutos) : '')
  const [relogio, setRelogio] = useState(original?.kcal_informada ? String(original.kcal_informada) : '')
  const [aberto, setAberto] = useState<number | null>(null)
  const [escolhendo, setEscolhendo] = useState<'novo' | number | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const estimado = minutosDaFicha(exs)

  const mudar = (i: number, v: Partial<ExercicioDaFicha>) => setExs((xs) => xs.map((x, k) => (k === i ? { ...x, ...v } : x)))
  function mover(i: number, para: number) {
    setExs((xs) => {
      const c = [...xs]
      const [x] = c.splice(i, 1)
      c.splice(para, 0, x)
      return c
    })
    setAberto(para)
  }

  async function salvar() {
    setErro(null)
    if (!nome.trim()) return setErro('Dê um nome para a ficha, por exemplo "A · Superiores".')
    if (!exs.length) return setErro('Coloque pelo menos um exercício.')
    if (!dias.length) return setErro('Escolha pelo menos um dia da semana.')
    if (exs.some((e) => e.reps_min < 1 || e.reps_max < e.reps_min || e.reps_max > 600)) return setErro('Confira as repetições: o mínimo começa em 1 e o máximo não pode ser menor que ele.')
    setSalvando(true)
    try {
      await salvarTreino({
        id: original?.id ?? null, pessoa_id: pessoa.id, nome: nome.trim(), atividade: original?.atividade ?? 'Musculação moderada',
        met: original?.met ?? 3.5, minutos: Math.min(600, Math.max(5, Math.round(lerNumero(minutos)) || estimado)), kcal_informada: lerNumero(relogio) || null,
        dias, hora: hora || null, avisar, antecedencia_min: antes, ordem: original?.ordem ?? ordem, exercicios: exs,
      })
      onFim(true)
    } catch (e) {
      setErro(erroTexto(e))
      setSalvando(false)
    }
  }

  async function apagar() {
    if (!original || !confirm(`Apagar a ficha ${original.nome ?? original.atividade}? Os treinos já feitos continuam no histórico.`)) return
    try {
      await apagarTreino(original.id)
      onFim(true)
    } catch (e) {
      setErro(erroTexto(e))
    }
  }

  return (
    <div className="tela">
      <button type="button" className="link voltar" onClick={() => onFim(false)}>‹ Treino</button>
      <h1>{original ? 'Editar ficha' : 'Nova ficha'}</h1>
      <label>Nome<input value={nome} placeholder="ex.: A · Superiores" onChange={(e) => setNome(e.target.value)} /></label>
      <EscolherDias dias={dias} onDias={setDias} />
      <div className="linha">
        <label>Horário<input type="time" value={hora} onChange={(e) => setHora(e.target.value)} /></label>
        <label>Duração
          <span className="com-unidade"><input inputMode="numeric" value={minutos} placeholder={String(estimado)} onChange={(e) => setMinutos(e.target.value)} />min</span>
        </label>
      </div>
      {hora ? (
        <div className="linha-ajuste">
          <span>Alarme do treino</span>
          {avisar && (
            <select aria-label="Quando avisar" value={antes} onChange={(e) => setAntes(Number(e.target.value))}>
              {ANTES.map((m) => <option key={m} value={m}>{m ? `${m} min antes` : 'na hora'}</option>)}
            </select>
          )}
          <Chave ligada={avisar} onMudar={setAvisar} rotulo="Alarme do treino" />
        </div>
      ) : <p className="dica">Com horário, o app avisa antes do treino.</p>}

      <h2 className="espaco">Exercícios</h2>
      <ol className="ficha-editor">
        {exs.map((e, i) => {
          const tempo = e.exercicio.medida === 'segundos'
          return (
            <li key={e.exercicio.id + i} className={aberto === i ? 'aberto' : ''}>
              <button type="button" className="ficha-linha" aria-expanded={aberto === i} onClick={() => setAberto(aberto === i ? null : i)}>
                <span className="membro-texto">
                  <strong>{e.exercicio.nome}</strong>
                  <small>{nomeGrupo(e.exercicio.grupo)} · {descreverSeries(e)} · descanso {e.descanso_s} s</small>
                </span>
                <Icone nome={aberto === i ? 'subir' : 'editar'} tamanho={18} />
              </button>
              {aberto === i && (
                <div className="ficha-ajuste">
                  <div className="linha">
                    <label>Séries
                      <select value={e.series} onChange={(ev) => mudar(i, { series: Number(ev.target.value) })}>
                        {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}
                      </select>
                    </label>
                    <label>{tempo ? 'De (s)' : 'De (reps)'}
                      <input inputMode="numeric" value={e.reps_min || ''} onChange={(ev) => mudar(i, { reps_min: Math.round(lerNumero(ev.target.value)) })} />
                    </label>
                    <label>{tempo ? 'Até (s)' : 'Até (reps)'}
                      <input inputMode="numeric" value={e.reps_max || ''} onChange={(ev) => mudar(i, { reps_max: Math.round(lerNumero(ev.target.value)) })} />
                    </label>
                  </div>
                  <div className="linha">
                    <label>Descanso
                      <select value={e.descanso_s} onChange={(ev) => mudar(i, { descanso_s: Number(ev.target.value) })}>
                        {[...new Set([...DESCANSOS, e.descanso_s])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s} s</option>)}
                      </select>
                    </label>
                    <label>Observação<input value={e.observacao ?? ''} placeholder="pegada, regulagem…" onChange={(ev) => mudar(i, { observacao: ev.target.value || null })} /></label>
                  </div>
                  {e.exercicio.dica && <p className="dica">{e.exercicio.dica}</p>}
                  <div className="acoes">
                    <button type="button" className="link" disabled={i === 0} onClick={() => mover(i, i - 1)}>Subir</button>
                    <button type="button" className="link" disabled={i === exs.length - 1} onClick={() => mover(i, i + 1)}>Descer</button>
                    <button type="button" className="link" onClick={() => setEscolhendo(i)}>Trocar</button>
                    <button type="button" className="link perigo" onClick={() => { setExs((xs) => xs.filter((_, k) => k !== i)); setAberto(null) }}>Tirar</button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <button type="button" className="largo" onClick={() => setEscolhendo('novo')}>＋ Exercício</button>
      <details>
        <summary>Calorias pelo relógio (opcional)</summary>
        <label>Calorias ativas por sessão
          <span className="com-unidade"><input inputMode="numeric" value={relogio} onChange={(e) => setRelogio(e.target.value)} />kcal</span>
        </label>
        <p className="dica">Sem isso, o app estima pelo tempo e pelo peso (3,5 MET, musculação moderada).</p>
      </details>
      {erro && <p className="erro">{erro}</p>}
      <button type="button" className="primario" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar ficha'}</button>
      {original && <button type="button" className="link perigo" onClick={apagar}>Apagar ficha</button>}

      {escolhendo !== null && (
        <EscolherExercicio
          familiaId={familiaId}
          titulo={escolhendo === 'novo' ? 'Adicionar exercício' : `Trocar ${exs[escolhendo].exercicio.nome}`}
          grupoInicial={escolhendo === 'novo' ? null : (exs[escolhendo].exercicio.grupo as Grupo)}
          jaTem={exs.map((x) => x.exercicio.id)}
          onFechar={() => setEscolhendo(null)}
          onEscolher={(e) => {
            if (escolhendo === 'novo') {
              setExs((xs) => [...xs, exercicioPadrao(e)])
              setAberto(exs.length)
            } else {
              const antigo = exs[escolhendo]
              // Mesmo tipo de contagem: mantém séries e faixa; de repetição para tempo, volta ao padrão.
              mudar(escolhendo, antigo.exercicio.medida === e.medida ? { exercicio: e } : exercicioPadrao(e))
            }
            setEscolhendo(null)
          }}
        />
      )}
    </div>
  )
}
