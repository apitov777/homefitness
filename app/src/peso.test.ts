import { describe, expect, it, vi } from 'vitest'
import { somarDias, type Meta, type Pessoa } from './dados'
import { marcasRedondas, metaCabe } from './grafico'
import { ajusteDaMeta, avaliarRitmo, metaComKcal, metaRefeita, ritmo, semanasAteMeta, tendencia, type Medida } from './peso'

vi.mock('./supabase', () => ({ supabase: {} }))

const HOJE = '2026-12-28'
const serie = (inicio: number, porDia: number, n = 28, passo = 2) =>
  Array.from({ length: Math.ceil(n / passo) }, (_, i) => ({ data: somarDias(HOJE, -n + 1 + i * passo), peso_kg: inicio + porDia * i * passo })) as Medida[]
const meta = (p: Partial<Meta> = {}): Meta => ({
  id: 'm', pessoa_id: 'p', inicio: '2026-11-01', fim: null, tmb_kcal: 2100, tdee_kcal: 3000, kcal: 2500, proteina_g: 180, carboidrato_g: 280, gordura_g: 75, fibra_g: 35, agua_ml: 3500, metodo: 'mifflin-st-jeor', ...p,
} as Meta)

describe('tendência e ritmo', () => {
  it('média só dos 7 dias até a pesagem', () => {
    const t = tendencia([{ data: '2026-12-01', peso_kg: 100 }, { data: '2026-12-07', peso_kg: 98 }, { data: '2026-12-08', peso_kg: 99 }])
    expect(t.map((x) => x.valor)).toEqual([100, 99, 98.5])
  })
  it('precisa de 4 pesagens em 10 dias', () => {
    expect(ritmo(serie(100, -0.1, 6, 2), HOJE)).toBeNull()
    expect(ritmo(serie(100, -0.1), HOJE)?.kgSemana).toBeCloseTo(-0.7)
  })
  it('um dia fora da curva não muda o conselho', () => {
    const ms = serie(100, -0.07)
    ms[ms.length - 1].peso_kg! += 3
    expect(ritmo(ms, HOJE)!.kgSemana).toBeCloseTo(-0.49, 1)
  })
})

describe('ajuste da meta pela balança', () => {
  const r = (kgSemana: number) => ({ kgSemana, pesagens: 12, dias: 27 })
  it('no ritmo esperado, mantém', () => {
    // (2500 − 3000) × 7 / 7700 = −0,45 kg por semana
    expect(avaliarRitmo(r(-0.45), meta(), 100, HOJE)).toMatchObject({ situacao: 'no_ritmo', novaKcal: null })
  })
  it('não perde: corta no máximo 150 kcal; perde rápido demais: soma', () => {
    expect(avaliarRitmo(r(0), meta(), 100, HOJE)).toMatchObject({ situacao: 'acima', novaKcal: 2350 })
    expect(avaliarRitmo(r(-1.2), meta(), 100, HOJE)).toMatchObject({ situacao: 'abaixo', novaKcal: 2650 })
  })
  it('meta com menos de 2 semanas espera', () => {
    expect(avaliarRitmo(r(0), meta({ inicio: '2026-12-20' }), 100, HOJE)).toMatchObject({ novaKcal: null, motivoSemAjuste: 'recente' })
  })
  it('nunca abaixo da TMB nem com déficit acima de 25% do gasto', () => {
    expect(avaliarRitmo(r(0.3), meta({ kcal: 2280 }), 100, HOJE)?.novaKcal ?? null).toBeNull()
    expect(avaliarRitmo(r(0.3), meta({ kcal: 2350 }), 100, HOJE)?.novaKcal).toBe(2250)
    expect(avaliarRitmo(r(0.3), meta({ kcal: 2350, tmb_kcal: 2290 }), 100, HOJE)?.novaKcal).toBe(2290)
  })
  it('a diferença vai para o carboidrato e o ajuste fica anotado', () => {
    const n = metaComKcal(meta({ metodo: 'mifflin-st-jeor ajuste(-100)' }), 2380)
    expect(n).toMatchObject({ kcal: 2380, proteinaG: 180, gorduraG: 75, carboidratoG: 250 })
    expect(ajusteDaMeta(n as never)).toBe(-220)
  })
})

describe('meta desatualizada', () => {
  const p = { sexo: 'M', data_nascimento: '1988-05-10', altura_cm: 180, nivel_atividade: 'moderado', objetivo: 'manter' } as Pessoa
  const ms = [{ data: '2026-10-24', peso_kg: 80, gordura_pct: null }] as Medida[]
  const certa = metaRefeita(p, ms, meta({ inicio: '2026-10-24', kcal: 9999, tdee_kcal: 9999 }))!.nova
  const gravada = meta({ inicio: '2026-10-24', kcal: certa.kcal, tdee_kcal: certa.tdeeKcal, tmb_kcal: certa.tmbKcal })
  it('cadastro mudou depois da meta', () => {
    expect(metaRefeita(p, ms, meta({ inicio: '2026-10-24', kcal: 3172, tdee_kcal: 3172 }))?.motivo).toBe('cadastro')
    expect(metaRefeita(p, ms, gravada)).toBeNull()
  })
  it('peso andou 4%', () => {
    expect(metaRefeita(p, [...ms, { data: '2026-12-20', peso_kg: 78, gordura_pct: null } as Medida], gravada)).toBeNull()
    expect(metaRefeita(p, [...ms, { data: '2026-12-20', peso_kg: 76, gordura_pct: null } as Medida], gravada)?.motivo).toBe('peso')
  })
  it('o ajuste feito pela balança não conta como desatualizada', () => {
    expect(metaRefeita(p, ms, { ...gravada, kcal: certa.kcal - 300, metodo: 'mifflin-st-jeor ajuste(-300)' })).toBeNull()
  })
})

describe('previsão e gráfico', () => {
  it('semanas até o peso desejado', () => {
    expect(semanasAteMeta(100, 95, -0.5)).toBe(10)
    expect(semanasAteMeta(100, 95, 0.5)).toBeNull()
    expect(semanasAteMeta(95.1, 95, -0.5)).toBe(0)
  })
  it('marcas redondas cobrem os dados', () => {
    for (const [a, b] of [[102.3, 107.1], [0, 3], [58, 62], [14, 14.5], [40, 110]]) {
      const m = marcasRedondas(a, b)
      expect(m[0]).toBeLessThanOrEqual(a)
      expect(m[m.length - 1]).toBeGreaterThanOrEqual(b)
      expect(m.length).toBeLessThanOrEqual(7)
    }
  })
  it('meta longe demais não achata a linha', () => {
    expect(metaCabe(102, 107, 98, 4)).toBe(true)
    expect(metaCabe(102, 107, 80, 4)).toBe(false)
  })
})
