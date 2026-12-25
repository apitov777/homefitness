// Pesagem: tendência, ritmo contra o esperado pela meta e quando mexer nas calorias.
import { calcular, idadeEm, type ResultadoCalculo } from './calc'
import { somarDias, type Meta, type Pessoa } from './dados'
import { diasDesde } from './grafico'
import { supabase } from './supabase'

export interface Medida {
  id: string
  data: string
  peso_kg: number | null
  gordura_pct: number | null
  cintura_cm: number | null
  quadril_cm: number | null
  peito_cm: number | null
  braco_cm: number | null
  coxa_cm: number | null
}
export type CampoMedida = Exclude<keyof Medida, 'id' | 'data'>

export const CAMPOS_CORPO: { campo: CampoMedida; nome: string; unidade: string; dica: string; min: number; max: number }[] = [
  { campo: 'cintura_cm', nome: 'Cintura', unidade: 'cm', dica: 'Na altura do umbigo, soltando o ar.', min: 40, max: 220 },
  { campo: 'quadril_cm', nome: 'Quadril', unidade: 'cm', dica: 'Na parte mais larga.', min: 50, max: 220 },
  { campo: 'peito_cm', nome: 'Peito', unidade: 'cm', dica: 'Na linha dos mamilos.', min: 50, max: 220 },
  { campo: 'braco_cm', nome: 'Braço', unidade: 'cm', dica: 'No meio do braço, contraído, sempre o mesmo lado.', min: 15, max: 80 },
  { campo: 'coxa_cm', nome: 'Coxa', unidade: 'cm', dica: 'No meio da coxa, sempre o mesmo lado.', min: 25, max: 120 },
  { campo: 'gordura_pct', nome: 'Gordura', unidade: '%', dica: 'Da balança de bioimpedância ou da avaliação física.', min: 3, max: 65 },
]

const TODOS: CampoMedida[] = ['peso_kg', ...CAMPOS_CORPO.map((c) => c.campo)]

/** Da mais antiga para a mais nova. */
export async function carregarMedidas(pessoaId: string): Promise<Medida[]> {
  const { data, error } = await supabase.from('medida_corporal').select('id, data, ' + TODOS.join(', '))
    .eq('pessoa_id', pessoaId).order('data', { ascending: false }).limit(1000)
  if (error) throw error
  return (data as unknown as Medida[]).map((m) => {
    const r = { ...m }
    for (const c of TODOS) r[c] = m[c] == null ? null : Number(m[c])
    return r
  }).reverse()
}

/** O último valor de cada campo que o cadastro usa; nem toda linha tem todos (um dia só com a fita, por exemplo). */
export async function ultimosDoCorpo(pessoaId: string): Promise<Record<'peso_kg' | 'gordura_pct' | 'cintura_cm', number | null>> {
  const ms = (await carregarMedidas(pessoaId)).reverse()
  const u = (c: CampoMedida) => ms.find((m) => m[c] != null)?.[c] ?? null
  return { peso_kg: u('peso_kg'), gordura_pct: u('gordura_pct'), cintura_cm: u('cintura_cm') }
}

/** Grava só os campos passados; o que já estava no dia continua. */
export async function salvarMedida(pessoaId: string, data: string, valores: Partial<Record<CampoMedida, number | null>>): Promise<void> {
  const { error } = await supabase.from('medida_corporal').upsert({ pessoa_id: pessoaId, data, ...valores }, { onConflict: 'pessoa_id,data' })
  if (error) throw error
}

/** Tira campos de um dia; se não sobrar nada, apaga a linha. */
export async function tirarCampos(m: Medida, campos: CampoMedida[]): Promise<void> {
  const sobra = TODOS.some((c) => !campos.includes(c) && m[c] != null)
  const { error } = sobra
    ? await supabase.from('medida_corporal').update(Object.fromEntries(campos.map((c) => [c, null]))).eq('id', m.id)
    : await supabase.from('medida_corporal').delete().eq('id', m.id)
  if (error) throw error
}

export interface PontoPeso { data: string; valor: number; bruto: number }

/** Cada pesagem com a média dos 7 dias até ela: é a média que mostra a direção; o dia oscila com água e sal. */
export function tendencia(medidas: Pick<Medida, 'data' | 'peso_kg'>[]): PontoPeso[] {
  const ps = medidas.filter((m): m is { data: string; peso_kg: number } => m.peso_kg != null)
  return ps.map((m) => {
    const de = somarDias(m.data, -6)
    const janela = ps.filter((x) => x.data >= de && x.data <= m.data)
    return { data: m.data, bruto: m.peso_kg, valor: janela.reduce((s, x) => s + x.peso_kg, 0) / janela.length }
  })
}

