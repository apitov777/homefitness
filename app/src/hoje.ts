import { fmt, type Checagem, type TipoRefeicao } from './dados'

/** Tipo de refeição mais provável pela hora do dia (para registrar à mão e para o "comi algo a mais"). */
export function tipoPelaHora(h: number): TipoRefeicao {
  if (h < 10) return 'cafe'
  if (h < 12) return 'lanche_manha'
  if (h < 15) return 'almoco'
  if (h < 18) return 'lanche_tarde'
  if (h < 22) return 'jantar'
  return 'ceia'
}

export interface AndamentoDia {
  /** Fração da meta já comida, de 0 a 1 (para o anel). */
  pct: number
  estado: 'sem-meta' | 'falta' | 'na-meta' | 'passou'
  texto: string
}

/** Quanto do dia já foi comido contra a meta da pessoa: falta, na meta (entre 90% e 110%) ou passou. */
export function andamentoDia(kcal: number, meta: number | null | undefined): AndamentoDia {
  if (!meta) return { pct: 0, estado: 'sem-meta', texto: 'sem meta' }
  const pct = Math.max(0, Math.min(1, kcal / meta))
  if (kcal < meta * 0.9) return { pct, estado: 'falta', texto: `falta ${fmt(meta - kcal)} kcal` }
  if (kcal > meta * 1.1) return { pct: 1, estado: 'passou', texto: `passou ${fmt(kcal - meta)} kcal` }
  return { pct, estado: 'na-meta', texto: 'na meta' }
}

/** Refeições do plano do dia que já foram comidas: feitas como estava ou trocadas por outra coisa. */
export function feitasDoPlano(planos: { id: string }[], checagens: Pick<Checagem, 'plano_refeicao_id' | 'status'>[]): number {
  return planos.filter((p) => checagens.some((c) => c.plano_refeicao_id === p.id && (c.status === 'feita' || c.status === 'trocada'))).length
}

/** Descrição que marca uma refeição registrada como "comi algo a mais" (fora do plano). */
export const A_MAIS = 'A mais'
export const ehAMais = (descricao: string | null | undefined) => (descricao ?? '').trim().toLowerCase() === A_MAIS.toLowerCase()

const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))

/** Passou da hora de verdade: comer meia hora depois ainda é comer na hora. */
export const atrasou = (hora: string, agora: string) => min(agora) - min(hora) > 45

/**
 * Qual refeição do plano abrir sozinha: a primeira sem marcar que começou há menos de 2 horas ou ainda vem; se todas
 * passaram, a última. Sem hora (outro dia), a primeira.
 */
export function refeicaoDaVez(semMarcar: { id: string; hora: string }[], agora: string | null): string | null {
  const lista = [...semMarcar].sort((a, b) => a.hora.localeCompare(b.hora))
  if (!lista.length) return null
  if (!agora) return lista[0].id
  return (lista.find((r) => min(r.hora) >= min(agora) - 120) ?? lista[lista.length - 1]).id
}

/** "Peito de frango grelhado, arroz integral cozido e mais 3": uma opção sem nome se apresenta pelos ingredientes. */
export function resumoItens(itens: { alimento: { nome: string } }[], max = 2): string {
  const nomes = itens.map((i) => i.alimento.nome.split(',')[0])
  const sobra = nomes.length - max
  const lista = nomes.slice(0, sobra === 1 ? max + 1 : max).map((n, i) => (i ? n.toLowerCase() : n))
  return sobra > 1 ? `${lista.join(', ')} e mais ${sobra}` : lista.join(', ').replace(/, ([^,]*)$/, ' e $1')
}
