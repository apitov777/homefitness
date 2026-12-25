import { describe, expect, it, vi } from 'vitest'
import { alarmesDoDia, horasDeAgua, lerAgua, type Alarme, type Suplemento } from './alarmes'
import { dosesDoDia, saudacao } from './dia'
import { atrasou, refeicaoDaVez, resumoItens } from './hoje'
import { nomeDoPrato, PRATOS } from './cardapio'

vi.mock('./supabase', () => ({ supabase: {} }))

describe('água', () => {
  it('do primeiro ao último horário', () => {
    expect(horasDeAgua('08:00', '20:00', 120)).toEqual(['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'])
    expect(horasDeAgua('08:00', '09:00', 90)).toEqual(['08:00'])
    expect(horasDeAgua('20:00', '08:00', 60)).toEqual([])
    expect(horasDeAgua('00:00', '23:59', 30)).toHaveLength(24)
  })
  it('ler devolve o que foi escolhido', () => {
    expect(lerAgua(horasDeAgua('07:30', '21:30', 120))).toEqual({ de: '07:30', ate: '21:30', intervalo: 120 })
  })
})

const sup = (p: Partial<Suplemento>): Suplemento => ({ id: 's', pessoa_id: 'p', nome: 'Creatina', dose: 5, unidade: 'g', horas: ['08:00'], dias: [0, 1, 2, 3, 4, 5, 6], avisar: true, ...p })

describe('o que toca no dia', () => {
  const alarme = (p: Partial<Alarme>): Alarme => ({ id: 'a', pessoa_id: 'p', tipo: 'pesagem', nome: null, horas: ['07:00'], dias: [1, 3, 5], ativo: true, ...p })
  const lista = alarmesDoDia(1, {
    refeicoes: [
      { tipo: 'almoco', nome: null, hora: '12:30:00', dias: [1, 2], avisar: true }, { tipo: 'jantar', nome: null, hora: '19:30', dias: [1], avisar: false },
    ],
    treinos: [{ nome: 'A · Superiores', atividade: 'Musculação', hora: '18:30', dias: [1], avisar: true, antecedencia_min: 30 }],
    suplementos: [sup({ horas: ['08:00', '20:00'] }), sup({ dias: [2] })],
    alarmes: [alarme({}), alarme({ ativo: false }), alarme({ dias: [2] }), alarme({ tipo: 'personalizado', nome: 'Dormir', horas: ['22:30'] })],
    resumo: '21:30:00',
  })
  it('só o ligado, no dia certo e em ordem', () => {
    expect(lista.map((x) => `${x.hora} ${x.texto}`)).toEqual([
      '07:00 Pesagem', '08:00 Creatina', '12:30 Almoço', '18:00 Treino: A · Superiores às 18:30', '20:00 Creatina', '21:30 Resumo do dia', '22:30 Dormir',
    ])
  })
})

describe('Hoje', () => {
  it('doses por horário, com a marca de cada uma', () => {
    const d = dosesDoDia([sup({ horas: ['20:00', '08:00'] }), sup({ id: 'z', nome: 'Vitamina D', horas: [] })], [{ suplemento_id: 's', hora: '08:00' }], 1)
    expect(d.map((x) => [x.hora, x.suplemento.nome, x.tomada])).toEqual([['08:00', 'Creatina', true], ['12:00', 'Vitamina D', false], ['20:00', 'Creatina', false]])
  })
  it('abre a refeição da vez', () => {
    const rs = [{ id: 'cafe', hora: '07:00:00' }, { id: 'almoco', hora: '12:30' }, { id: 'jantar', hora: '19:30' }]
    expect(refeicaoDaVez(rs, '08:30')).toBe('cafe')
    expect(refeicaoDaVez(rs, '09:30')).toBe('almoco')
    expect(refeicaoDaVez(rs, '23:00')).toBe('jantar')
    expect(refeicaoDaVez(rs, null)).toBe('cafe')
    expect(refeicaoDaVez([], '08:00')).toBeNull()
  })
  it('atrasada só depois de 45 min', () => {
    expect(atrasou('07:00', '07:40')).toBe(false)
    expect(atrasou('07:00:00', '07:50')).toBe(true)
  })
  it('nome da opção pelos ingredientes', () => {
    const itens = (...n: string[]) => n.map((nome) => ({ alimento: { nome } }))
    expect(resumoItens(itens('Ovo, inteiro', 'Pão integral'))).toBe('Ovo e pão integral')
    expect(resumoItens(itens('Ovo', 'Pão', 'Maçã'))).toBe('Ovo, pão e maçã')
    expect(resumoItens(itens('Ovo', 'Pão', 'Maçã', 'Leite'))).toBe('Ovo, pão e mais 2')
    for (const p of PRATOS) expect(nomeDoPrato(p.partes.map((x) => x.op[0]))).toBe(p.nome)
    expect(nomeDoPrato(['Pizza'])).toBeNull()
  })
  it('cumprimento', () => expect([3, 9, 15, 21].map(saudacao)).toEqual(['Boa noite', 'Bom dia', 'Boa tarde', 'Boa noite']))
})