export interface Ritmo { kgSemana: number; pesagens: number; dias: number }

const mediana = (xs: number[]) => {
  const o = [...xs].sort((a, b) => a - b)
  const m = o.length >> 1
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
}

/**
 * Ritmo das últimas 4 semanas: a mediana das inclinações entre todos os pares de pesagens (Theil–Sen). Um dia fora da
 * curva, depois de um churrasco, não muda o resultado. Precisa de 4 pesagens em pelo menos 10 dias.
 */
export function ritmo(medidas: Pick<Medida, 'data' | 'peso_kg'>[], hoje: string): Ritmo | null {
  const de = somarDias(hoje, -27)
  const ps = medidas.filter((m) => m.peso_kg != null && m.data >= de && m.data <= hoje).map((m) => ({ x: diasDesde(m.data, de), y: m.peso_kg as number }))
  if (ps.length < 4) return null
  const dias = ps[ps.length - 1].x - ps[0].x
  if (dias < 10) return null
  const incl = mediana(ps.flatMap((p, i) => ps.slice(i + 1).map((q) => (q.y - p.y) / (q.x - p.x))))
  return { kgSemana: incl * 7, pesagens: ps.length, dias }
}

const KCAL_POR_KG = 7700

/** kg por semana que a meta deveria render: a diferença entre comer e gastar, a 7.700 kcal por kg. */
export function ritmoEsperado(meta: Pick<Meta, 'kcal' | 'tdee_kcal'>): number | null {
  return meta.tdee_kcal ? ((Number(meta.kcal) - Number(meta.tdee_kcal)) * 7) / KCAL_POR_KG : null
}

export interface Avaliacao {
  situacao: 'no_ritmo' | 'acima' | 'abaixo'
  esperado: number
  /** Nova meta sugerida; nula quando está no ritmo, a meta é recente ou não dá para mexer com segurança. */
  novaKcal: number | null
  motivoSemAjuste: 'recente' | 'limite' | null
}

/**
 * Compara o ritmo real com o esperado, com folga de 0,25% do peso por semana. Fora disso por duas semanas de meta,
 * sugere mexer de 100 a 150 kcal por dia, nunca abaixo da TMB nem com déficit acima de 25% do gasto.
 */
export function avaliarRitmo(r: Ritmo, meta: Meta, peso: number, hoje: string): Avaliacao | null {
  const esperado = ritmoEsperado(meta)
  if (esperado == null) return null
  const dif = r.kgSemana - esperado
  if (Math.abs(dif) <= peso * 0.0025) return { situacao: 'no_ritmo', esperado, novaKcal: null, motivoSemAjuste: null }
  const situacao = dif > 0 ? 'acima' : 'abaixo'
  if (diasDesde(hoje, meta.inicio) < 14) return { situacao, esperado, novaKcal: null, motivoSemAjuste: 'recente' }
  const passo = Math.round(Math.min(150, Math.max(100, (Math.abs(dif) * KCAL_POR_KG) / 7)) / 10) * 10
  const piso = Math.ceil(Math.max(Number(meta.tmb_kcal ?? 0), Number(meta.tdee_kcal) * 0.75))
  const nova = Math.max(piso, Math.round(Number(meta.kcal) + (dif > 0 ? -passo : passo)))
  if (Math.abs(nova - Number(meta.kcal)) < 40) return { situacao, esperado, novaKcal: null, motivoSemAjuste: 'limite' }
  return { situacao, esperado, novaKcal: nova, motivoSemAjuste: null }
}

/** Quanto a meta já foi ajustada pela balança; fica anotado no método, "mifflin-st-jeor ajuste(-120)". */
export function ajusteDaMeta(meta: Pick<Meta, 'metodo'>): number {
  return Number(/ajuste\((-?\d+)\)/.exec(meta.metodo ?? '')?.[1] ?? 0)
}
const metodoCom = (metodo: string, ajuste: number) => metodo.replace(/ ajuste\(-?\d+\)/, '') + (ajuste ? ` ajuste(${ajuste})` : '')

export type NovaMeta = Pick<ResultadoCalculo, 'tmbKcal' | 'tdeeKcal' | 'kcal' | 'proteinaG' | 'carboidratoG' | 'gorduraG' | 'fibraG' | 'aguaMl'> & { metodo: string }

