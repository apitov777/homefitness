// Dieta pronta: pratos comuns montados com alimentos da lista de dieta (TBCA), com as gramas calculadas para a meta
// de cada pessoa. Os mesmos pratos servem para a casa toda; só as gramas mudam.
import { semAcento, somarItens, type Composicao, type MetaDoDiaAlvo, type TipoRefeicao } from './dados'
import { alvoDaRefeicao, type ModeloRefeicao } from './dietas'

interface Parte {
  /** Nomes na lista de dieta, em ordem de preferência; o primeiro permitido entra. */
  op: string[]
  g: number
  min: number
  max: number
  passo?: number
  /** Sem nenhum permitido, o prato segue sem esta parte. */
  opcional?: boolean
}
interface Prato { nome: string; tipos: TipoRefeicao[]; partes: Parte[] }

const CAFE: TipoRefeicao[] = ['cafe']
const PRINCIPAL: TipoRefeicao[] = ['almoco', 'jantar']
const LANCHE: TipoRefeicao[] = ['lanche_manha', 'lanche_tarde']
const CEIA: TipoRefeicao[] = ['ceia']

const pao = (g = 50, max = 125): Parte => ({ op: ['Pão integral', 'Tapioca (só a massa)'], g, min: 25, max, passo: 25 })
const banana: Parte = { op: ['Banana prata'], g: 80, min: 40, max: 160, passo: 40 }
const azeite = (g = 5): Parte => ({ op: ['Azeite de oliva'], g, min: 0, max: 15, passo: 5, opcional: true })
const salada = (nome: string, g: number): Parte => ({ op: [nome], g, min: g, max: g, opcional: true })
const leite = (g: number): Parte => ({ op: ['Leite desnatado', 'Leite sem lactose', 'Bebida de amêndoas'], g, min: 0, max: 300, passo: 50, opcional: true })
const queijoLight = (g: number, max = 60): Parte => ({ op: ['Queijo minas frescal light'], g, min: 0, max, passo: 30, opcional: true })
const leiteEmPo: Parte = { op: ['Leite em pó desnatado'], g: 20, min: 0, max: 40, passo: 10, opcional: true }
const pasta = (g: number): Parte => ({ op: ['Pasta de amendoim', 'Amêndoa', 'Chia'], g, min: 0, max: 30, passo: 5, opcional: true })
const arroz = (tipo: 'branco' | 'integral', g = 150): Parte => ({ op: [`Arroz ${tipo} cozido`], g, min: 50, max: 350, passo: 10 })
/** Carboidrato que só entra quando a refeição é grande e um só viraria um balde. */
const complemento = (nome: string, g: number, max: number, passo: number): Parte => ({ op: [nome], g, min: 0, max, passo, opcional: true })
const feijao = (nome: string, g = 100): Parte => ({ op: [nome], g, min: 40, max: 200, passo: 20 })

