import { createClient, type Session } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const chave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string

/** Sem internet, falha na hora: o cliente repete a leitura por 7 s antes de desistir, e o código de cancelado evita a repetição. */
const buscarNaRede: typeof fetch = (alvo, opcoes) =>
  navigator.onLine === false ? Promise.reject(Object.assign(new TypeError('Failed to fetch'), { code: 'ABORT_ERR' })) : fetch(alvo, opcoes)

// persistSession guarda a sessão no armazenamento do app instalado: entrou uma vez, abre direto.
export const supabase = createClient(url, chave, {
  global: { fetch: buscarNaRede },
  // Com uma barrinha de sinal o pedido pode ficar pendurado por minutos.
  db: { timeout: 20000 },
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

/** A sessão gravada no aparelho. Sem internet, o Supabase não renova o acesso vencido e devolve "sem sessão": o app usa esta para abrir. */
export function sessaoGuardada(): Session | null {
  try {
    const s = localStorage.getItem(`sb-${new URL(url).hostname.split('.')[0]}-auth-token`)
    const v = s ? (JSON.parse(s) as Session) : null
    return v?.user ? v : null
  } catch {
    return null
  }
}
