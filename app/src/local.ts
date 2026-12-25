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

/** O pedido nem chegou ao servidor (Chrome: "Failed to fetch"; Safari: "Load failed"). */
export function semInternet(e: unknown): boolean {
  return navigator.onLine === false || /failed to fetch|load failed|networkerror|network request failed|fetch failed/i.test(mensagem(e))
}

/** Busca no banco e guarda uma cópia; sem internet, devolve a cópia da última vez. */
export async function comCopia<T>(chave: string, buscar: () => Promise<T>): Promise<T> {
  try {
    const v = await buscar()
    gravarLocal(COPIA + chave, v)
    return v
  } catch (e) {
    const v = semInternet(e) ? lerLocal<T>(COPIA + chave) : null
    if (v == null) throw e
    return v
  }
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