/** Em ordem: os primeiros viram as opções A, B e C; os outros entram quando a pessoa troca ou tem restrição. */
export const PRATOS: Prato[] = [
  { nome: 'Ovos mexidos com pão integral e mamão', tipos: CAFE, partes: [
    pao(), { op: ['Ovo mexido'], g: 100, min: 50, max: 200, passo: 50 }, queijoLight(30), { op: ['Mamão formosa'], g: 170, min: 85, max: 255, passo: 85 }, leite(200)] },
  { nome: 'Iogurte com aveia, banana e pasta de amendoim', tipos: CAFE, partes: [
    { op: ['Iogurte natural desnatado'], g: 250, min: 150, max: 400, passo: 50 }, { op: ['Aveia em flocos'], g: 45, min: 15, max: 90, passo: 5 }, banana, leiteEmPo, pasta(15)] },
  { nome: 'Tapioca com frango e queijo', tipos: CAFE, partes: [
    { op: ['Tapioca (só a massa)'], g: 70, min: 40, max: 150, passo: 10 }, { op: ['Peito de frango cozido'], g: 70, min: 40, max: 150, passo: 10 }, queijoLight(30),
    { op: ['Laranja pera'], g: 140, min: 70, max: 280, passo: 70 }] },
  { nome: 'Cuscuz com ovos e fruta', tipos: CAFE, partes: [
    { op: ['Cuscuz de milho com manteiga'], g: 140, min: 70, max: 280, passo: 35 }, { op: ['Ovo cozido'], g: 100, min: 50, max: 200, passo: 50 },
    { op: ['Mamão formosa'], g: 170, min: 85, max: 255, passo: 85 }, leite(200)] },
  { nome: 'Tofu mexido com pão e fruta', tipos: CAFE, partes: [
    pao(), { op: ['Tofu'], g: 180, min: 90, max: 330, passo: 30 }, salada('Tomate', 46), { op: ['Mamão formosa'], g: 170, min: 85, max: 255, passo: 85 }, pasta(10)] },
  { nome: 'Mingau de aveia com banana', tipos: [...CAFE, ...CEIA], partes: [
    { op: ['Leite desnatado', 'Leite sem lactose', 'Bebida de amêndoas'], g: 240, min: 200, max: 350, passo: 50 }, { op: ['Aveia em flocos'], g: 45, min: 15, max: 90, passo: 5 }, banana, leiteEmPo, pasta(10)] },
  { nome: 'Pão com pasta de amendoim e banana', tipos: [...CAFE, ...LANCHE], partes: [
    pao(), { op: ['Pasta de amendoim'], g: 20, min: 10, max: 40, passo: 5 }, banana, leite(150)] },

  { nome: 'Frango grelhado com arroz e feijão', tipos: PRINCIPAL, partes: [
    { op: ['Peito de frango grelhado'], g: 140, min: 80, max: 260, passo: 10 }, arroz('integral'), feijao('Feijão carioca cozido'), salada('Brócolis cozido', 75), salada('Tomate', 69), azeite()] },
  { nome: 'Patinho com arroz, batata doce e couve', tipos: PRINCIPAL, partes: [
    { op: ['Patinho grelhado'], g: 120, min: 70, max: 230, passo: 10 }, { op: ['Batata doce cozida'], g: 120, min: 80, max: 240, passo: 20 }, complemento('Arroz integral cozido', 100, 250, 50), feijao('Feijão preto cozido', 80), salada('Couve refogada', 60), salada('Cenoura crua', 34), azeite(0)] },
  { nome: 'Tilápia com arroz, lentilha e vagem', tipos: PRINCIPAL, partes: [
    { op: ['Tilápia grelhada'], g: 180, min: 100, max: 320, passo: 20 }, arroz('branco'), feijao('Lentilha cozida', 80), salada('Vagem cozida', 60), salada('Alface crespa', 32), azeite()] },
  { nome: 'Macarrão integral com frango e abobrinha', tipos: PRINCIPAL, partes: [
    { op: ['Macarrão integral cozido'], g: 200, min: 80, max: 420, passo: 20 }, { op: ['Peito de frango cozido'], g: 120, min: 70, max: 240, passo: 10 }, salada('Molho de tomate pronto', 80), salada('Abobrinha grelhada', 100), azeite()] },
  { nome: 'Omelete com batata, grão-de-bico e salada', tipos: PRINCIPAL, partes: [
    { op: ['Ovo mexido'], g: 150, min: 100, max: 250, passo: 50 }, { op: ['Batata inglesa cozida'], g: 180, min: 90, max: 300, passo: 30 }, complemento('Arroz integral cozido', 0, 200, 50), { op: ['Grão-de-bico cozido'], g: 90, min: 45, max: 150, passo: 15 },
    queijoLight(30), salada('Alface crespa', 32), salada('Tomate', 69), azeite(0)] },
  { nome: 'Atum com batata, ovo e vagem', tipos: PRINCIPAL, partes: [
    { op: ['Atum em lata light'], g: 130, min: 60, max: 240, passo: 10 }, { op: ['Batata inglesa cozida'], g: 180, min: 90, max: 300, passo: 30 }, complemento('Pão integral', 25, 125, 25), { op: ['Ovo cozido'], g: 50, min: 50, max: 100, passo: 50, opcional: true },
    salada('Vagem cozida', 80), salada('Alface crespa', 32), azeite(10)] },
  { nome: 'Maminha com mandioca e feijão fradinho', tipos: PRINCIPAL, partes: [
    { op: ['Maminha grelhada'], g: 140, min: 80, max: 260, passo: 10 }, { op: ['Mandioca cozida'], g: 150, min: 60, max: 330, passo: 15 }, feijao('Feijão fradinho cozido', 80), salada('Couve refogada', 60), salada('Tomate', 69), azeite()] },
  { nome: 'Proteína de soja com arroz e feijão', tipos: PRINCIPAL, partes: [
    { op: ['Proteína de soja (PTS) hidratada refogada'], g: 150, min: 60, max: 270, passo: 15 }, arroz('integral', 130), feijao('Feijão carioca cozido'), salada('Cenoura cozida', 80), salada('Couve refogada', 60), azeite()] },
  { nome: 'Grão-de-bico com tofu e quinoa', tipos: PRINCIPAL, partes: [
    { op: ['Grão-de-bico cozido'], g: 150, min: 90, max: 270, passo: 15 }, { op: ['Tofu'], g: 180, min: 60, max: 330, passo: 30, opcional: true }, { op: ['Quinoa cozida'], g: 125, min: 50, max: 300, passo: 25 }, salada('Brócolis cozido', 75), salada('Tomate', 69), azeite()] },
  { nome: 'Lentilha com arroz e ovo', tipos: PRINCIPAL, partes: [
    feijao('Lentilha cozida', 160), arroz('integral'), { op: ['Ovo cozido', 'Tofu'], g: 100, min: 50, max: 200, passo: 50 }, salada('Espinafre refogado', 75), salada('Beterraba crua', 50), azeite(0)] },
  { nome: 'Salmão com arroz e brócolis', tipos: PRINCIPAL, partes: [
    { op: ['Salmão grelhado'], g: 150, min: 90, max: 250, passo: 10 }, arroz('branco'), feijao('Ervilha cozida', 60), salada('Brócolis cozido', 75), salada('Cenoura crua', 34)] },

  { nome: 'Iogurte grego com morango e aveia', tipos: [...LANCHE, ...CEIA], partes: [
    { op: ['Iogurte grego'], g: 170, min: 100, max: 300, passo: 10 }, { op: ['Morango'], g: 120, min: 60, max: 180, passo: 60 }, { op: ['Aveia em flocos'], g: 20, min: 0, max: 50, passo: 5, opcional: true }] },
  { nome: 'Sanduíche de frango', tipos: LANCHE, partes: [
    pao(50, 100), { op: ['Peito de frango cozido'], g: 50, min: 30, max: 120, passo: 10 }, { op: ['Requeijão light'], g: 15, min: 0, max: 30, passo: 15, opcional: true }, salada('Tomate', 46)] },
  { nome: 'Ovos cozidos, maçã e castanhas', tipos: [...LANCHE, ...CEIA], partes: [
    { op: ['Ovo cozido'], g: 100, min: 50, max: 150, passo: 50 }, { op: ['Maçã com casca'], g: 130, min: 65, max: 260, passo: 65 }, { op: ['Castanha-do-pará', 'Amendoim torrado'], g: 10, min: 0, max: 25, passo: 5, opcional: true }] },
  { nome: 'Vitamina de banana com aveia', tipos: [...LANCHE, ...CEIA], partes: [
    { op: ['Leite desnatado', 'Leite sem lactose', 'Bebida de amêndoas'], g: 250, min: 200, max: 350, passo: 50 }, banana, { op: ['Aveia em flocos'], g: 20, min: 0, max: 45, passo: 5, opcional: true }, leiteEmPo] },
  { nome: 'Pão com queijo e pera', tipos: LANCHE, partes: [
    pao(50, 100), { op: ['Queijo minas frescal light'], g: 60, min: 30, max: 90, passo: 30 }, salada('Tomate', 46), { op: ['Pera'], g: 110, min: 55, max: 220, passo: 55 }] },
  { nome: 'Biscoito de arroz com atum', tipos: LANCHE, partes: [
    { op: ['Biscoito de arroz'], g: 30, min: 15, max: 60, passo: 5 }, { op: ['Atum em lata light'], g: 60, min: 40, max: 120, passo: 10 }, salada('Tomate', 46), { op: ['Laranja pera'], g: 140, min: 70, max: 280, passo: 70 }] },
  { nome: 'Pão com tofu e tomate', tipos: LANCHE, partes: [
    pao(50, 100), { op: ['Tofu'], g: 120, min: 60, max: 240, passo: 30 }, salada('Tomate', 46), azeite(0)] },
  { nome: 'Grão-de-bico temperado e maçã', tipos: [...LANCHE, ...CEIA], partes: [
    { op: ['Grão-de-bico cozido'], g: 120, min: 60, max: 210, passo: 15 }, { op: ['Maçã com casca'], g: 130, min: 65, max: 260, passo: 65 }, azeite()] },
]

