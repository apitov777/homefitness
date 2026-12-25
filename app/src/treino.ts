// Treino com ficha: exercícios, sessão do dia com carga e repetições, progressão e programa montado pelo app.
import { supabase } from './supabase'
import { hojeISO } from './dados'
import { comCopia, comPrazo, gravarLocal, lerLocal, semInternet } from './local'
import type { Treino } from './semana'

// ---------------------------------------------------------------------------
// Exercícios
// ---------------------------------------------------------------------------

export type Grupo =
  | 'peito' | 'costas' | 'ombros' | 'biceps' | 'triceps' | 'quadriceps' | 'posterior' | 'gluteos' | 'panturrilha' | 'core'

export const GRUPOS: { valor: Grupo; nome: string }[] = [
  { valor: 'peito', nome: 'Peito' }, { valor: 'costas', nome: 'Costas' }, { valor: 'ombros', nome: 'Ombros' },
  { valor: 'biceps', nome: 'Bíceps' }, { valor: 'triceps', nome: 'Tríceps' }, { valor: 'quadriceps', nome: 'Quadríceps' },
  { valor: 'posterior', nome: 'Posterior de coxa' }, { valor: 'gluteos', nome: 'Glúteos' },
  { valor: 'panturrilha', nome: 'Panturrilha' }, { valor: 'core', nome: 'Abdômen e core' },
]
export const nomeGrupo = (g: string) => GRUPOS.find((x) => x.valor === g)?.nome ?? g

export type Equipamento = 'barra' | 'halteres' | 'maquina' | 'cabo' | 'corpo' | 'outro'
export const EQUIPAMENTOS: { valor: Equipamento; nome: string }[] = [
  { valor: 'barra', nome: 'Barra' }, { valor: 'halteres', nome: 'Halteres' }, { valor: 'maquina', nome: 'Máquina' },
  { valor: 'cabo', nome: 'Polia' }, { valor: 'corpo', nome: 'Peso do corpo' }, { valor: 'outro', nome: 'Outro' },
]

export interface Exercicio {
  id: string
  familia_id: string | null
  codigo: string | null
  nome: string
  grupo: Grupo
  secundarios: Grupo[]
  equipamento: Equipamento
  medida: 'reps' | 'segundos'
  /** Menor aumento de carga que faz sentido (0 = peso do corpo, evolui nas repetições). */
  incremento_kg: number
  dica: string | null
}

export interface ExercicioDaFicha {
  exercicio: Exercicio
  series: number
  /** Repetições, ou segundos quando o exercício é medido em tempo. */
  reps_min: number
  reps_max: number
  descanso_s: number
  observacao: string | null
}

export const CAMPOS_EXERCICIO = 'id, familia_id, codigo, nome, grupo, secundarios, equipamento, medida, incremento_kg, dica'

export function arrumarExercicio(e: Exercicio): Exercicio {
  return { ...e, incremento_kg: Number(e.incremento_kg) }
}

let cacheExercicios: Exercicio[] | null = null

export async function carregarExercicios(forcar = false): Promise<Exercicio[]> {
  if (cacheExercicios && !forcar) return cacheExercicios
  cacheExercicios = await comCopia('exercicios', async () => {
    const { data, error } = await supabase.from('exercicio').select(CAMPOS_EXERCICIO).eq('ativo', true).order('nome')
    if (error) throw error
    return (data as Exercicio[]).map(arrumarExercicio)
  })
  return cacheExercicios
}

export async function criarExercicio(familiaId: string, e: Pick<Exercicio, 'nome' | 'grupo' | 'equipamento' | 'medida'>): Promise<Exercicio> {
  const incremento_kg = e.equipamento === 'corpo' ? 0 : e.equipamento === 'maquina' ? 5 : e.equipamento === 'cabo' ? 2.5 : 2
  const { data, error } = await supabase.from('exercicio').insert({ familia_id: familiaId, ...e, incremento_kg }).select(CAMPOS_EXERCICIO).single()
  if (error) throw error
  cacheExercicios = null
  return arrumarExercicio(data as Exercicio)
}

/** "3 × 8–12", "2 × 30–45 s" */
export function descreverSeries(e: Pick<ExercicioDaFicha, 'series' | 'reps_min' | 'reps_max'> & { exercicio: Pick<Exercicio, 'medida'> }): string {
  const faixa = e.reps_min === e.reps_max ? `${e.reps_min}` : `${e.reps_min}–${e.reps_max}`
  return `${e.series} × ${faixa}${e.exercicio.medida === 'segundos' ? ' s' : ''}`
}

