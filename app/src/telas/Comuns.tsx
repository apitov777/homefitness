import type { ReactNode } from 'react'
import type { Pessoa } from '../dados'
import { DIAS_SEMANA } from '../dados'
import Icone, { type NomeIcone } from './Icones'

/** De quem é a tela. Com uma pessoa só na família, não aparece. */
export function EscolherPessoa({ pessoas, sel, onSel }: { pessoas: Pessoa[]; sel: string | undefined; onSel: (id: string) => void }) {
  if (pessoas.length < 2) return null
  return (
    <div className="chips" role="group" aria-label="De quem">
      {pessoas.map((x) => (
        <button key={x.id} type="button" className={x.id === sel ? 'ativa' : ''} aria-pressed={x.id === sel} onClick={() => onSel(x.id)}>{x.nome}</button>
      ))}
    </div>
  )
}

/** Dias da semana, de segunda a domingo como na tela da Semana. */
const ORDEM = [1, 2, 3, 4, 5, 6, 0]

export function EscolherDias({ dias, onDias, rotulo = 'Dias' }: { dias: number[]; onDias: (d: number[]) => void; rotulo?: string }) {
  return (
    <fieldset className="quem">
      <legend>{rotulo}</legend>
      <div className="dias">
        {ORDEM.map((i) => (
          <button
            key={i} type="button" className={dias.includes(i) ? 'ativa' : ''} aria-pressed={dias.includes(i)}
            onClick={() => onDias(dias.includes(i) ? dias.filter((x) => x !== i) : [...dias, i].sort())}
          >
            {DIAS_SEMANA[i]}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export function Segmentos<T extends string>({ partes, sel, onSel }: { partes: { id: T; nome: string }[]; sel: T; onSel: (p: T) => void }) {
  return (
    <div className="segmentos" role="tablist">
      {partes.map((p) => (
        <button key={p.id} type="button" role="tab" aria-selected={sel === p.id} className={sel === p.id ? 'ativa' : ''} onClick={() => onSel(p.id)}>{p.nome}</button>
      ))}
    </div>
  )
}

/** Liga e desliga, no formato do iPhone. */
export function Chave({ ligada, onMudar, rotulo, desativada }: { ligada: boolean; onMudar: (v: boolean) => void; rotulo: string; desativada?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={ligada} aria-label={rotulo} disabled={desativada} className={'chave' + (ligada ? ' ligada' : '')} onClick={() => onMudar(!ligada)}>
      <span />
    </button>
  )
}

export function Vazio({ icone, titulo, texto, children }: { icone: NomeIcone; titulo: string; texto: string; children?: ReactNode }) {
  return (
    <section className="cartao vazio">
      <Icone nome={icone} tamanho={34} />
      <strong>{titulo}</strong>
      <p>{texto}</p>
      {children}
    </section>
  )
}