/** O que cada alimento usado acima contém, para respeitar as restrições do cadastro. */
type Contem = 'gluten' | 'lactose' | 'leite' | 'ovo' | 'carne' | 'carne_vermelha' | 'peixe' | 'amendoim' | 'oleaginosas' | 'soja'
const CONTEM: Record<string, Contem[]> = {
  'Pão integral': ['gluten'], 'Aveia em flocos': ['gluten'], 'Macarrão integral cozido': ['gluten', 'ovo'], 'Cuscuz de milho com manteiga': ['lactose', 'leite'],
  'Leite desnatado': ['lactose', 'leite'], 'Leite sem lactose': ['leite'], 'Leite em pó desnatado': ['lactose', 'leite'], 'Iogurte natural desnatado': ['lactose', 'leite'],
  'Iogurte grego': ['lactose', 'leite'], 'Queijo minas frescal light': ['lactose', 'leite'], 'Requeijão light': ['lactose', 'leite'], 'Bebida de amêndoas': ['oleaginosas'],
  'Ovo mexido': ['ovo'], 'Ovo cozido': ['ovo'], 'Peito de frango cozido': ['carne'], 'Peito de frango grelhado': ['carne'],
  'Patinho grelhado': ['carne', 'carne_vermelha'], 'Maminha grelhada': ['carne', 'carne_vermelha'], 'Tilápia grelhada': ['peixe'], 'Atum em lata light': ['peixe'], 'Salmão grelhado': ['peixe'],
  'Pasta de amendoim': ['amendoim'], 'Amendoim torrado': ['amendoim'], 'Amêndoa': ['oleaginosas'], 'Castanha-do-pará': ['oleaginosas'],
  'Tofu': ['soja'], 'Proteína de soja (PTS) hidratada refogada': ['soja'],
}
const PROIBE: Record<string, Contem[]> = {
  lactose: ['lactose'], gluten: ['gluten'], vegetariano: ['carne', 'peixe'], vegano: ['carne', 'peixe', 'ovo', 'leite'], sem_carne_vermelha: ['carne_vermelha'],
  frutos_do_mar: ['peixe'], amendoim: ['amendoim'], oleaginosas: ['oleaginosas'], ovo: ['ovo'], soja: ['soja'],
}
/** Palavras escritas à mão no cadastro que valem por um grupo inteiro. */
const PALAVRAS: Record<string, Contem> = { peixe: 'peixe', leite: 'leite', laticinio: 'leite', castanha: 'oleaginosas', nozes: 'oleaginosas', trigo: 'gluten', porco: 'carne_vermelha', boi: 'carne_vermelha', bovina: 'carne_vermelha', frango: 'carne' }

