import { beforeEach, describe, expect, it, vi } from 'vitest'
import { aoChegarAtraso, comCopia, comPrazo, gravarLocal, lerLocal, limparLocal } from './local'

const guardado = new Map<string, string>()
vi.stubGlobal('localStorage', new Proxy({
  getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => guardado.set(k, v), removeItem: (k: string) => guardado.delete(k),
}, { ownKeys: () => [...guardado.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }))
const rede = { onLine: true }
vi.stubGlobal('navigator', rede)

const depois = <T,>(ms: number, v: T) => new Promise<T>((ok) => setTimeout(() => ok(v), ms))

beforeEach(() => { guardado.clear(); rede.onLine = true; vi.useFakeTimers() })

describe('cópia no celular', () => {
  it('com internet, vale o que veio do banco e fica a cópia', async () => {
    gravarLocal('hf.copia.x', 'velho')
    expect(await comCopia('x', async () => 'novo')).toBe('novo')
    expect(lerLocal('hf.copia.x')).toBe('novo')
  })
  it('sem internet, a cópia sai na hora, sem tentar a rede', async () => {
    gravarLocal('hf.copia.x', 'velho'); rede.onLine = false
    const buscar = vi.fn()
    expect(await comCopia('x', buscar)).toBe('velho')
    expect(buscar).not.toHaveBeenCalled()
  })
  it('cópia de outro dia não serve', async () => {
    gravarLocal('hf.copia.x', { dia: 1 }); rede.onLine = false
    await expect(comCopia('x', () => Promise.reject(new Error('Failed to fetch')), (c: { dia: number }) => c.dia === 2)).rejects.toThrow()
  })
  it('erro do banco não vira cópia velha', async () => {
    gravarLocal('hf.copia.x', 'velho')
    await expect(comCopia('x', () => Promise.reject(new Error('sem permissão')))).rejects.toThrow('sem permissão')
  })
  it('sinal fraco: mostra a cópia, avisa quando a leitura chega diferente e não soma esperas', async () => {
    gravarLocal('hf.copia.x', 'velho'); gravarLocal('hf.copia.y', 'igual')
    const chegou = vi.fn(); const parar = aoChegarAtraso(chegou)
    const a = comCopia('x', () => depois(15000, 'novo'))
    await vi.advanceTimersByTimeAsync(3000); expect(await a).toBe('velho')
    const b = comCopia('y', () => depois(15000, 'igual'))
    await vi.advanceTimersByTimeAsync(250); expect(await b).toBe('igual')
    await vi.advanceTimersByTimeAsync(20000)
    expect(chegou.mock.calls).toEqual([['x']])
    expect(lerLocal('hf.copia.x')).toBe('novo')
    parar()
  })
  it('prazo: devolve a reserva, ou o erro se vier antes', async () => {
    const a = comPrazo(depois(9000, 1), 1000, () => 2); await vi.advanceTimersByTimeAsync(1000); expect(await a).toBe(2)
    await expect(comPrazo(Promise.reject(new Error('x')), 1000, () => 2)).rejects.toThrow('x')
  })
  it('sair da conta apaga as cópias, mas não o treino que ainda não subiu', () => {
    gravarLocal('hf.copia.x', 1); gravarLocal('hf.treino.fila', [1]); limparLocal()
    expect([...guardado.keys()]).toEqual(['hf.treino.fila'])
  })
})