/** A mesma meta com outras calorias: proteína e gordura ficam, a diferença vai para o carboidrato. */
export function metaComKcal(meta: Meta, kcal: number): NovaMeta {
  const dif = kcal - Number(meta.kcal)
  return {
    tmbKcal: Number(meta.tmb_kcal), tdeeKcal: Number(meta.tdee_kcal), kcal, proteinaG: Number(meta.proteina_g), gorduraG: Number(meta.gordura_g),
    carboidratoG: Math.max(0, Math.round(Number(meta.carboidrato_g) + dif / 4)), fibraG: Math.round((14 * kcal) / 1000), aguaMl: Number(meta.agua_ml),
    metodo: metodoCom(meta.metodo ?? 'mifflin-st-jeor', ajusteDaMeta(meta) + dif),
  }
}

/** A conta do cadastro com o peso de agora. */
export function calcularPara(p: Pessoa, pesoKg: number | null, gorduraPct: number | null = null): ResultadoCalculo | null {
  if (!p.sexo || !p.data_nascimento || !p.altura_cm || !p.nivel_atividade || !p.objetivo || !pesoKg) return null
  return calcular({ sexo: p.sexo, idade: idadeEm(p.data_nascimento), pesoKg, alturaCm: Number(p.altura_cm), atividade: p.nivel_atividade, objetivo: p.objetivo, gorduraPct })
}

/**
 * A meta ainda vale? Não, quando o peso andou 4% desde que ela foi feita ou quando o cadastro de hoje dá outra conta
 * (mudou o nível de atividade ou o objetivo). Devolve a meta refeita, mantendo o ajuste da balança.
 */
export function metaRefeita(p: Pessoa, medidas: Medida[], meta: Meta | undefined): { nova: NovaMeta; motivo: 'peso' | 'cadastro' } | null {
  if (!meta?.tdee_kcal) return null
  const t = tendencia(medidas)
  if (!t.length) return null
  const peso = t[t.length - 1].valor
  const gordura = [...medidas].reverse().find((m) => m.gordura_pct != null)?.gordura_pct ?? null
  const calc = calcularPara(p, Math.round(peso * 10) / 10, gordura)
  if (!calc) return null
  const antes = [...t].reverse().find((x) => x.data <= meta.inicio)?.valor ?? t[0].valor
  const ajuste = ajusteDaMeta(meta)
  const mudouPeso = Math.abs(peso / antes - 1) >= 0.04
  const mudouConta = Math.abs(calc.tdeeKcal / Number(meta.tdee_kcal) - 1) > 0.05 || (!ajuste && Math.abs(calc.kcal / Number(meta.kcal) - 1) > 0.05)
  if (!mudouPeso && !mudouConta) return null
  const kcal = Math.max(calc.tmbKcal, Math.ceil(calc.tdeeKcal * 0.75), calc.kcal + ajuste)
  const nova: NovaMeta = { ...calc, kcal, carboidratoG: Math.max(0, Math.round(calc.carboidratoG + (kcal - calc.kcal) / 4)), metodo: metodoCom(calc.metodo, kcal - calc.kcal) }
  return { nova, motivo: mudouPeso ? 'peso' : 'cadastro' }
}

/** Semanas até o peso desejado no ritmo atual; nula se não está indo para lá ou se passa de 2 anos. */
export function semanasAteMeta(peso: number, alvo: number, kgSemana: number): number | null {
  const falta = alvo - peso
  if (Math.abs(falta) < 0.3) return 0
  if (Math.abs(kgSemana) < 0.05 || Math.sign(falta) !== Math.sign(kgSemana)) return null
  const s = falta / kgSemana
  return s > 104 ? null : Math.ceil(s)
}

// ---------------------------------------------------------------------------
// Relatório da semana
// ---------------------------------------------------------------------------

export interface Resumo {
  dias_registrados: number
  dias_na_meta: number
  kcal_media: number | null
  kcal_meta_media: number | null
  proteina_media: number | null
  proteina_meta: number | null
  treinos_feitos: number
  treinos_previstos: number
  minutos_treino: number
  agua_media_ml: number | null
  pesagens: number
  peso_medio: number | null
  peso_medio_anterior: number | null
}

export async function carregarResumo(pessoaId: string, de: string, ate: string): Promise<Resumo> {
  const { data, error } = await supabase.rpc('resumo_periodo', { p_pessoa: pessoaId, p_de: de, p_ate: ate }).single()
  if (error) throw error
  return Object.fromEntries(Object.entries(data as Record<string, unknown>).map(([k, v]) => [k, v == null ? null : Number(v)])) as unknown as Resumo
}