/**
 * O nome do prato pelos ingredientes: tem todos os obrigatórios e nada de fora. Serve para a opção A, que no banco
 * não tem nome. Mingau e vitamina levam as mesmas coisas; quem desempata é a ordem em que os itens foram gravados.
 */
export function nomeDoPrato(nomes: string[]): string | null {
  const servem = PRATOS.filter((p) => p.partes.every((x) => x.opcional || x.op.some((n) => nomes.includes(n))) && nomes.every((n) => p.partes.some((x) => x.op.includes(n))))
  const naOrdem = servem.find((p) => {
    const lugar = nomes.map((n) => p.partes.findIndex((x) => x.op.includes(n)))
    return lugar.every((l, i) => i === 0 || l > lugar[i - 1])
  })
  return (naOrdem ?? servem[0])?.nome ?? null
}

/** Todos os alimentos que os pratos usam. */
export const ALIMENTOS_USADOS = [...new Set(PRATOS.flatMap((p) => p.partes.flatMap((x) => x.op)))]

/** A pessoa pode comer? Olha as restrições marcadas e as escritas à mão ("camarão, pepino"). */
export function permitido(nome: string, restricoes: string[]): boolean {
  const contem = CONTEM[nome] ?? []
  const limpo = semAcento(nome)
  return restricoes.every((r) => {
    const grupo = PROIBE[r]
    if (grupo) return !grupo.some((g) => contem.includes(g))
    return semAcento(r).split(/[^a-z]+/).filter((p) => p.length > 2 && !['sem', 'nao', 'como', 'gosto', 'alergia', 'intolerancia'].includes(p)).every((p) => {
      const raiz = p.replace(/s$/, '')
      const g = PALAVRAS[raiz] ?? PALAVRAS[p]
      return !limpo.split(/[^a-z]+/).some((w) => w.replace(/s$/, '') === raiz) && !(g && contem.includes(g))
    })
  })
}

