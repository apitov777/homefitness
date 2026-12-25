// O que se marca no dia além da comida: água e suplementos.
import { supabase } from './supabase'
import type { Suplemento } from './alarmes'

export interface Copo { id: string; ml: number }

export async function carregarAgua(pessoaId: string, data: string): Promise<Copo[]> {
  const { data: l, error } = await supabase.from('agua_registro').select('id, ml').eq('pessoa_id', pessoaId).eq('data', data).order('created_at')
  if (error) throw error
  return l as Copo[]
}

export async function registrarAgua(pessoaId: string, data: string, ml: number): Promise<Copo> {
  const { data: l, error } = await supabase.from('agua_registro').insert({ pessoa_id: pessoaId, data, ml }).select('id, ml').single()
  if (error) throw error
  return l as Copo
}

export async function apagarAgua(id: string): Promise<void> {
  const { error } = await supabase.from('agua_registro').delete().eq('id', id)
  if (error) throw error
}

export interface Tomado { suplemento_id: string; hora: string }

export async function carregarTomados(suplementoIds: string[], data: string): Promise<Tomado[]> {
  if (!suplementoIds.length) return []
  const { data: l, error } = await supabase.from('suplemento_tomado').select('suplemento_id, hora').in('suplemento_id', suplementoIds).eq('data', data)
  if (error) throw error
  return (l as Tomado[]).map((t) => ({ ...t, hora: t.hora.slice(0, 5) }))
}

export async function marcarTomado(suplementoId: string, data: string, hora: string, tomou: boolean): Promise<void> {
  const { error } = tomou
    ? await supabase.from('suplemento_tomado').upsert({ suplemento_id: suplementoId, data, hora }, { onConflict: 'suplemento_id,data,hora' })
    : await supabase.from('suplemento_tomado').delete().eq('suplemento_id', suplementoId).eq('data', data).eq('hora', hora)
  if (error) throw error
}

export interface Dose { suplemento: Suplemento; hora: string; tomada: boolean }

/** As doses de um dia da semana, em ordem de horário; quem não tem horário marcado aparece uma vez, ao meio-dia. */
export function dosesDoDia(suplementos: Suplemento[], tomados: Tomado[], dow: number): Dose[] {
  return suplementos.filter((s) => s.dias.includes(dow))
    .flatMap((s) => (s.horas.length ? s.horas : ['12:00']).map((hora) => ({ suplemento: s, hora, tomada: tomados.some((t) => t.suplemento_id === s.id && t.hora === hora) })))
    .sort((a, b) => a.hora.localeCompare(b.hora) || a.suplemento.nome.localeCompare(b.suplemento.nome, 'pt-BR'))
}

/** Cumprimento pela hora. */
export function saudacao(h: number): string {
  return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}
