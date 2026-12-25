// Contas dos gráficos de linha no tempo (a tela está em telas/Grafico.tsx).

/** Marcas redondas (1, 2, 2,5 ou 5 × 10ⁿ) que cobrem o intervalo. */
export function marcasRedondas(min: number, max: number, alvo = 4): number[] {
  const faixa = max - min || Math.abs(max) * 0.1 || 1
  const bruto = faixa / alvo
  const pot = 10 ** Math.floor(Math.log10(bruto))
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((p) => p >= bruto) ?? 10 * pot
  const inicio = Math.floor(min / passo) * passo
  const lista: number[] = []
  for (let v = inicio; ; v += passo) {
    lista.push(Math.round(v * 1000) / 1000)
    if (v >= max - passo * 1e-6) break
  }
  return lista.length > 1 ? lista : [lista[0], lista[0] + passo]
}

/** A meta entra no gráfico quando cabe sem achatar a linha; longe demais, fica só no texto. */
export function metaCabe(min: number, max: number, meta: number, folga: number): boolean {
  const faixa = Math.max(max - min, folga)
  return meta >= min - faixa * 1.5 && meta <= max + faixa * 1.5
}

export const diasDesde = (iso: string, base: string) => Math.round((Date.parse(iso + 'T12:00:00Z') - Date.parse(base + 'T12:00:00Z')) / 86400000)