export interface AlimentoPorNome { id: string; nome: string }
export interface ItemGerado { alimento: AlimentoPorNome; quantidade_g: number }
export interface OpcaoGerada { prato: string; itens: ItemGerado[]; kcal: number; proteina: number }

type ParteEscolhida = Omit<Parte, 'op' | 'opcional'> & { alimento: AlimentoPorNome }

function partesPara(prato: Prato, restricoes: string[], alimentos: Map<string, AlimentoPorNome>): ParteEscolhida[] | null {
  const lista: ParteEscolhida[] = []
  for (const { op, opcional, ...p } of prato.partes) {
    const a = op.filter((n) => permitido(n, restricoes)).map((n) => alimentos.get(n)).find((x) => x)
    if (a) lista.push({ ...p, alimento: a })
    else if (!opcional) return null
  }
  return lista
}

export interface AlvoRefeicao { kcal: number; proteina: number; gordura: number }

/** Calorias para as quais as porções dos pratos foram escritas; acima ou abaixo disso os limites acompanham. */
const REFERENCIA: Partial<Record<TipoRefeicao, number>> = { cafe: 550, almoco: 720, jantar: 720, lanche_manha: 300, lanche_tarde: 300, ceia: 280 }

function comLimites(p: ParteEscolhida, fator: number): ParteEscolhida {
  if (p.min === p.max) return p
  const passo = p.passo ?? 10
  const ate = (g: number) => Math.round(g / passo) * passo
  return { ...p, min: fator < 1 && p.min ? Math.max(passo, ate(p.min * fator)) : p.min, max: fator > 1 ? ate(p.max * Math.min(1.8, fator)) : p.max }
}

/**
 * Acha as gramas do prato que chegam mais perto do alvo: calorias primeiro, depois proteína, depois gordura, sem fugir
 * da proporção normal do prato. Anda uma medida por vez (uma fatia, um ovo, 10 g) enquanto melhora.
 */
