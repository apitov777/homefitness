import { describe, expect, it, vi } from 'vitest'
import {
  iniciarSessao, minutosDaFicha, montarPrograma, recordes, seriesFeitas, seriesPlanejadas, sugerirCarga, umRM,
  type Exercicio, type ExercicioDaFicha, type Grupo, type Local, type Nivel,
} from './treino'
import { readFileSync } from 'node:fs'

vi.mock('./supabase', () => ({ supabase: {} }))

const ex = (p: Partial<Exercicio> = {}): Exercicio => ({
  id: p.codigo ?? 'x', familia_id: null, codigo: 'x', nome: 'Supino', grupo: 'peito', equipamento: 'barra', medida: 'reps', incremento_kg: 2.5, dica: null, ...p,
} as Exercicio)
const ficha = (p: Partial<ExercicioDaFicha> = {}): ExercicioDaFicha => ({ exercicio: ex(), series: 3, reps_min: 8, reps_max: 12, descanso_s: 90, observacao: null, ...p })
const s = (carga_kg: number | null, ...reps: number[]) => reps.map((r) => ({ carga_kg, reps: r, segundos: null }))

describe('progressão de carga', () => {
  it('primeira vez não chuta carga', () => {
    expect(sugerirCarga(ficha(), [])).toMatchObject({ carga: null, alvo: 8, motivo: 'primeira' })
  })
  it('fechou o topo da faixa em todas: sobe o menor aumento e volta ao mínimo', () => {
    expect(sugerirCarga(ficha(), s(40, 12, 12, 12))).toMatchObject({ carga: 42.5, alvo: 8, motivo: 'subir' })
  })
  it('não sobe com série faltando nem com uma abaixo do topo', () => {
    expect(sugerirCarga(ficha(), s(40, 12, 12))).toMatchObject({ carga: 40, motivo: 'manter' })
    expect(sugerirCarga(ficha(), s(40, 12, 12, 10))).toMatchObject({ carga: 40, alvo: 11, motivo: 'manter' })
  })
  it('duas séries muito abaixo do mínimo: volta 10%', () => {
    expect(sugerirCarga(ficha(), s(60, 8, 6, 5))).toMatchObject({ carga: 55, alvo: 8, motivo: 'baixar' })
  })
  it('peso do corpo sobe repetição, tempo sobe 5 s', () => {
    expect(sugerirCarga(ficha({ exercicio: ex({ incremento_kg: 0 }) }), s(null, 12, 12, 12))).toMatchObject({ carga: null, alvo: 13, motivo: 'subir' })
    const prancha = ficha({ exercicio: ex({ medida: 'segundos', incremento_kg: 0 }), reps_min: 20, reps_max: 40 })
    expect(sugerirCarga(prancha, [40, 41, 45].map((x) => ({ carga_kg: null, reps: null, segundos: x })))).toMatchObject({ alvo: 45, motivo: 'subir' })
  })
  it('1RM por Epley até 12 repetições', () => {
    expect(umRM(60, 10)).toBeCloseTo(80)
    expect(umRM(60, 15)).toBeNull()
    expect(umRM(null, 10)).toBeNull()
  })
})

describe('sessão', () => {
  const t = { id: 't', nome: 'A', atividade: 'Musculação', met: 3.5, minutos: 50, exercicios: [ficha()] }
  it('vem com a carga e o alvo prontos, só para marcar', () => {
    const x = iniciarSessao(t, 'p', { x: { data: '2026-12-21', series: s(42.5, 10, 10, 9) } }, Date.parse('2026-12-28T12:00:00Z'))
    expect(x.exercicios[0].linhas).toEqual([1, 2, 3].map(() => ({ carga: '42,5', valor: '10', feita: false })))
  })
  it('só o que foi marcado conta, numerado em sequência', () => {
    const x = iniciarSessao(t, 'p', {})
    x.exercicios[0].linhas = [{ carga: '40', valor: '10', feita: true }, { carga: '40', valor: '9', feita: false }, { carga: '42,5', valor: '8', feita: true }]
    expect(seriesFeitas(x).map((l) => [l.serie, l.carga_kg, l.reps])).toEqual([[1, 40, 10], [2, 42.5, 8]])
  })
  it('recorde compara com o histórico inteiro', () => {
    const x = iniciarSessao(t, 'p', {})
    x.exercicios[0].linhas = [{ carga: '45', valor: '8', feita: true }]
    const ponto = (carga_max: number) => ({ data: '2026-12-01', carga_max, melhor_reps: 10, melhor_segundos: null, um_rm: carga_max * 1.3, volume: 0 })
    expect(recordes(x, { x: [ponto(42.5) as never] })).toEqual([{ nome: 'Supino', texto: '45 kg' }])
    expect(recordes(x, { x: [ponto(50) as never] })).toEqual([])
    expect(recordes(x, {})).toEqual([])
  })
})

