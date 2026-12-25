// Alarmes: os próprios (pesagem, medidas, água, compras, resumo da semana e lembretes) e os que vivem nas refeições,
// nos treinos e nos suplementos. Quem dispara é o banco (avisos_devidos), a cada minuto.
import { nomeTipo, type PlanoRefeicao } from './dados'
import { nomeTreino, type Treino } from './semana'
import { supabase } from './supabase'

export type TipoAlarme = 'pesagem' | 'medidas' | 'agua' | 'compras' | 'semana' | 'personalizado'

export interface Alarme {
  id: string
  pessoa_id: string
  tipo: TipoAlarme
  nome: string | null
  horas: string[]
  dias: number[]
  ativo: boolean
}

export interface Suplemento {
  id: string
  pessoa_id: string
  nome: string
  dose: number | null
  unidade: string | null
  horas: string[]
  dias: number[]
  avisar: boolean
}

export const TODOS_OS_DIAS = [0, 1, 2, 3, 4, 5, 6]
const curta = (h: string) => h.slice(0, 5)
const emMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))
const deMin = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** De quanto em quanto tempo lembrar da água, do primeiro ao último horário (até 24 avisos). */
export function horasDeAgua(de: string, ate: string, intervaloMin: number): string[] {
  const lista: string[] = []
  for (let m = emMin(de); m <= emMin(ate) && lista.length < 24; m += Math.max(30, intervaloMin)) lista.push(deMin(m))
  return lista
}

export function lerAgua(horas: string[]): { de: string; ate: string; intervalo: number } {
  const h = [...horas].sort()
  return { de: h[0] ?? '08:00', ate: h[h.length - 1] ?? '20:00', intervalo: h.length > 1 ? emMin(h[1]) - emMin(h[0]) : 120 }
}

export const PADRAO: Record<Exclude<TipoAlarme, 'personalizado'>, { horas: string[]; dias: number[] }> = {
  pesagem: { horas: ['07:00'], dias: [1, 3, 5] },
  medidas: { horas: ['08:00'], dias: [6] },
  agua: { horas: horasDeAgua('08:00', '20:00', 120), dias: TODOS_OS_DIAS },
  compras: { horas: ['09:00'], dias: [6] },
  semana: { horas: ['20:00'], dias: [0] },
}

export async function carregarAlarmes(pessoaIds: string[]): Promise<Alarme[]> {
  if (!pessoaIds.length) return []
  const { data, error } = await supabase.from('alarme').select('id, pessoa_id, tipo, nome, horas, dias, ativo').in('pessoa_id', pessoaIds).order('created_at')
  if (error) throw error
  return (data as Alarme[]).map((a) => ({ ...a, horas: a.horas.map(curta).sort() }))
}

export async function salvarAlarme(a: Omit<Alarme, 'id'> & { id: string | null }): Promise<void> {
  const { id, ...v } = a
  const valores = { ...v, horas: [...new Set(v.horas)].sort(), dias: [...v.dias].sort() }
  const { error } = id ? await supabase.from('alarme').update(valores).eq('id', id) : await supabase.from('alarme').insert(valores)
  if (error) throw error
}

export async function apagarAlarme(id: string): Promise<void> {
  const { error } = await supabase.from('alarme').delete().eq('id', id)
  if (error) throw error
}

/** Liga os alarmes recomendados que a pessoa ainda não tem; não mexe nos que ela já configurou. */
export async function ligarRecomendados(pessoaId: string, tipos: (keyof typeof PADRAO)[], horas: Partial<Record<keyof typeof PADRAO, { horas: string[]; dias: number[] }>> = {}): Promise<void> {
  const atuais = await carregarAlarmes([pessoaId])
  for (const tipo of tipos) {
    const atual = atuais.find((a) => a.tipo === tipo)
    const v = horas[tipo] ?? (atual ? { horas: atual.horas, dias: atual.dias } : PADRAO[tipo])
    await salvarAlarme({ id: atual?.id ?? null, pessoa_id: pessoaId, tipo, nome: null, ativo: true, ...v })
  }
}

export async function carregarSuplementos(pessoaIds: string[], hoje: string): Promise<Suplemento[]> {
  if (!pessoaIds.length) return []
  const { data, error } = await supabase.from('suplemento_uso').select('id, pessoa_id, nome, dose, unidade, horas, dias, avisar')
    .in('pessoa_id', pessoaIds).or(`fim.is.null,fim.gte.${hoje}`).order('nome')
  if (error) throw error
  return (data as Suplemento[]).map((s) => ({ ...s, dose: s.dose == null ? null : Number(s.dose), horas: s.horas.map(curta).sort() }))
}

