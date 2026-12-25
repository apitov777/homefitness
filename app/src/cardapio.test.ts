import { describe, expect, it, vi } from 'vitest'
import lista from '../../scripts/tbca/lista.txt?raw'
import { ALIMENTOS_USADOS, escolherPratos, gruposDeDias, montarDia, permitido, pratosPara, totalDoDia, trocarPrato, type RefeicaoGerada } from './cardapio'
import type { Composicao } from './dados'
import { modeloDoDia, naFaixa } from './dietas'
// Composição por 100 g (kcal, proteína, carboidrato, gordura) dos alimentos usados, copiada da TBCA que está no banco.
import tabela from './teste/composicao.json'

vi.mock('./supabase', () => ({ supabase: {} }))

const alimentos = new Map(Object.keys(tabela).map((n) => [n, { id: n, nome: n }]))
const comp = new Map<string, Composicao>(Object.entries(tabela).map(([n, [energia, proteina, carboidrato, gordura]]) => [n, { energia, proteina, carboidrato, gordura }]))
const dia = (kcal: number, proteina_g: number, gordura_g: number, n: number, restricoes: string[] = []): RefeicaoGerada[] => {
  const refeicoes = modeloDoDia(n)
  return montarDia({ refeicoes, meta: { kcal, proteina_g, gordura_g }, escolha: escolherPratos(refeicoes, restricoes, [restricoes], alimentos), restricoes, alimentos, comp })
}

describe('dieta pronta', () => {
  it('só usa alimentos que existem na lista de dieta, com composição', () => {
    const nomes = new Set(lista.split('\n').map((l) => l.split('|')[1]))
    expect(ALIMENTOS_USADOS.filter((n) => !nomes.has(n))).toEqual([])
    expect(ALIMENTOS_USADOS.filter((n) => !alimentos.has(n))).toEqual([])
  })

  for (const [quem, kcal, p, g] of [['perder, 107 kg', 3026, 193, 94], ['manter, 80 kg', 2850, 112, 89], ['60 kg perdendo', 1500, 108, 47], ['ganhando massa', 3600, 150, 112]] as const) {
    for (const n of [3, 4, 5, 6]) {
      it(`${quem}: ${n} refeições fecham as calorias e a proteína`, () => {
        const rs = dia(kcal, p, g, n)
        const t = totalDoDia(rs)
        expect(Math.abs(t.kcal / kcal - 1)).toBeLessThan(0.05)
        expect(t.proteina / p).toBeGreaterThan(0.9)
        for (const r of rs) {
          expect(r.opcoes).toHaveLength(3)
          for (const o of r.opcoes) expect([r.tipo, o.prato, Math.round(o.kcal), r.alvo, naFaixa(o.kcal, r.alvo)]).toEqual([r.tipo, o.prato, Math.round(o.kcal), r.alvo, true])
        }
      })
    }
  }

  it('almoço e jantar não repetem prato', () => {
    const rs = dia(2500, 140, 78, 5)
    const pratos = rs.filter((r) => r.tipo === 'almoco' || r.tipo === 'jantar').flatMap((r) => r.opcoes.map((o) => o.prato))
    expect(new Set(pratos).size).toBe(6)
  })

  for (const r of [['lactose'], ['gluten'], ['vegetariano'], ['vegano'], ['sem_carne_vermelha'], ['frutos_do_mar'], ['ovo'], ['amendoim', 'oleaginosas'], ['soja'], ['lactose', 'gluten'], ['vegano', 'gluten']]) {
    it(`respeita ${r.join(' e ')} em todas as refeições`, () => {
      const rs = dia(2200, 110, 68, 6, r)
      for (const x of rs) {
        expect([x.tipo, x.opcoes.length > 0]).toEqual([x.tipo, true])
        for (const i of x.opcoes.flatMap((o) => o.itens)) expect([i.alimento.nome, permitido(i.alimento.nome, r)]).toEqual([i.alimento.nome, true])
      }
      expect(Math.abs(totalDoDia(rs).kcal / 2200 - 1)).toBeLessThan(0.08)
    })
  }

  it('entende restrição escrita à mão', () => {
    expect(permitido('Tilápia grelhada', ['não como peixe'])).toBe(false)
    expect(permitido('Brócolis cozido', ['brocolis'])).toBe(false)
    expect(permitido('Castanha-do-pará', ['castanhas'])).toBe(false)
    expect(permitido('Peito de frango grelhado', ['camarão'])).toBe(true)
    expect(permitido('Arroz branco cozido', ['pepino, jiló'])).toBe(true)
  })

  it('o que todos podem comer vem primeiro', () => {
    const nomes = pratosPara('almoco', [], [[], ['vegetariano']], alimentos).map((p) => p.nome)
    expect(nomes[0]).toBe('Omelete com batata, grão-de-bico e salada')
  })

  it('trocar passa ao próximo prato que não está na refeição', () => {
    const refs = modeloDoDia(3)
    const e = escolherPratos(refs, [], [[]], alimentos)
    const nomes = pratosPara('almoco', [], [[]], alimentos).map((p) => p.nome)
    const t = trocarPrato(e, 'almoco', 1, nomes)
    expect(t.almoco![1]).not.toBe(e.almoco![1])
    expect(new Set(t.almoco).size).toBe(3)
    expect(t.jantar).toEqual(e.jantar)
  })
})

describe('dias de treino e de descanso', () => {
  const d = (dow: number, kcal: number, treino_kcal: number) => ({ dow, kcal, treino_kcal, proteina_g: 150, gordura_g: 80 })
  it('separa em duas dietas só quando a diferença é grande', () => {
    expect(gruposDeDias([d(1, 2600, 300), d(2, 2200, 0), d(3, 2600, 300), d(0, 2200, 0)]).map((g) => [g.nome, g.dias, g.meta.kcal])).toEqual([
      ['Dia de treino', [1, 3], 2600], ['Dia de descanso', [0, 2], 2200]])
    expect(gruposDeDias([d(1, 2300, 100), d(2, 2200, 0)])).toHaveLength(1)
    expect(gruposDeDias([d(1, 2300, 0), d(2, 2300, 0)])[0]).toMatchObject({ nome: 'Dia a dia', dias: [1, 2] })
  })
})
