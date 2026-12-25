// O que fica guardado no celular: cópia da última leitura (para abrir sem internet) e a fila do que não subiu.

const PREFIXO = 'hf.'
const COPIA = 'hf.copia.'

export function lerLocal<T>(chave: string): T | null {
  try {
    const s = localStorage.getItem(chave)
    return s ? (JSON.parse(s) as T) : null
  } catch {
    return null
  }
}

export function gravarLocal(chave: string, valor: unknown) {
  try {
    if (valor == null) localStorage.removeItem(chave)
    else localStorage.setItem(chave, JSON.stringify(valor))
  } catch { /* sem espaço ou modo privado: segue só em memória */ }
}

const mensagem = (e: unknown) => (e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e))

/** O pedido nem chegou ao servidor (Chrome: "Failed to fetch"; Safari: "Load failed") ou passou do prazo. */
export function semInternet(e: unknown): boolean {
  return navigator.onLine === false || /failed to fetch|load failed|networkerror|network request failed|fetch failed|aborterror|timeouterror|signal timed out|signal is aborted/i.test(mensagem(e))
}

/** Espera até o prazo; passou, segue com a reserva (o pedido continua por trás). */
export function comPrazo<T>(p: Promise<T>, ms: number, reserva: () => T): Promise<T> {
  return new Promise((ok, falha) => {
    const t = setTimeout(() => ok(reserva()), ms)
    p.then(ok, falha).finally(() => clearTimeout(t))
  })
}

const ouvintes = new Set<(chave: string) => void>()
/** Avisa quando uma leitura lenta termina depois de a tela já ter aberto com a cópia, e só se veio algo diferente. */
export function aoChegarAtraso(f: (chave: string) => void): () => void {
  ouvintes.add(f)
  return () => { ouvintes.delete(f) }
}

const PRAZO_COPIA = 3000
/** Até quando tratar o sinal como fraco: as leituras seguintes não esperam de novo, senão as esperas se somam. */
let fracoAte = 0

/**
 * Busca no banco e guarda uma cópia. Sem internet, devolve a cópia na hora; com sinal fraco, depois de 3 s.
 * `serve` recusa uma cópia que não vale mais (a de Hoje, quando é de outro dia).
 */
export async function comCopia<T>(chave: string, buscar: () => Promise<T>, serve: (copia: T) => boolean = () => true): Promise<T> {
  const guardada = lerLocal<T>(COPIA + chave)
  const copia = guardada != null && serve(guardada) ? guardada : null
  if (copia != null && navigator.onLine === false) return copia
  let mostrouCopia = false
  const leitura = buscar().then((v) => {
    if (!mostrouCopia) fracoAte = 0
    const mudou = mostrouCopia && JSON.stringify(v) !== JSON.stringify(copia)
    gravarLocal(COPIA + chave, v)
    if (mudou) ouvintes.forEach((f) => f(chave))
    return v
  })
  if (copia == null) return leitura
  const usarCopia = () => {
    mostrouCopia = true
    fracoAte = performance.now() + 60000
    return copia
  }
  return comPrazo(leitura.catch((e) => { if (semInternet(e)) return usarCopia(); throw e }), performance.now() < fracoAte ? 250 : PRAZO_COPIA, usarCopia)
}

/** Ao sair da conta, as cópias somem do aparelho. O treino que ainda não subiu fica: sair não pode apagar o que não foi salvo. */
export function limparLocal() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIXO) && !k.startsWith('hf.treino.')) localStorage.removeItem(k)
  } catch { /* sem localStorage não há o que limpar */ }
}

/** Pede ao navegador para não apagar os dados do app quando faltar espaço. */
export function pedirArmazenamentoFixo() {
  navigator.storage?.persist?.().catch(() => undefined)
}
