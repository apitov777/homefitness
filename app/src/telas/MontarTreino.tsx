import { useEffect, useMemo, useState } from 'react'
import { DIAS_SEMANA, erroTexto, type Pessoa } from '../dados'
import { salvarTreino, apagarTreino, type Treino } from '../semana'
import {
  carregarExercicios, descreverSeries, DIAS_PADRAO, LOCAIS, minutosDaFicha, montarPrograma, nomeGrupo, seriesPlanejadas,
  type Exercicio, type FichaMontada, type Grupo, type Local, type Nivel,
} from '../treino'
import { EscolherDias } from './Comuns'

const TEMPOS = [35, 45, 60, 75]

export interface EscolhasTreino { dias: number[]; local: Local; nivel: Nivel; minutos: number; hora: string }
export const TREINO_PADRAO: EscolhasTreino = { dias: DIAS_PADRAO[4], local: 'academia', nivel: 'iniciante', minutos: 60, hora: '18:30' }

/** As perguntas do programa; usadas aqui e em "Montar minha rotina". */
export function PerguntasTreino({ v, onV }: { v: EscolhasTreino; onV: (v: EscolhasTreino) => void }) {
  return (
    <>
      <fieldset className="opcoes">
        <legend>Onde treina</legend>
        {LOCAIS.map((l) => (
          <button key={l.valor} type="button" className={v.local === l.valor ? 'ativa' : ''} aria-pressed={v.local === l.valor} onClick={() => onV({ ...v, local: l.valor })}>
            {l.nome}<small>{l.desc}</small>
          </button>
        ))}
      </fieldset>
      <fieldset className="opcoes duas">
        <button type="button" className={v.nivel === 'iniciante' ? 'ativa' : ''} aria-pressed={v.nivel === 'iniciante'} onClick={() => onV({ ...v, nivel: 'iniciante' })}>
          Começando ou voltando<small>Menos séries, 8 a 12 repetições</small>
        </button>
        <button type="button" className={v.nivel === 'intermediario' ? 'ativa' : ''} aria-pressed={v.nivel === 'intermediario'} onClick={() => onV({ ...v, nivel: 'intermediario' })}>
          Treino há mais de 6 meses<small>Mais séries e mais carga</small>
        </button>
      </fieldset>
      <EscolherDias dias={v.dias} onDias={(dias) => onV({ ...v, dias })} rotulo="Dias de treino (até 6)" />
      <div className="linha">
        <label>Tempo por treino
          <select value={v.minutos} onChange={(e) => onV({ ...v, minutos: Number(e.target.value) })}>
            {TEMPOS.map((m) => <option key={m} value={m}>até {m} min</option>)}
          </select>
        </label>
        <label>Horário<input type="time" value={v.hora} onChange={(e) => onV({ ...v, hora: e.target.value })} /></label>
      </div>
    </>
  )
}

export function PreviaPrograma({ fichas }: { fichas: FichaMontada[] }) {
  const porGrupo = seriesPlanejadas(fichas.map((f) => ({ dias: [f.dia], exercicios: f.exercicios })))
  const grandes: Grupo[] = ['peito', 'costas', 'ombros', 'quadriceps', 'posterior']
  return (
    <>
      {fichas.map((f) => (
        <details key={f.dia} className="acordeao cartao-acordeao">
          <summary>{f.nome}<small>{DIAS_SEMANA[f.dia].toLowerCase()} · {f.exercicios.length} exercícios · ≈ {minutosDaFicha(f.exercicios)} min</small></summary>
          <ul className="ingredientes corpo">
            {f.exercicios.map((e) => <li key={e.exercicio.id}><span>{e.exercicio.nome}</span><span>{descreverSeries(e)}</span></li>)}
          </ul>
        </details>
      ))}
      <p className="dica">
        Séries por semana: {grandes.filter((g) => porGrupo.get(g)).map((g) => `${nomeGrupo(g).toLowerCase()} ${porGrupo.get(g)}`).join(', ')}.
        Para ganhar músculo, o alvo é perto de 10 por músculo; quem está começando já responde com menos.
      </p>
    </>
  )
}

/** Grava as fichas; com substituir, tira as fichas atuais (o histórico de treinos fica). */
export async function salvarPrograma(pessoaId: string, fichas: FichaMontada[], hora: string, antigas: Treino[]): Promise<void> {
  for (const [i, f] of fichas.entries()) {
    await salvarTreino({
      id: null, pessoa_id: pessoaId, nome: f.nome, atividade: 'Musculação moderada', met: 3.5, minutos: minutosDaFicha(f.exercicios),
      kcal_informada: null, dias: [f.dia], hora: hora || null, avisar: true, antecedencia_min: 30, ordem: i, exercicios: f.exercicios,
    })
  }
  for (const t of antigas) await apagarTreino(t.id)
}

export default function MontarTreino({ pessoa, atuais, onFim }: { pessoa: Pessoa; atuais: Treino[]; onFim: (salvou: boolean) => void }) {
  const [v, setV] = useState<EscolhasTreino>(TREINO_PADRAO)
  const [catalogo, setCatalogo] = useState<Exercicio[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const fichasAtuais = atuais.filter((t) => t.exercicios.length)

  useEffect(() => {
    carregarExercicios().then(setCatalogo).catch((e) => setErro(erroTexto(e)))
  }, [])
  const valido = v.dias.length >= 1 && v.dias.length <= 6
  const fichas = useMemo(() => (valido && catalogo.length ? montarPrograma(v, catalogo) : []), [v, catalogo, valido])

  async function salvar() {
    if (fichasAtuais.length && !confirm(`Trocar ${fichasAtuais.length === 1 ? 'a ficha atual' : `as ${fichasAtuais.length} fichas atuais`} de ${pessoa.nome} por estas? O histórico de treinos continua.`)) return
    setSalvando(true)
    setErro(null)
    try {
      await salvarPrograma(pessoa.id, fichas, v.hora, fichasAtuais)
      onFim(true)
    } catch (e) {
      setErro(erroTexto(e))
      setSalvando(false)
    }
  }

  return (
    <div className="tela">
      <button type="button" className="link voltar" onClick={() => onFim(false)}>‹ Treino</button>
      <h1>Montar treino de {pessoa.nome}</h1>
      <PerguntasTreino v={v} onV={setV} />
      {!valido && <p className="aviso">{v.dias.length ? 'Deixe pelo menos um dia de descanso.' : 'Escolha pelo menos um dia.'}</p>}
      {fichas.length > 0 && <h2 className="espaco">Suas fichas</h2>}
      {fichas.length > 0 && <PreviaPrograma fichas={fichas} />}
      <p className="dica">Dá para trocar exercícios, séries e dias depois. Dor articular, no peito ou lesão: fale com um médico antes de começar.</p>
      {erro && <p className="erro">{erro}</p>}
      <button type="button" className="primario" disabled={!fichas.length || salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Usar estas fichas'}</button>
    </div>
  )
}
