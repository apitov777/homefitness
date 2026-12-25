import { useEffect, type ReactNode } from 'react'
import { useAtual } from '../uso'

/** Folha que sobe de baixo, como as do iPhone. Tocar fora ou apertar Esc fecha. */
export default function Folha({ titulo, onFechar, acao = 'OK', children }: { titulo: string; onFechar: () => void; acao?: string; children: ReactNode }) {
  const fechar = useAtual(onFechar)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar.current() }
    // A tela de trás não rola junto com a folha.
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', tecla)
    return () => {
      document.body.style.overflow = antes
      document.removeEventListener('keydown', tecla)
    }
  }, [])
  return (
    <div className="folha-fundo" onClick={onFechar}>
      <div className="folha" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="folha-topo">
          <h2>{titulo}</h2>
          <button type="button" className="link" onClick={onFechar}>{acao}</button>
        </div>
        {children}
      </div>
    </div>
  )
}