/** Séries por músculo principal na semana, somando as fichas nos dias em que acontecem. */
export function seriesPlanejadas(fichas: Pick<Treino, 'dias' | 'exercicios'>[]): Map<Grupo, number> {
  const m = new Map<Grupo, number>()
  for (const f of fichas) {
    for (const e of f.exercicios) m.set(e.exercicio.grupo, (m.get(e.exercicio.grupo) ?? 0) + e.series * f.dias.length)
  }
  return m
}

// ---------------------------------------------------------------------------
// Progressão de carga
// ---------------------------------------------------------------------------

export interface SerieFeita { carga_kg: number | null; reps: number | null; segundos: number | null }

export interface Sugestao {
  carga: number | null
  /** Repetições (ou segundos) para mirar em cada série. */
  alvo: number
  motivo: 'primeira' | 'subir' | 'manter' | 'baixar'
  texto: string
}

const kg = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kg`
const arredondar = (n: number, passo: number) => (passo > 0 ? Math.round(n / passo) * passo : n)

/**
 * Progressão dupla: primeiro sobe a repetição dentro da faixa; quando todas as séries chegam ao topo,
 * sobe a carga pelo menor aumento do equipamento e volta para o começo da faixa. Abaixo do mínimo em
 * duas séries ou mais, com folga de 2 repetições, a carga estava alta: baixa 10%.
 */
export function sugerirCarga(e: ExercicioDaFicha, ultima: SerieFeita[]): Sugestao {
  const tempo = e.exercicio.medida === 'segundos'
  const un = tempo ? ' s' : ' repetições'
  const valor = (s: SerieFeita) => (tempo ? s.segundos : s.reps) ?? 0
  const feitas = ultima.filter((s) => valor(s) > 0)
  if (!feitas.length) {
    return {
      carga: null, alvo: e.reps_min, motivo: 'primeira',
      texto: e.exercicio.incremento_kg === 0
        ? `Primeira vez: pare quando sentir que faria só mais umas 2${tempo ? ' respirações' : ''}.`
        : `Primeira vez: escolha um peso em que você termine ${e.reps_max}${un} sentindo que faria mais 2.`,
    }
  }
  const carga = Math.max(...feitas.map((s) => s.carga_kg ?? 0))
  const naCarga = feitas.filter((s) => (s.carga_kg ?? 0) === carga)
  const menor = Math.min(...naCarga.map(valor))
  const inc = e.exercicio.incremento_kg

  if (naCarga.length >= e.series && menor >= e.reps_max) {
    if (inc === 0 && carga === 0) {
      const passo = tempo ? 5 : 1
      return { carga: null, alvo: menor + passo, motivo: 'subir', texto: `Fechou todas com ${menor}${un}. Hoje tente ${menor + passo}.` }
    }
    const nova = arredondar(carga + (inc || 1), 0.5)
    return { carga: nova, alvo: e.reps_min, motivo: 'subir', texto: `Fechou todas as séries com ${kg(carga)}. Hoje suba para ${kg(nova)}.` }
  }
  const abaixo = naCarga.filter((s) => valor(s) <= e.reps_min - 2).length
  if (carga > 0 && inc > 0 && abaixo >= 2) {
    const nova = Math.max(inc, arredondar(carga * 0.9, inc))
    if (nova < carga) return { carga: nova, alvo: e.reps_min, motivo: 'baixar', texto: `${kg(carga)} ficou pesado da última vez. Volte para ${kg(nova)} e feche a faixa.` }
  }
  const alvo = Math.min(e.reps_max, Math.max(e.reps_min, menor + (tempo ? 5 : 1)))
  return {
    carga: carga || null, alvo, motivo: 'manter',
    texto: carga ? `Mantenha ${kg(carga)} e busque ${alvo}${un} em todas.` : `Busque ${alvo}${un} em todas as séries.`,
  }
}

/** 1RM estimada pela fórmula de Epley; acima de 12 repetições a conta perde a precisão. */
export function umRM(carga: number | null, reps: number | null): number | null {
  if (!carga || !reps || reps > 12) return null
  return carga * (1 + reps / 30)
}

// ---------------------------------------------------------------------------
// Sessão
// ---------------------------------------------------------------------------

export interface Sessao {
  id: string
  pessoa_id: string
  treino_plano_id: string | null
  data: string
  status: 'andamento' | 'feito' | 'pulado'
  nome: string
  inicio: string | null
  minutos: number | null
  met: number | null
  kcal_informada: number | null
  esforco: number | null
  observacao: string | null
}

const CAMPOS_SESSAO = 'id, pessoa_id, treino_plano_id, data, status, nome, inicio, minutos, met, kcal_informada, esforco, observacao'

export async function carregarSessoes(pessoaIds: string[], de: string, ate: string): Promise<Sessao[]> {
  if (!pessoaIds.length) return []
  const { data, error } = await supabase.from('treino_sessao').select(CAMPOS_SESSAO)
    .in('pessoa_id', pessoaIds).gte('data', de).lte('data', ate).order('data', { ascending: false }).order('created_at', { ascending: false }).limit(500)
  if (error) throw error
  return (data as Sessao[]).map((s) => ({
    ...s, met: s.met == null ? null : Number(s.met), kcal_informada: s.kcal_informada == null ? null : Number(s.kcal_informada),
  }))
}

export interface SerieGravada extends SerieFeita { exercicio_id: string; ordem: number; serie: number }

export async function carregarSeriesDaSessao(sessaoId: string): Promise<(SerieGravada & { exercicio: { nome: string; medida: 'reps' | 'segundos' } })[]> {
  const { data, error } = await supabase.from('treino_serie')
    .select('exercicio_id, ordem, serie, carga_kg, reps, segundos, exercicio:exercicio_id(nome, medida)')
    .eq('sessao_id', sessaoId).order('ordem').order('serie')
  if (error) throw error
  return (data as unknown as (SerieGravada & { exercicio: { nome: string; medida: 'reps' | 'segundos' } })[])
    .map((s) => ({ ...s, carga_kg: s.carga_kg == null ? null : Number(s.carga_kg) }))
}

export async function apagarSessao(id: string): Promise<void> {
  const soNoCelular = lerFila().some((x) => x.p_id === id)
  tirarDaFila(id)
  const { error } = await supabase.from('treino_sessao').delete().eq('id', id)
  if (error && !(soNoCelular && semInternet(error))) throw error
}

export interface UltimaVez { data: string; series: SerieFeita[] }

/** A última vez de cada exercício. Junta com o que já estava guardado, para a ficha abrir com as cargas mesmo sem sinal. */
export async function carregarUltimas(pessoaId: string, exercicioIds: string[]): Promise<Record<string, UltimaVez>> {
  if (!exercicioIds.length) return {}
  const chave = 'hf.copia.ultimas.' + pessoaId
  const copia = () => lerLocal<Record<string, UltimaVez>>(chave) ?? {}
  const buscar = async () => {
    const { data, error } = await supabase.rpc('ultimas_series', { p_pessoa: pessoaId, p_exercicios: [...new Set(exercicioIds)] })
    if (error) throw error
    const r: Record<string, UltimaVez> = {}
    for (const l of data as (SerieFeita & { exercicio_id: string; data: string })[]) {
      r[l.exercicio_id] ??= { data: l.data, series: [] }
      r[l.exercicio_id].series.push({ carga_kg: l.carga_kg == null ? null : Number(l.carga_kg), reps: l.reps, segundos: l.segundos })
    }
    gravarLocal(chave, { ...copia(), ...r })
    return r
  }
  // O treino não pode esperar o sinal da academia: passou de 2 s, começa com o que o celular já sabe.
  return comPrazo(buscar().catch((e) => { if (semInternet(e)) return copia(); throw e }), 2000, copia)
}

export interface PontoEvolucao { data: string; carga_max: number | null; um_rm: number | null; volume_kg: number | null; melhor_reps: number | null; melhor_segundos: number | null }

export async function carregarEvolucao(pessoaId: string, exercicioId: string): Promise<PontoEvolucao[]> {
  const { data, error } = await supabase.rpc('evolucao_exercicio', { p_pessoa: pessoaId, p_exercicio: exercicioId })
  if (error) throw error
  const n = (v: unknown) => (v == null ? null : Number(v))
  return (data as PontoEvolucao[]).map((p) => ({ ...p, carga_max: n(p.carga_max), um_rm: n(p.um_rm), volume_kg: n(p.volume_kg) }))
}

export async function carregarSeriesPorGrupo(pessoaId: string, de: string, ate: string): Promise<Map<Grupo, number>> {
  const { data, error } = await supabase.rpc('series_por_grupo', { p_pessoa: pessoaId, p_de: de, p_ate: ate })
  if (error) throw error
  return new Map((data as { grupo: Grupo; series: number }[]).map((x) => [x.grupo, Number(x.series)]))
}

/** Exercícios que a pessoa já fez, dos mais recentes para trás. */
export async function carregarExerciciosFeitos(pessoaId: string): Promise<Exercicio[]> {
  const { data, error } = await supabase.from('treino_serie')
    .select(`exercicio:exercicio_id(${CAMPOS_EXERCICIO}), treino_sessao!inner(pessoa_id, data)`)
    .eq('treino_sessao.pessoa_id', pessoaId).eq('treino_sessao.status', 'feito')
    .order('data', { referencedTable: 'treino_sessao', ascending: false }).limit(1000)
  if (error) throw error
  const m = new Map<string, Exercicio>()
  for (const l of data as unknown as { exercicio: Exercicio }[]) if (!m.has(l.exercicio.id)) m.set(l.exercicio.id, arrumarExercicio(l.exercicio))
  return [...m.values()]
}

// O treino em andamento vive no celular: academia quase sempre tem sinal ruim. Só vai para o banco no fim,
// e o que não subiu fica na fila até ter internet.

export interface SerieEd { carga: string; valor: string; feita: boolean }
export interface ExercicioSessao extends ExercicioDaFicha {
  sugestao: Sugestao
  ultima: UltimaVez | null
  linhas: SerieEd[]
}
export interface SessaoLocal {
  id: string
  pessoaId: string
  treinoId: string | null
  nome: string
  data: string
  inicio: number
  met: number | null
  minutosPlano: number
  exercicios: ExercicioSessao[]
  descanso: { ate: number; total: number } | null
}

interface Pendente { p_id: string; p_pessoa: string; p_sessao: Record<string, unknown>; p_series: SerieGravada[] }

const CHAVE_ATIVA = 'hf.treino.ativo'
const CHAVE_FILA = 'hf.treino.fila'

export const lerSessaoAtiva = () => lerLocal<SessaoLocal>(CHAVE_ATIVA)
export const guardarSessaoAtiva = (s: SessaoLocal | null) => gravarLocal(CHAVE_ATIVA, s)
const lerFila = () => lerLocal<Pendente[]>(CHAVE_FILA) ?? []
const tirarDaFila = (id: string) => gravarLocal(CHAVE_FILA, lerFila().filter((x) => x.p_id !== id))
export const sessoesNaFila = () => lerFila().length

const texto = (n: number | null | undefined) => (n ? String(n).replace('.', ',') : '')

/** Prepara a sessão: cada série já vem com a carga sugerida e as repetições do alvo, para só conferir e marcar. */
export function iniciarSessao(t: Pick<Treino, 'id' | 'nome' | 'atividade' | 'met' | 'minutos' | 'exercicios'> | null, pessoaId: string, ultimas: Record<string, UltimaVez>, agora = Date.now()): SessaoLocal {
  return {
    id: crypto.randomUUID(), pessoaId, treinoId: t?.id ?? null, nome: t ? t.nome ?? t.atividade : 'Treino avulso', data: hojeISO(new Date(agora)),
    inicio: agora, met: t?.met ?? 3.5, minutosPlano: t?.minutos ?? 60, descanso: null,
    exercicios: (t?.exercicios ?? []).map((e) => montarExercicioSessao(e, ultimas[e.exercicio.id] ?? null)),
  }
}

export function montarExercicioSessao(e: ExercicioDaFicha, ultima: UltimaVez | null): ExercicioSessao {
  const sugestao = sugerirCarga(e, ultima?.series ?? [])
  return {
    ...e, ultima, sugestao,
    linhas: Array.from({ length: e.series }, () => ({ carga: texto(sugestao.carga), valor: String(sugestao.alvo), feita: false })),
  }
}

const numero = (s: string) => {
  const n = parseFloat(s.replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? n : null
}

export function seriesFeitas(s: SessaoLocal): SerieGravada[] {
  return s.exercicios.flatMap((e, ordem) => {
    let serie = 0
    return e.linhas.filter((l) => l.feita && (numero(l.valor) ?? 0) > 0).map((l) => {
      const v = Math.round(numero(l.valor)!)
      const tempo = e.exercicio.medida === 'segundos'
      return { exercicio_id: e.exercicio.id, ordem, serie: ++serie, carga_kg: numero(l.carga), reps: tempo ? null : v, segundos: tempo ? v : null }
    })
  })
}

export function minutosDecorridos(s: SessaoLocal, agora = Date.now()): number {
  return Math.max(1, Math.round((agora - s.inicio) / 60000))
}

/** Recordes da sessão: carga maior que a da última vez não basta; compara com tudo que já foi feito. */
export function recordes(s: SessaoLocal, historico: Record<string, PontoEvolucao[]>): { nome: string; texto: string }[] {
  const lista: { nome: string; texto: string }[] = []
  for (const e of s.exercicios) {
    const antes = historico[e.exercicio.id] ?? []
    if (!antes.length) continue
    const feitas = e.linhas.filter((l) => l.feita)
    if (e.exercicio.medida === 'segundos') {
      const melhor = Math.max(0, ...feitas.map((l) => numero(l.valor) ?? 0))
      if (melhor > Math.max(0, ...antes.map((p) => p.melhor_segundos ?? 0))) lista.push({ nome: e.exercicio.nome, texto: `${melhor} s` })
      continue
    }
    const carga = Math.max(0, ...feitas.map((l) => numero(l.carga) ?? 0))
    const cargaAntes = Math.max(0, ...antes.map((p) => p.carga_max ?? 0))
    if (carga > cargaAntes) {
      lista.push({ nome: e.exercicio.nome, texto: kg(carga) })
      continue
    }
    if (!cargaAntes) {
      const reps = Math.max(0, ...feitas.map((l) => numero(l.valor) ?? 0))
      if (reps > Math.max(0, ...antes.map((p) => p.melhor_reps ?? 0))) lista.push({ nome: e.exercicio.nome, texto: `${reps} repetições` })
      continue
    }
    const rm = Math.max(0, ...feitas.map((l) => umRM(numero(l.carga), numero(l.valor)) ?? 0))
    const rmAntes = Math.max(0, ...antes.map((p) => p.um_rm ?? 0))
    if (rm > rmAntes + 0.05 && rmAntes > 0) lista.push({ nome: e.exercicio.nome, texto: `1RM estimada ${kg(Math.round(rm * 10) / 10)}` })
  }
  return lista
}

/** Junta os treinos que ainda estão só no celular, para não parecer que não foram feitos. */
export function comPendentes(sessoes: Sessao[], pessoaId: string, de: string, ate: string): Sessao[] {
  const daFila = lerFila().filter((x) => x.p_pessoa === pessoaId).map((x) => ({ observacao: null, ...x.p_sessao, id: x.p_id, pessoa_id: x.p_pessoa }) as unknown as Sessao)
    .filter((s) => s.data >= de && s.data <= ate)
  const ids = new Set(daFila.map((s) => s.id))
  return daFila.length ? [...daFila, ...sessoes.filter((s) => !ids.has(s.id))] : sessoes
}

async function enviar(p: Pendente): Promise<void> {
  const { error } = await supabase.rpc('salvar_sessao', p)
  if (error) throw error
}

/** Avisa o banco que o treino começou, para o alarme não cobrar no meio dele. Sem sinal, tudo bem. */
export async function avisarInicio(s: SessaoLocal): Promise<void> {
  try {
    await enviar({
      p_id: s.id, p_pessoa: s.pessoaId, p_series: [],
      p_sessao: { treino_plano_id: s.treinoId, data: s.data, status: 'andamento', nome: s.nome, inicio: new Date(s.inicio).toISOString(), met: s.met },
    })
  } catch { /* vai junto no fim */ }
}

export interface FimDeSessao { minutos: number; esforco: number | null; kcal: number | null; observacao: string }

/** Encerra a sessão. Devolve 'enviada', ou 'guardada' quando ficou no celular esperando internet. */
export async function terminarSessao(s: SessaoLocal, fim: FimDeSessao): Promise<'enviada' | 'guardada'> {
  const p: Pendente = {
    p_id: s.id, p_pessoa: s.pessoaId, p_series: seriesFeitas(s),
    p_sessao: {
      treino_plano_id: s.treinoId, data: s.data, status: 'feito', nome: s.nome, inicio: new Date(s.inicio).toISOString(),
      fim: new Date(s.inicio + fim.minutos * 60000).toISOString(), minutos: fim.minutos, met: s.met, kcal_informada: fim.kcal, esforco: fim.esforco,
      observacao: fim.observacao,
    },
  }
  // Vai para a fila antes de enviar: se o app fechar ou o sinal cair no meio, o treino não se perde.
  gravarLocal(CHAVE_FILA, [...lerFila().filter((x) => x.p_id !== p.p_id), p])
  try {
    const fim = await comPrazo<'enviada' | 'guardada'>(enviar(p).then(() => { tirarDaFila(p.p_id); return 'enviada' }), 5000, () => 'guardada')
    guardarSessaoAtiva(null)
    return fim
  } catch (e) {
    if (!semInternet(e)) {
      tirarDaFila(p.p_id)
      throw e
    }
    guardarSessaoAtiva(null)
    return 'guardada'
  }
}

export async function descartarSessao(s: SessaoLocal): Promise<void> {
  guardarSessaoAtiva(null)
  await supabase.from('treino_sessao').delete().eq('id', s.id).eq('status', 'andamento')
}

/** Manda os treinos que ficaram no celular. Devolve quantos subiram. */
export async function enviarFila(): Promise<number> {
  let subiram = 0
  for (const p of lerFila()) {
    try {
      await enviar(p)
      tirarDaFila(p.p_id)
      subiram++
    } catch (e) {
      if (semInternet(e)) break
      console.error('treino guardado não foi aceito', e)
    }
  }
  return subiram
}

export async function marcarTreino(pessoaId: string, t: Treino, data: string, status: 'feito' | 'pulado', valores: { minutos?: number; kcal?: number | null } = {}): Promise<void> {
  const { error } = await supabase.rpc('salvar_sessao', {
    p_id: crypto.randomUUID(), p_pessoa: pessoaId, p_series: [],
    p_sessao: {
      treino_plano_id: t.id, data, status, nome: t.nome ?? t.atividade, met: t.met,
      minutos: status === 'feito' ? valores.minutos ?? t.minutos : null, kcal_informada: status === 'feito' ? valores.kcal ?? t.kcal_informada : null,
    },
  })
  if (error) throw error
}

export async function registrarAvulso(pessoaId: string, a: { data: string; nome: string; minutos: number; met: number | null; kcal: number | null }): Promise<void> {
  const { error } = await supabase.rpc('salvar_sessao', {
    p_id: crypto.randomUUID(), p_pessoa: pessoaId, p_series: [],
    p_sessao: { data: a.data, status: 'feito', nome: a.nome, minutos: a.minutos, met: a.met, kcal_informada: a.kcal },
  })
  if (error) throw error
}

// ---------------------------------------------------------------------------
// Programa montado pelo app
// ---------------------------------------------------------------------------

export type Local = 'academia' | 'halteres' | 'corpo'
export type Nivel = 'iniciante' | 'intermediario'

export const LOCAIS: { valor: Local; nome: string; desc: string }[] = [
  { valor: 'academia', nome: 'Academia', desc: 'Barra, máquinas e polias.' },
  { valor: 'halteres', nome: 'Em casa com halteres', desc: 'Halteres e um banco ou cadeira firme.' },
  { valor: 'corpo', nome: 'Só o peso do corpo', desc: 'Sem equipamento nenhum.' },
]

type Vaga =
  | 'supino' | 'inclinado' | 'peito_iso' | 'puxada' | 'remada' | 'ombro' | 'lateral' | 'ombro_tras' | 'biceps' | 'triceps'
  | 'agachar' | 'quadriceps' | 'stiff' | 'flexora' | 'gluteo' | 'panturrilha' | 'core'

/** Para cada movimento, os exercícios por lugar; a segunda vez na semana usa o seguinte, para variar. */
const VAGAS: Record<Vaga, { composto: boolean } & Record<Local, string[]>> = {
  supino: { composto: true, academia: ['supino_reto_barra', 'supino_maquina', 'supino_reto_halteres'], halteres: ['supino_reto_halteres', 'supino_inclinado_halteres'], corpo: ['flexao', 'flexao_inclinada'] },
  inclinado: { composto: true, academia: ['supino_inclinado_halteres', 'supino_inclinado_barra'], halteres: ['supino_inclinado_halteres', 'crucifixo_halteres'], corpo: ['flexao_inclinada', 'flexao'] },
  peito_iso: { composto: false, academia: ['crucifixo_maquina', 'crossover'], halteres: ['crucifixo_halteres'], corpo: ['flexao_inclinada'] },
  puxada: { composto: true, academia: ['puxada_frente', 'puxada_neutra'], halteres: ['remada_unilateral'], corpo: ['remada_invertida'] },
  remada: { composto: true, academia: ['remada_baixa', 'remada_maquina', 'remada_unilateral'], halteres: ['remada_unilateral'], corpo: ['remada_invertida', 'super_homem'] },
  ombro: { composto: true, academia: ['desenvolvimento_halteres', 'desenvolvimento_maquina'], halteres: ['desenvolvimento_halteres'], corpo: ['flexao_pike'] },
  lateral: { composto: false, academia: ['elevacao_lateral', 'elevacao_lateral_cabo'], halteres: ['elevacao_lateral'], corpo: ['flexao_pike'] },
  ombro_tras: { composto: false, academia: ['crucifixo_inverso', 'face_pull'], halteres: ['crucifixo_inverso_halteres'], corpo: ['super_homem'] },
  biceps: { composto: false, academia: ['rosca_alternada', 'rosca_cabo', 'rosca_direta'], halteres: ['rosca_alternada', 'rosca_martelo'], corpo: ['remada_invertida'] },
  triceps: { composto: false, academia: ['triceps_corda', 'triceps_testa', 'triceps_barra_cabo'], halteres: ['triceps_frances'], corpo: ['mergulho_banco', 'flexao_fechada'] },
  agachar: { composto: true, academia: ['leg_press', 'agachamento_livre', 'hack'], halteres: ['agachamento_goblet', 'bulgaro'], corpo: ['agachamento_corpo', 'subida_banco'] },
  quadriceps: { composto: false, academia: ['cadeira_extensora', 'afundo_halteres'], halteres: ['afundo_halteres', 'bulgaro'], corpo: ['afundo_corpo', 'subida_banco'] },
  stiff: { composto: true, academia: ['stiff_halteres', 'stiff_barra'], halteres: ['stiff_halteres'], corpo: ['ponte_uma_perna'] },
  flexora: { composto: false, academia: ['mesa_flexora', 'cadeira_flexora'], halteres: ['stiff_halteres'], corpo: ['ponte_uma_perna', 'flexao_nordica'] },
  gluteo: { composto: false, academia: ['elevacao_pelvica', 'cadeira_abdutora'], halteres: ['elevacao_pelvica_halter'], corpo: ['ponte_gluteo'] },
  panturrilha: { composto: false, academia: ['panturrilha_em_pe', 'panturrilha_sentado'], halteres: ['panturrilha_halteres'], corpo: ['panturrilha_corpo'] },
  core: { composto: false, academia: ['prancha', 'abdominal_cabo', 'dead_bug'], halteres: ['prancha', 'abdominal_supra', 'dead_bug'], corpo: ['prancha', 'abdominal_supra', 'elevacao_pernas'] },
}

/** Em ordem de importância: com menos tempo, corta do fim. */
const DIAS_TREINO: Record<string, { nome: string; vagas: Vaga[] }> = {
  corpo_a: { nome: 'Corpo todo 1', vagas: ['agachar', 'supino', 'remada', 'stiff', 'ombro', 'core', 'triceps', 'panturrilha'] },
  corpo_b: { nome: 'Corpo todo 2', vagas: ['agachar', 'puxada', 'inclinado', 'flexora', 'lateral', 'biceps', 'core', 'gluteo'] },
  corpo_c: { nome: 'Corpo todo 3', vagas: ['supino', 'remada', 'quadriceps', 'gluteo', 'ombro_tras', 'panturrilha', 'triceps', 'biceps'] },
  superior: { nome: 'Superiores', vagas: ['supino', 'puxada', 'ombro', 'remada', 'peito_iso', 'triceps', 'biceps', 'lateral'] },
  inferior: { nome: 'Inferiores', vagas: ['agachar', 'stiff', 'quadriceps', 'flexora', 'panturrilha', 'core', 'gluteo'] },
  empurrar: { nome: 'Peito, ombro e tríceps', vagas: ['supino', 'inclinado', 'ombro', 'lateral', 'triceps', 'peito_iso'] },
  puxar: { nome: 'Costas e bíceps', vagas: ['puxada', 'remada', 'ombro_tras', 'biceps', 'core'] },
  pernas: { nome: 'Pernas', vagas: ['agachar', 'stiff', 'quadriceps', 'flexora', 'gluteo', 'panturrilha'] },
}

/** Cada músculo grande aparece pelo menos duas vezes por semana, em qualquer divisão. */
const DIVISOES: Record<number, string[]> = {
  1: ['corpo_a'],
  2: ['corpo_a', 'corpo_b'],
  3: ['corpo_a', 'corpo_b', 'corpo_c'],
  4: ['superior', 'inferior', 'superior', 'inferior'],
  5: ['superior', 'inferior', 'empurrar', 'puxar', 'pernas'],
  6: ['empurrar', 'puxar', 'pernas', 'empurrar', 'puxar', 'pernas'],
}

export const DIAS_PADRAO: Record<number, number[]> = { 1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6] }

export interface PedidoPrograma { dias: number[]; local: Local; nivel: Nivel; minutos: number }
export interface FichaMontada { nome: string; dia: number; exercicios: ExercicioDaFicha[] }

const semanaSegDom = (d: number) => (d + 6) % 7

/** Monta uma ficha por dia escolhido (até 6), com séries, faixa de repetições e descanso. */
export function montarPrograma(p: PedidoPrograma, catalogo: Exercicio[]): FichaMontada[] {
  const porCodigo = new Map(catalogo.filter((e) => e.codigo).map((e) => [e.codigo as string, e]))
  const dias = [...new Set(p.dias)].sort((a, b) => semanaSegDom(a) - semanaSegDom(b)).slice(0, 6)
  const usos = new Map<Vaga, number>()
  const limite = p.minutos <= 35 ? 4 : p.minutos <= 45 ? 5 : p.minutos <= 60 ? 7 : 8
  return dias.map((dia, i) => {
    const modelo = DIAS_TREINO[DIVISOES[dias.length][i]]
    const exercicios: ExercicioDaFicha[] = []
    for (const v of modelo.vagas) {
      if (exercicios.length >= limite) break
      const vaga = VAGAS[v]
      let codigos = vaga[p.local]
      // Quem já treina começa pelo agachamento livre; quem está começando, pelo leg press.
      if (v === 'agachar' && p.local === 'academia' && p.nivel === 'intermediario') codigos = ['agachamento_livre', 'leg_press', 'hack']
      const uso = usos.get(v) ?? 0
      const ex = codigos.map((_, k) => porCodigo.get(codigos[(uso + k) % codigos.length]))
        .find((e): e is Exercicio => !!e && !exercicios.some((x) => x.exercicio.id === e.id))
      if (!ex) continue
      usos.set(v, uso + 1)
      exercicios.push({ exercicio: ex, observacao: null, ...prescrever(ex, vaga.composto, p.nivel) })
    }
    const letra = String.fromCharCode(65 + i)
    return { nome: `${letra} · ${modelo.nome}`, dia, exercicios }
  })
}

function prescrever(e: Exercicio, composto: boolean, nivel: Nivel): Pick<ExercicioDaFicha, 'series' | 'reps_min' | 'reps_max' | 'descanso_s'> {
  if (e.medida === 'segundos') return { series: 3, reps_min: nivel === 'iniciante' ? 20 : 30, reps_max: nivel === 'iniciante' ? 40 : 60, descanso_s: 45 }
  if (e.incremento_kg === 0) return { series: 3, reps_min: 8, reps_max: nivel === 'iniciante' ? 15 : 20, descanso_s: 75 }
  if (composto) return nivel === 'iniciante' ? { series: 3, reps_min: 8, reps_max: 12, descanso_s: 90 } : { series: 4, reps_min: 6, reps_max: 10, descanso_s: 120 }
  return { series: 3, reps_min: 10, reps_max: 15, descanso_s: 60 }
}

/** Quanto tempo a ficha leva: 40 s por série mais o descanso, com 6 min de aquecimento. */
export function minutosDaFicha(exercicios: Pick<ExercicioDaFicha, 'series' | 'descanso_s'>[]): number {
  const s = exercicios.reduce((t, e) => t + e.series * (40 + e.descanso_s) + 60, 0)
  return Math.max(10, Math.round((s / 60 + 6) / 5) * 5)
}
