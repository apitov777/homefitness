// Bipe do fim do descanso e tela acesa durante o treino.
import { aoVoltar } from './uso'

let ctx: AudioContext | null = null

/** O iPhone só libera som depois de um toque: chamar ao marcar a série. */
export function prepararSom() {
  try {
    ctx ??= new AudioContext()
    // "transient" toca por cima da música sem parar o Spotify (Safari 17+).
    const sessao = (navigator as unknown as { audioSession?: { type: string } }).audioSession
    if (sessao) sessao.type = 'transient'
    if (ctx.state === 'suspended') void ctx.resume()
  } catch { /* sem áudio: fica o aviso na tela */ }
}

export function bipe() {
  navigator.vibrate?.([200, 100, 200])
  if (!ctx || ctx.state !== 'running') return
  for (const [i, f] of [880, 880, 1175].entries()) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    const t = ctx.currentTime + i * 0.22
    o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
    o.connect(g).connect(ctx.destination)
    o.start(t)
    o.stop(t + 0.2)
  }
}

/** Mantém a tela acesa até chamar a função devolvida; o sistema solta a trava quando o app sai da frente. */
export function manterTelaAcesa(): () => void {
  let trava: WakeLockSentinel | null = null
  let ativo = true
  const pedir = async () => {
    try {
      const nova = await navigator.wakeLock?.request('screen')
      if (!ativo) void nova?.release()
      else trava = nova ?? null
    } catch { /* bateria baixa ou sem suporte */ }
  }
  void pedir()
  const parar = aoVoltar(pedir)
  return () => {
    ativo = false
    parar()
    void trava?.release()
  }
}