export async function salvarSuplemento(s: Omit<Suplemento, 'id'> & { id: string | null; inicio?: string }): Promise<void> {
  const { id, ...v } = s
  const valores = { ...v, horas: [...new Set(v.horas)].sort(), dias: [...v.dias].sort() }
  const { error } = id ? await supabase.from('suplemento_uso').update(valores).eq('id', id) : await supabase.from('suplemento_uso').insert(valores)
  if (error) throw error
}

/** Parou de tomar: encerra ontem, para o histórico continuar. */
export async function encerrarSuplemento(id: string, ontem: string): Promise<void> {
  const { error } = await supabase.from('suplemento_uso').update({ fim: ontem }).eq('id', id)
  if (error) throw error
}

export interface Tomado { suplemento_id: string; hora: string }

export async function carregarTomados(suplementoIds: string[], data: string): Promise<Tomado[]> {
  if (!suplementoIds.length) return []
  const { data: l, error } = await supabase.from('suplemento_tomado').select('suplemento_id, hora').in('suplemento_id', suplementoIds).eq('data', data)
  if (error) throw error
  return (l as Tomado[]).map((t) => ({ ...t, hora: curta(t.hora) }))
}

export async function marcarTomado(suplementoId: string, data: string, hora: string, tomou: boolean): Promise<void> {
  const { error } = tomou
    ? await supabase.from('suplemento_tomado').upsert({ suplemento_id: suplementoId, data, hora }, { onConflict: 'suplemento_id,data,hora' })
    : await supabase.from('suplemento_tomado').delete().eq('suplemento_id', suplementoId).eq('data', data).eq('hora', hora)
  if (error) throw error
}

/** Aparelhos que recebem avisos, por pessoa da família. */
export async function carregarAparelhos(): Promise<Map<string, number>> {
  const { data, error } = await supabase.rpc('avisos_da_familia')
  if (error) throw error
  return new Map((data as { pessoa_id: string; aparelhos: number }[]).map((x) => [x.pessoa_id, Number(x.aparelhos)]))
}

export function descreverDose(s: Pick<Suplemento, 'dose' | 'unidade'>): string {
  return s.dose ? `${s.dose.toLocaleString('pt-BR')} ${s.unidade ?? ''}`.trim() : ''
}

export interface AlarmeDoDia { hora: string; texto: string }

const NOMES: Record<Exclude<TipoAlarme, 'personalizado'>, string> = {
  pesagem: 'Pesagem', medidas: 'Medidas do corpo', agua: 'Água', compras: 'Compra da semana', semana: 'Resumo da semana',
}

/** Tudo que toca num dia da semana, em ordem de horário, para a pessoa conferir. */
export function alarmesDoDia(dow: number, x: {
  refeicoes: Pick<PlanoRefeicao, 'tipo' | 'nome' | 'hora' | 'dias' | 'avisar'>[]; treinos: Pick<Treino, 'nome' | 'atividade' | 'hora' | 'dias' | 'avisar' | 'antecedencia_min'>[]
  suplementos: Suplemento[]; alarmes: Alarme[]; resumo: string | null
}): AlarmeDoDia[] {
  const lista: AlarmeDoDia[] = []
  for (const r of x.refeicoes) if (r.avisar && r.dias.includes(dow)) lista.push({ hora: curta(r.hora), texto: r.nome ?? nomeTipo(r.tipo) })
  for (const t of x.treinos) if (t.avisar && t.hora && t.dias.includes(dow)) lista.push({ hora: deMin((emMin(t.hora) - t.antecedencia_min + 1440) % 1440), texto: `Treino: ${nomeTreino(t)}${t.antecedencia_min ? ` às ${curta(t.hora)}` : ''}` })
  for (const s of x.suplementos) if (s.avisar && s.dias.includes(dow)) for (const h of s.horas) lista.push({ hora: h, texto: s.nome })
  for (const a of x.alarmes) if (a.ativo && a.dias.includes(dow)) for (const h of a.horas) lista.push({ hora: h, texto: a.tipo === 'personalizado' ? a.nome ?? 'Lembrete' : NOMES[a.tipo] })
  if (x.resumo) lista.push({ hora: curta(x.resumo), texto: 'Resumo do dia' })
  return lista.sort((a, b) => a.hora.localeCompare(b.hora) || a.texto.localeCompare(b.texto, 'pt-BR'))
}