/** O catálogo de verdade, lido da migração: o programa não pode depender de um código que não existe. */
function catalogo(): Exercicio[] {
  const sql = readFileSync(new URL('../../supabase/migrations/20261224000002_exercicios.sql', import.meta.url), 'utf8')
  return [...sql.matchAll(/^\s*\('([a-z_0-9]+)', *'((?:[^']|'')+)', *'([a-z]+)', *'\{[^}]*\}', *'([a-z]+)', *'(reps|segundos)', *([\d.]+)/gm)]
    .map((m) => ex({ id: m[1], codigo: m[1], nome: m[2], grupo: m[3] as Grupo, equipamento: m[4] as Exercicio['equipamento'], medida: m[5] as 'reps', incremento_kg: Number(m[6]) }))
}

describe('programa montado', () => {
  const lista = catalogo()
  it('leu o catálogo inteiro', () => expect(lista.length).toBeGreaterThan(70))

  const casos = (['academia', 'halteres', 'corpo'] as Local[]).flatMap((local) => (['iniciante', 'intermediario'] as Nivel[]).flatMap((nivel) => [1, 2, 3, 4, 5, 6].map((n) => ({ local, nivel, n }))))
  it.each(casos)('$local, $nivel, $n dias', ({ local, nivel, n }) => {
    const dias = [1, 2, 3, 4, 5, 6].slice(0, n)
    const fichas = montarPrograma({ dias, local, nivel, minutos: 60 }, lista)
    expect(fichas.map((f) => f.dia)).toEqual(dias)
    for (const f of fichas) {
      expect(f.exercicios.length).toBeGreaterThanOrEqual(3)
      expect(new Set(f.exercicios.map((e) => e.exercicio.id)).size).toBe(f.exercicios.length)
      expect(minutosDaFicha(f.exercicios)).toBeLessThanOrEqual(nivel === 'iniciante' ? 65 : 80)
      if (local === 'corpo') expect(f.exercicios.every((e) => e.exercicio.equipamento === 'corpo')).toBe(true)
      if (local === 'halteres') expect(f.exercicios.every((e) => ['corpo', 'halteres'].includes(e.exercicio.equipamento))).toBe(true)
    }
    if (n >= 3) {
      // Os grandes músculos aparecem em pelo menos 2 dias.
      const vezes = (gs: Grupo[]) => fichas.filter((f) => f.exercicios.some((e) => gs.includes(e.exercicio.grupo))).length
      expect(vezes(['peito'])).toBeGreaterThanOrEqual(2)
      expect(vezes(['costas'])).toBeGreaterThanOrEqual(2)
      expect(vezes(['quadriceps'])).toBeGreaterThanOrEqual(2)
      expect(vezes(['posterior', 'gluteos'])).toBeGreaterThanOrEqual(2)
    }
  })
  it('4 dias de academia equilibram peito e costas', () => {
    const v = seriesPlanejadas(montarPrograma({ dias: [1, 2, 4, 5], local: 'academia', nivel: 'iniciante', minutos: 60 }, lista).map((f) => ({ dias: [f.dia], exercicios: f.exercicios })))
    expect(v.get('peito')).toBe(12)
    expect(v.get('costas')).toBe(12)
  })
  it('com pouco tempo corta os acessórios, não os principais', () => {
    const [f] = montarPrograma({ dias: [1, 2, 4, 5], local: 'academia', nivel: 'iniciante', minutos: 35 }, lista)
    expect(f.exercicios.map((e) => e.exercicio.codigo)).toEqual(['supino_reto_barra', 'puxada_frente', 'desenvolvimento_halteres', 'remada_baixa'])
  })
})
