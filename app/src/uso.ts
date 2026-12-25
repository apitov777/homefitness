// Comportamentos de tela que várias abas usam: data que vira à meia-noite, volta ao app e destino dos avisos.
import { useEffect, useRef, useState } from 'react'
import { hojeISO } from './dados'

/** Chama quando o app volta para a frente (o iPhone deixa a tela congelada por horas). */
export function aoVoltar(f: () => void): () => void {
  const ouvir = () => { if (document.visibilityState === 'visible') f() }
  document.addEventListener('visibilitychange', ouvir)
  window.addEventListener('online', ouvir)
  return () => {
    document.removeEventListener('visibilitychange', ouvir)
    window.removeEventListener('online', ouvir)
  }
}

/** A data de hoje, que se atualiza sozinha quando o dia vira ou o app volta no dia seguinte. */
export function useHoje(): string {
  const [hoje, setHoje] = useState(hojeISO)
  useEffect(() => {
    const conferir = () => setHoje(hojeISO())
    const t = setInterval(conferir, 30000)
    const parar = aoVoltar(conferir)
    return () => { clearInterval(t); parar() }
  }, [])
  return hoje
}

/** Há internet? O celular avisa quando cai e quando volta. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const conferir = () => setOnline(navigator.onLine)
    window.addEventListener('online', conferir)
    window.addEventListener('offline', conferir)
    return () => {
      window.removeEventListener('online', conferir)
      window.removeEventListener('offline', conferir)
    }
  }, [])
  return online
}

/** Guarda a última versão de uma função sem refazer os efeitos que a usam. */
export function useAtual<T>(v: T) {
  const r = useRef(v)
  r.current = v
  return r
}

export type Destino = 'hoje' | 'dieta' | 'receitas' | 'treino' | 'peso' | 'semana' | 'compras' | 'alarmes' | 'perfil' | 'rotina'
const DESTINOS: Destino[] = ['hoje', 'dieta', 'receitas', 'treino', 'peso', 'semana', 'compras', 'alarmes', 'perfil', 'rotina']
const ehDestino = (v: unknown): v is Destino => DESTINOS.includes(v as Destino)

/** "?ir=treino": o aviso abre o app já na tela certa. Tira o parâmetro da URL para não repetir ao recarregar. */
export function destinoDaUrl(): Destino | null {
  const u = new URL(location.href)
  const v = u.searchParams.get('ir')
  if (!v) return null
  u.searchParams.delete('ir')
  history.replaceState(null, '', u.pathname + u.search + u.hash)
  return ehDestino(v) ? v : null
}

/** Com o app já aberto, o service worker manda o destino por mensagem. */
export function ouvirDestinos(f: (d: Destino) => void): () => void {
  if (!('serviceWorker' in navigator)) return () => undefined
  const ouvir = (ev: MessageEvent) => { if (ehDestino(ev.data?.ir)) f(ev.data.ir) }
  navigator.serviceWorker.addEventListener('message', ouvir)
  return () => navigator.serviceWorker.removeEventListener('message', ouvir)
}
