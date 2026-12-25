import type { ReactNode } from 'react'

// Ícones em traço, na mesma espessura, que acompanham a cor do texto.
const TRACOS = {
  hoje: <><path d="M4 11.2 12 4l8 7.2" /><path d="M6 9.6V19a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9.6" /><path d="M10 20v-5.5h4V20" /></>,
  dieta: <><path d="M7 3v18" /><path d="M4.5 3v5a2.5 2.5 0 0 0 5 0V3" /><path d="M17 21v-7" /><path d="M17 14c-2 0-3-1.6-3-5 0-3.6 1.4-6 3-6v11Z" /></>,
  receitas: <><path d="M12 6.5C10.4 5.2 8.2 4.6 4 4.6v13.6c4.2 0 6.4.6 8 1.9 1.6-1.3 3.8-1.9 8-1.9V4.6c-4.2 0-6.4.6-8 1.9Z" /><path d="M12 6.5v13.6" /></>,
  treino: <><path d="M8 12h8" /><rect x="4.6" y="7" width="3.4" height="10" rx="1.2" /><rect x="16" y="7" width="3.4" height="10" rx="1.2" /><path d="M2.4 10v4M21.6 10v4" /></>,
  peso: <><rect x="4" y="4" width="16" height="16" rx="3.4" /><path d="M8 10.2a5.6 5.6 0 0 1 8 0l-1.8 2.2H9.8L8 10.2Z" /><path d="m12 12.2 1.2-2.4" /></>,
  compras: <><path d="M3 4h2.2l2.2 10.4a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L20 7.6H6" /><circle cx="9.4" cy="19" r="1.4" /><circle cx="16.6" cy="19" r="1.4" /></>,
  sino: <><path d="M6 10a6 6 0 0 1 12 0c0 4.6 1.8 5.8 1.8 5.8H4.2S6 14.6 6 10Z" /><path d="M10 19a2.1 2.1 0 0 0 4 0" /></>,
  sinoOff: <><path d="M8 5.6A6 6 0 0 1 18 10c0 2 .3 3.3.7 4.2M15.8 15.8H4.2S6 14.6 6 10c0-.6.1-1.2.3-1.7" /><path d="M10 19a2.1 2.1 0 0 0 4 0" /><path d="m4 4 16 16" /></>,
  agua: <path d="M12 3.5s6 6.3 6 10.6a6 6 0 0 1-12 0C6 9.8 12 3.5 12 3.5Z" />,
  comprimido: <><rect x="2.8" y="8.2" width="18.4" height="7.6" rx="3.8" transform="rotate(-45 12 12)" /><path d="m9.3 9.3 5.4 5.4" /></>,
  relogio: <><circle cx="12" cy="12" r="8.2" /><path d="M12 7.4V12l3 2" /></>,
  regua: <><rect x="2.5" y="8" width="19" height="8" rx="1.6" /><path d="M6.5 8v3M10.2 8v4M13.9 8v3M17.6 8v4" /></>,
  semana: <><rect x="4" y="5" width="16" height="15" rx="2.4" /><path d="M4 9.8h16M8.5 3v4M15.5 3v4" /></>,
  grafico: <><path d="M4 4v15a1 1 0 0 0 1 1h15" /><path d="m7.5 14.5 3.5-4 3 2.5 4.5-6" /></>,
  editar: <><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17l-1 3Z" /></>,
  trocar: <><path d="M4 8.5h14l-3.2-3.2M20 15.5H6l3.2 3.2" /></>,
  certo: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  subir: <path d="m6 14.5 6-6 6 6" />,
  descer: <path d="m6 9.5 6 6 6-6" />,
  ajuda: <><circle cx="12" cy="12" r="8.2" /><path d="M9.8 9.7a2.3 2.3 0 1 1 3.3 2.3c-.8.4-1.1.9-1.1 1.7" /><path d="M12 16.4v.1" /></>,
  magica: <><path d="M12 4v4M12 16v4M4 12h4M16 12h4" /><path d="m7 7 2 2M15 15l2 2M17 7l-2 2M9 15l-2 2" /></>,
  trofeu: <><path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" /><path d="M8 5.5H4.8c0 3 1.2 4.7 3.4 4.9M16 5.5h3.2c0 3-1.2 4.7-3.4 4.9M12 13v3.5M8.5 20h7M10 16.5h4L15 20H9l1-3.5Z" /></>,
} satisfies Record<string, ReactNode>

export type NomeIcone = keyof typeof TRACOS

export default function Icone({ nome, tamanho = 24 }: { nome: NomeIcone; tamanho?: number }) {
  return (
    <svg
      className="svg-icone" width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false"
    >
      {TRACOS[nome]}
    </svg>
  )
}
