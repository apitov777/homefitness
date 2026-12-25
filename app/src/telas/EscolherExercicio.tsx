import { useEffect, useMemo, useState } from 'react'
import { erroTexto, semAcento } from '../dados'
import {
  carregarExercicios, criarExercicio, EQUIPAMENTOS, GRUPOS, nomeGrupo, type Equipamento, type Exercicio, type Grupo,
} from '../treino'
import Folha from './Folha'

const nomeEquip = (e: string) => EQUIPAMENTOS.find((x) => x.valor === e)?.nome ?? e

/** Lista de exercícios com busca e filtro por músculo; o que faltar, a família cria na hora. */
export default function EscolherExercicio({ familiaId, titulo = 'Escolher exercício', grupoInicial = null, jaTem = [], onEscolher, onFechar }: {
  familiaId: string
  titulo?: string
  grupoInicial?: Grupo | null
  jaTem?: string[]
  onEscolher: (e: Exercicio) => void
  onFechar: () => void
}) {
  const [lista, setLista] = useState<Exercicio[]>([])
  const [termo, setTermo] = useState('')
  const [grupo, setGrupo] = useState<Grupo | null>(grupoInicial)
  const [criando, setCriando] = useState(false)
  const [novo, setNovo] = useState<{ grupo: Grupo; equipamento: Equipamento; medida: 'reps' | 'segundos' }>({ grupo: grupoInicial ?? 'peito', equipamento: 'halteres', medida: 'reps' })
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    carregarExercicios().then(setLista).catch((e) => setErro(erroTexto(e)))
  }, [])

  const partes = semAcento(termo).split(/\s+/).filter(Boolean)
  const achados = useMemo(
    () => lista.filter((e) => (!grupo || e.grupo === grupo || e.secundarios.includes(grupo)) && partes.every((p) => semAcento(e.nome).includes(p)))
      .sort((a, b) => Number(b.grupo === grupo) - Number(a.grupo === grupo) || a.nome.localeCompare(b.nome, 'pt-BR')),
    [lista, termo, grupo],
  )

  async function criar() {
    setErro(null)
    try {
      onEscolher(await criarExercicio(familiaId, { nome: termo.trim(), ...novo }))
    } catch (e) {
      setErro(erroTexto(e))
    }
  }

  return (
    <Folha titulo={titulo} acao="Fechar" onFechar={onFechar}>
      <input type="search" className="busca" aria-label="Buscar exercício" placeholder="Buscar: supino, agachamento, rosca…" value={termo} onChange={(e) => { setTermo(e.target.value); setCriando(false) }} />
      <div className="chips" role="group" aria-label="Músculo">
        <button type="button" className={grupo === null ? 'ativa' : ''} onClick={() => setGrupo(null)}>Todos</button>
        {GRUPOS.map((g) => (
          <button key={g.valor} type="button" className={grupo === g.valor ? 'ativa' : ''} onClick={() => setGrupo(grupo === g.valor ? null : g.valor)}>{g.nome}</button>
        ))}
      </div>
      {erro && <p className="erro">{erro}</p>}
      <ul className="lista-exercicios">
        {achados.map((e) => (
          <li key={e.id}>
            <button type="button" onClick={() => onEscolher(e)}>
              <strong>{e.nome}</strong>
              <small>{nomeGrupo(e.grupo)} · {nomeEquip(e.equipamento)}{jaTem.includes(e.id) ? ' · já está na ficha' : ''}</small>
            </button>
          </li>
        ))}
      </ul>
      {!achados.length && lista.length > 0 && !criando && (
        <p className="dica">Nenhum exercício com esse nome.{!termo.trim() && ' Digite o nome para criar um seu.'}</p>
      )}
      {termo.trim().length > 2 && !criando && (
        <button type="button" className="link" onClick={() => setCriando(true)}>＋ Criar “{termo.trim()}”</button>
      )}
      {criando && (
        <div className="opcao-editor">
          <strong>{termo.trim()}</strong>
          <div className="linha">
            <label>Músculo
              <select value={novo.grupo} onChange={(e) => setNovo({ ...novo, grupo: e.target.value as Grupo })}>
                {GRUPOS.map((g) => <option key={g.valor} value={g.valor}>{g.nome}</option>)}
              </select>
            </label>
            <label>Equipamento
              <select value={novo.equipamento} onChange={(e) => setNovo({ ...novo, equipamento: e.target.value as Equipamento })}>
                {EQUIPAMENTOS.map((g) => <option key={g.valor} value={g.valor}>{g.nome}</option>)}
              </select>
            </label>
          </div>
          <label>Conta em
            <select value={novo.medida} onChange={(e) => setNovo({ ...novo, medida: e.target.value as 'reps' | 'segundos' })}>
              <option value="reps">Repetições</option>
              <option value="segundos">Segundos</option>
            </select>
          </label>
          <button type="button" className="primario" onClick={criar}>Criar exercício</button>
        </div>
      )}
    </Folha>
  )
}