export function acertarGramas(partes: ParteEscolhida[], comp: Map<string, Composicao>, alvo: AlvoRefeicao): ItemGerado[] {
  const c = partes.map((p) => comp.get(p.alimento.id) ?? {})
  const custo = (gs: number[]) => {
    let k = 0, pr = 0, go = 0, forma = 0
    gs.forEach((g, i) => {
      k += ((c[i].energia ?? 0) * g) / 100
      pr += ((c[i].proteina ?? 0) * g) / 100
      go += ((c[i].gordura ?? 0) * g) / 100
      const faixa = partes[i].max - partes[i].min
      if (faixa) forma += ((g - partes[i].g) / faixa) ** 2
    })
    const dk = k / alvo.kcal - 1
    const dp = pr / alvo.proteina - 1
    const dg = go / alvo.gordura - 1
    // Acima de 8% de erro nas calorias a opção deixaria de valer pela outra: pesa mais que tudo.
    return 100 * dk ** 2 + 300 * Math.max(0, Math.abs(dk) - 0.08) + (dp < 0 ? 25 : dp > 0.3 ? 6 : 0.5) * dp ** 2 + (dg > 0 ? 3 : 0.6) * dg ** 2 + 0.25 * forma
  }
  const prender = (p: ParteEscolhida, g: number) => {
    const passo = p.passo ?? 10
    return Math.min(p.max, Math.max(p.min, Math.round((g - p.min) / passo) * passo + p.min))
  }
  let melhor = partes.map((p) => p.g)
  let mc = Infinity
  for (const escala of [0.6, 1, 1.5, 2.2]) {
    let gs = partes.map((p) => (p.max === p.min ? p.g : prender(p, p.g * escala)))
    let atual = custo(gs)
    for (let volta = 0; volta < 60; volta++) {
      let prox = gs
      let pc = atual
      const tentar = (n: number[]) => { const x = custo(n); if (x < pc - 1e-9) { pc = x; prox = n } }
      const mover = (base: number[], i: number, d: number) => {
        const p = partes[i]
        const v = base[i] + d * (p.passo ?? 10)
        return v < p.min || v > p.max ? null : base.map((g, k) => (k === i ? v : g))
      }
      for (let i = 0; i < partes.length; i++) for (const d of [-1, 1]) {
        const um = mover(gs, i, d)
        if (!um) continue
        tentar(um)
        // Troca de um pelo outro (mais frango, menos arroz) sai de onde um passo só não melhora.
        for (let j = 0; j < partes.length; j++) if (j !== i) for (const e of [-1, 1]) { const dois = mover(um, j, e); if (dois) tentar(dois) }
      }
      if (prox === gs) break
      gs = prox
      atual = pc
    }
    if (atual < mc) { mc = atual; melhor = gs }
  }
  return partes.map((p, i) => ({ alimento: p.alimento, quantidade_g: melhor[i] })).filter((x) => x.quantidade_g > 0)
}

/** Os pratos que servem para a refeição, com os que todos da casa podem comer na frente. */
export function pratosPara(tipo: TipoRefeicao, restricoes: string[], casa: string[][], alimentos: Map<string, AlimentoPorNome>): Prato[] {
  const serve = PRATOS.filter((p) => p.tipos.includes(tipo) && partesPara(p, restricoes, alimentos))
  const deTodos = (p: Prato) => casa.every((r) => partesPara(p, r, alimentos))
  return [...serve.filter(deTodos), ...serve.filter((p) => !deTodos(p))]
}

/** Nomes dos pratos de cada refeição do dia, na ordem das opções A, B e C. */
export type Escolha = Partial<Record<TipoRefeicao, string[]>>

/** Na lista de pratos, a segunda refeição do mesmo tipo começa depois da primeira: o jantar não repete o almoço. */
const SEGUNDA: Partial<Record<TipoRefeicao, TipoRefeicao>> = { jantar: 'almoco', lanche_tarde: 'lanche_manha' }

/** Até 3 pratos para cada refeição. */
export function escolherPratos(refeicoes: ModeloRefeicao[], restricoes: string[], casa: string[][], alimentos: Map<string, AlimentoPorNome>): Escolha {
  const escolha: Escolha = {}
  for (const { tipo } of refeicoes) {
    const pratos = pratosPara(tipo, restricoes, casa, alimentos).map((p) => p.nome)
    const usados = escolha[SEGUNDA[tipo] ?? tipo] ?? []
    // Com poucos pratos permitidos (vegano sem glúten), repetir é melhor que ficar sem opção.
    escolha[tipo] = [...pratos.filter((p) => !usados.includes(p)), ...pratos.filter((p) => usados.includes(p))].slice(0, 3)
  }
  return escolha
}

