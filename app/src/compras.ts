// Compra da semana: o que comprar no fim de semana para seguir as dietas do plano na semana seguinte.
// A lista é calculada aqui; no banco ficam só as marcações da família (já peguei, opção escolhida).
import { supabase } from './supabase'
import { hojeISO, somarDias, type PlanoItem } from './dados'
import { comCopia, gravarLocal, lerLocal, semInternet } from './local'
import { inicioSemana, type RefeicaoDoDia } from './semana'

/** A segunda-feira da semana que vem (no domingo, é amanhã). */
export function proximaSemana(hoje = hojeISO()): string {
  return inicioSemana(somarDias(hoje, 7))
}

/** Plano refeição → opção escolhida para a semana (sem escolha = A). */
export type Escolhas = Record<string, string>

/**
 * Os itens que a refeição vai usar naquele dia: o cardápio do dia, se a Semana montou um;
 * senão a opção escolhida para a semana; senão a A.
 */
export function itensParaComprar(r: RefeicaoDoDia, escolhas: Escolhas): PlanoItem[] {
  if (r.dia) return r.itens
  const opcao = r.plano.plano_opcao.find((o) => o.id === escolhas[r.plano.id])
  return opcao ? opcao.plano_opcao_item : r.plano.plano_item
}

/** Letra da opção: A é a de sempre (ordem 0), B é a ordem 1… */
export function letraOpcao(ordem: number): string {
  return String.fromCharCode(65 + ordem)
}

export interface Medida { nome: string; g: number }

/** Na TBCA a "unidade média" destes é um prato servido: não ajuda no mercado. */
const SEM_UNIDADE = /^(macarrão|lasanha|nhoque|arroz)\b/i

/** "≈ 7 unidades", quando o alimento tem a medida caseira de uma unidade; arredonda para cima. */
export function emUnidades(gramas: number, medidas: Medida[] | null | undefined, nome = ''): string | null {
  if (SEM_UNIDADE.test(nome)) return null
  const m = (medidas ?? []).find((x) => /^unidade/i.test(x.nome) && Number(x.g) > 0)
  if (!m) return null
  const n = Math.ceil(gramas / Number(m.g) - 0.05)
  if (n < 1) return null
  return `≈ ${n} ${n === 1 ? 'unidade' : 'unidades'}`
}

/** O peso da tabela é o do alimento pronto: cru, a quantidade muda. */
export function pesoPronto(nome: string): boolean {
  return /\b(cozid[oa]s?|grelhad[oa]s?|assad[oa]s?|frit[oa]s?|refogad[oa]s?)\b/i.test(nome)
}

// ---------------------------------------------------------------------------
// Banco: marcações da família na semana
// ---------------------------------------------------------------------------

/** No mercado o sinal some: a marca fica no celular e sobe quando der. */
interface Marca { familiaId: string; semana: string; alimentoId: string; sim: boolean }
const CHAVE_MARCAS = 'hf.fila.compras'
const lerMarcas = () => lerLocal<Marca[]>(CHAVE_MARCAS) ?? []
const mesma = (a: Marca, b: Marca) => a.familiaId === b.familiaId && a.semana === b.semana && a.alimentoId === b.alimentoId
/** Tira só se ninguém mudou de ideia enquanto subia. */
const tirarMarca = (m: Marca) => gravarLocal(CHAVE_MARCAS, lerMarcas().filter((x) => !(mesma(x, m) && x.sim === m.sim)))
export const marcasNaFila = () => lerMarcas().length

async function gravarMarca({ familiaId, semana, alimentoId, sim }: Marca): Promise<void> {
  const { error } = sim
    ? await supabase.from('compra_marcada').upsert({ familia_id: familiaId, semana, alimento_id: alimentoId }, { onConflict: 'familia_id,semana,alimento_id', ignoreDuplicates: true })
    : await supabase.from('compra_marcada').delete().eq('familia_id', familiaId).eq('semana', semana).eq('alimento_id', alimentoId)
  if (error) throw error
}

export async function carregarMarcadas(familiaId: string, semana: string): Promise<Set<string>> {
  const s = new Set(await comCopia('marcadas.' + semana, async () => {
    const { data, error } = await supabase.from('compra_marcada').select('alimento_id').eq('familia_id', familiaId).eq('semana', semana)
    if (error) throw error
    return data.map((x) => x.alimento_id as string)
  }))
  for (const m of lerMarcas()) if (m.familiaId === familiaId && m.semana === semana) { if (m.sim) s.add(m.alimentoId); else s.delete(m.alimentoId) }
  return s
}

export async function marcarCompra(familiaId: string, semana: string, alimentoId: string, sim: boolean): Promise<void> {
  const m: Marca = { familiaId, semana, alimentoId, sim }
  gravarLocal(CHAVE_MARCAS, [...lerMarcas().filter((x) => !mesma(x, m)), m])
  try {
    await gravarMarca(m)
    tirarMarca(m)
  } catch (e) {
    if (semInternet(e)) return
    tirarMarca(m)
    throw e
  }
}

export async function enviarMarcas(): Promise<number> {
  let subiram = 0
  for (const m of lerMarcas()) {
    try {
      await gravarMarca(m)
      subiram++
    } catch (e) {
      if (semInternet(e)) break
    }
    tirarMarca(m)
  }
  return subiram
}

export async function carregarEscolhas(familiaId: string, semana: string): Promise<Escolhas> {
  const { data, error } = await supabase.from('compra_opcao').select('plano_refeicao_id, opcao_id').eq('familia_id', familiaId).eq('semana', semana)
  if (error) throw error
  return Object.fromEntries(data.map((x) => [x.plano_refeicao_id as string, x.opcao_id as string]))
}

/** Opção nula volta para a A. */
export async function escolherOpcao(familiaId: string, semana: string, planoId: string, opcaoId: string | null): Promise<void> {
  const { error } = opcaoId
    ? await supabase.from('compra_opcao').upsert({ familia_id: familiaId, semana, plano_refeicao_id: planoId, opcao_id: opcaoId }, { onConflict: 'familia_id,semana,plano_refeicao_id' })
    : await supabase.from('compra_opcao').delete().eq('familia_id', familiaId).eq('semana', semana).eq('plano_refeicao_id', planoId)
  if (error) throw error
}

export async function carregarMedidas(ids: string[]): Promise<Map<string, Medida[]>> {
  const chave = 'hf.copia.medidas'
  const m = new Map<string, Medida[]>()
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.from('alimento').select('id, medidas_caseiras').in('id', ids.slice(i, i + 200))
    if (error) {
      const copia = semInternet(error) ? lerLocal<Record<string, Medida[]>>(chave) : null
      if (!copia) throw error
      return new Map(ids.filter((id) => copia[id]).map((id) => [id, copia[id]]))
    }
    for (const a of data) m.set(a.id as string, (a.medidas_caseiras ?? []) as Medida[])
  }
  gravarLocal(chave, { ...lerLocal<Record<string, Medida[]>>(chave), ...Object.fromEntries(m) })
  return m
}