/** Passa a opção i ao próximo prato que ainda não está na refeição; sem outro, devolve a mesma escolha. */
export function trocarPrato(escolha: Escolha, tipo: TipoRefeicao, i: number, disponiveis: string[]): Escolha {
  const atuais = escolha[tipo] ?? []
  const de = disponiveis.indexOf(atuais[i])
  for (let k = 1; k < disponiveis.length; k++) {
    const novo = disponiveis[(de + k) % disponiveis.length]
    if (!atuais.includes(novo)) return { ...escolha, [tipo]: atuais.map((x, j) => (j === i ? novo : x)) }
  }
  return escolha
}

export interface RefeicaoGerada extends ModeloRefeicao { alvo: number; opcoes: OpcaoGerada[] }

/** O dia inteiro com as gramas da pessoa: cada opção de uma refeição chega nas mesmas calorias. */
export function montarDia({ refeicoes, meta, escolha, restricoes, alimentos, comp }: {
  refeicoes: ModeloRefeicao[]; meta: MetaDoDiaAlvo; escolha: Escolha; restricoes: string[]
  alimentos: Map<string, AlimentoPorNome>; comp: Map<string, Composicao>
}): RefeicaoGerada[] {
  return refeicoes.map((r) => {
    const alvo = alvoDaRefeicao(meta.kcal, r.fracao)
    const opcoes = (escolha[r.tipo] ?? []).flatMap((nome) => {
      const partes = partesPara(PRATOS.find((p) => p.nome === nome)!, restricoes, alimentos)
      if (!partes) return []
      const fator = alvo / (REFERENCIA[r.tipo] ?? 500)
      const itens = acertarGramas(partes.map((p) => comLimites(p, fator)), comp, { kcal: alvo, proteina: Math.max(1, meta.proteina_g * r.fracao), gordura: Math.max(1, meta.gordura_g * r.fracao) })
      const t = somarItens(itens, comp)
      return [{ prato: nome, itens, kcal: t.energia ?? 0, proteina: t.proteina ?? 0 }]
    })
    return { ...r, alvo, opcoes }
  })
}

/** Total do dia escolhendo a opção A de cada refeição. */
export function totalDoDia(rs: RefeicaoGerada[]): { kcal: number; proteina: number } {
  return rs.reduce((t, r) => ({ kcal: t.kcal + (r.opcoes[0]?.kcal ?? 0), proteina: t.proteina + (r.opcoes[0]?.proteina ?? 0) }), { kcal: 0, proteina: 0 })
}

export interface GrupoDeDias { nome: string; dias: number[]; meta: MetaDoDiaAlvo }

/**
 * Quantas dietas a pessoa precisa: uma para a semana toda ou, quando a meta acompanha o treino e os dias ficam mais de
 * 6% diferentes, uma para dia de treino e outra para descanso.
 */
export function gruposDeDias(dias: (MetaDoDiaAlvo & { dow: number; treino_kcal: number })[]): GrupoDeDias[] {
  if (!dias.length) return []
  const media = (xs: typeof dias): MetaDoDiaAlvo => {
    const m = (f: (d: MetaDoDiaAlvo) => number) => Math.round(xs.reduce((s, d) => s + f(d), 0) / xs.length)
    return { kcal: Math.round(m((d) => d.kcal) / 10) * 10, proteina_g: m((d) => d.proteina_g), gordura_g: m((d) => d.gordura_g) }
  }
  const grupo = (nome: string, xs: typeof dias): GrupoDeDias => ({ nome, dias: xs.map((d) => d.dow).sort(), meta: media(xs) })
  const com = dias.filter((d) => d.treino_kcal > 0)
  const sem = dias.filter((d) => !d.treino_kcal)
  if (com.length && sem.length && Math.abs(media(com).kcal / media(sem).kcal - 1) > 0.06) return [grupo('Dia de treino', com), grupo('Dia de descanso', sem)]
  return [grupo('Dia a dia', dias)]
}
