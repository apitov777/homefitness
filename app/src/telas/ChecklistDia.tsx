import { useEffect, useState } from 'react'
import type { Contexto } from '../App'
import { carregarSuplementos, descreverDose, type Suplemento } from '../alarmes'
import { erroTexto, fmt, type Meta, type Pessoa } from '../dados'
import { apagarAgua, carregarAgua, carregarTomados, dosesDoDia, marcarTomado, registrarAgua, type Copo, type Dose, type Tomado } from '../dia'
import { comCopia } from '../local'
import { carregarMedidas, metaRefeita, type Medida } from '../peso'
import { diaDaSemana, nomeTreino, type MetaDia, type Treino } from '../semana'
import { apagarSessao, carregarSessoes, marcarTreino, type Sessao } from '../treino'
import Folha from './Folha'
import Icone from './Icones'
import { PesagemRapida } from './Peso'

const COPOS = [200, 300, 500]

interface Leitura { chave: string; medidas: Medida[]; sessoes: Sessao[]; copos: Copo[]; suplementos: Suplemento[]; tomados: Tomado[] }
const lidas = new Map<string, Leitura>()

async function lerChecklist(pessoaId: string, data: string): Promise<Leitura> {
  const [medidas, sessoes, copos, suplementos] = await Promise.all([
    carregarMedidas(pessoaId), carregarSessoes([pessoaId], data, data), carregarAgua(pessoaId, data), carregarSuplementos([pessoaId], data),
  ])
  return { chave: pessoaId + data, medidas, sessoes, copos, suplementos, tomados: await carregarTomados(suplementos.map((x) => x.id), data) }
}

/** O dia além da comida: peso, treino, água e suplementos, cada um com um toque. */
export default function ChecklistDia({ ctx, pessoa, data, ehHoje, treinos, meta, metaDia, versao }: {
  ctx: Contexto; pessoa: Pessoa; data: string; ehHoje: boolean; treinos: Treino[]; meta: Meta | undefined; metaDia: MetaDia | undefined; versao: number
}) {
  const chave = pessoa.id + data
  const [lido, setLido] = useState<Leitura | null>(null)
  const l = lido?.chave === chave ? lido : lidas.get(chave) ?? null
  const [pesando, setPesando] = useState(false)
  const [outroCopo, setOutroCopo] = useState(false)
  const [ml, setMl] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let vivo = true
    const ler = () => lerChecklist(pessoa.id, data)
    ;(ehHoje ? comCopia('checklist.' + pessoa.id, ler) : ler())
      .then((x) => {
        // Sem internet e com a cópia de outro dia: não serve para este.
        if (x.chave !== chave) throw new Error('Failed to fetch')
        lidas.set(chave, x)
        if (vivo) { setLido(x); setErro(null) }
      })
      .catch((e) => vivo && setErro(erroTexto(e)))
    return () => { vivo = false }
  }, [pessoa.id, data, versao, tick])

  async function agir(f: () => Promise<unknown>, avisar = false) {
    setOcupado(true)
    setErro(null)
    try {
      await f()
      if (avisar) ctx.dadosMudaram()
      else setTick((t) => t + 1)
    } catch (e) {
      setErro(erroTexto(e))
      setLido(lidas.get(chave) ?? null)
    }
    setOcupado(false)
  }

  if (!l) return erro ? <p className="erro">{erro}</p> : <section className="cartao checklist-dia"><p className="dica">Carregando…</p></section>

  const { medidas, sessoes, copos, suplementos, tomados } = l
  const deHoje = medidas.find((m) => m.data === data && m.peso_kg != null)
  const ultimo = [...medidas].reverse().find((m) => m.peso_kg != null && m.data <= data)
  const bebido = copos.reduce((s, c) => s + c.ml, 0)
  const metaAgua = meta?.agua_ml ? Number(meta.agua_ml) : null
  const doses = dosesDoDia(suplementos, tomados, diaDaSemana(data))
  const doDia = treinos.filter((t) => t.dias.includes(diaDaSemana(data)))
  const extras = sessoes.filter((s) => s.status === 'feito' && !doDia.some((t) => t.id === s.treino_plano_id))
  const ativa = ctx.sessaoAtiva?.pessoaId === pessoa.id ? ctx.sessaoAtiva : null
  const vencida = ehHoje && metaRefeita(pessoa, medidas, meta)
  /** Marca na hora e grava em seguida; se falhar, volta ao que está gravado. */
  function tomar(d: Dose, sim: boolean) {
    setLido({ ...l!, tomados: sim ? [...tomados, { suplemento_id: d.suplemento.id, hora: d.hora }] : tomados.filter((t) => t.suplemento_id !== d.suplemento.id || t.hora !== d.hora) })
    agir(() => marcarTomado(d.suplemento.id, data, d.hora, sim))
  }
  const beber = (q: number) => agir(async () => { await registrarAgua(pessoa.id, data, q); setOutroCopo(false); setMl('') })

  return (
    <section className="cartao checklist-dia">
      <h2>{ehHoje ? 'Hoje' : 'Neste dia'}</h2>
      {vencida && (
        <p className="aviso-caixa">A meta de {fmt(meta?.kcal)} kcal ficou desatualizada: o certo agora é {fmt(vencida.nova.kcal)} kcal. <button type="button" className="link inline" onClick={() => ctx.irPara('peso')}>Ver e atualizar</button></p>
      )}

      {(ehHoje || deHoje) && (
        <div className={'item-dia' + (deHoje ? ' feito' : '')}>
          <Icone nome="peso" tamanho={22} />
          <span className="item-texto"><strong>{deHoje ? `${fmt(deHoje.peso_kg, 1)} kg` : 'Peso'}</strong><small>{deHoje ? 'pesagem do dia' : ultimo ? `última: ${fmt(ultimo.peso_kg, 1)} kg em ${ultimo.data.slice(8)}/${ultimo.data.slice(5, 7)}` : 'nenhuma pesagem ainda'}</small></span>
          <button type="button" className={deHoje ? 'link' : 'acao'} onClick={() => setPesando(true)}>{deHoje ? 'corrigir' : 'Pesar'}</button>
        </div>
      )}

      {doDia.map((t) => {
        const s = sessoes.find((x) => x.treino_plano_id === t.id && x.status !== 'andamento')
        const andando = ativa?.treinoId === t.id
        return (
          <div key={t.id} className={'item-dia' + (s?.status === 'feito' ? ' feito' : '')}>
            <Icone nome="treino" tamanho={22} />
            <span className="item-texto"><strong>{nomeTreino(t)}</strong><small>
              {s ? (s.status === 'feito' ? `feito, ${s.minutos ?? t.minutos} min` : 'não fui') : `${t.hora ? t.hora + ' · ' : ''}${t.minutos} min${t.exercicios.length ? ` · ${t.exercicios.length} exercícios` : ''}`}
            </small></span>
            {s ? <button type="button" className="link" disabled={ocupado} onClick={() => (s.status === 'pulado' || confirm('Apagar este treino e as séries anotadas?')) && agir(() => apagarSessao(s.id), true)}>desfazer</button>
              : ehHoje && t.exercicios.length ? <button type="button" className="acao" onClick={() => (andando ? ctx.abrirSessao() : ctx.iniciarTreino(t, pessoa.id))}>{andando ? 'Continuar' : 'Começar'}</button>
                : <button type="button" className="acao" disabled={ocupado} onClick={() => agir(() => marcarTreino(pessoa.id, t, data, 'feito'), true)}>Fiz</button>}
          </div>
        )
      })}
      {extras.map((s) => (
        <div key={s.id} className="item-dia feito">
          <Icone nome="treino" tamanho={22} /><span className="item-texto"><strong>{s.nome}</strong><small>feito, {s.minutos} min</small></span>
          <button type="button" className="link" onClick={() => ctx.irPara('treino')}>ver</button>
        </div>
      ))}
      {metaDia?.pelo_treino && metaDia.treino_kcal > 0 && <p className="dica recuo">Dia de treino: a meta sobe para {fmt(metaDia.kcal)} kcal (≈ {fmt(metaDia.treino_kcal)} kcal do treino).</p>}

      <div className={'item-dia agua' + (metaAgua && bebido >= metaAgua ? ' feito' : '')}>
        <Icone nome="agua" tamanho={22} />
        <span className="item-texto"><strong>{fmt(bebido)}{metaAgua ? ` de ${fmt(metaAgua)}` : ''} mL</strong>
          {metaAgua ? <span className="trilho"><span className="enchimento" style={{ width: Math.min(100, (bebido / metaAgua) * 100) + '%' }} /></span> : <small>de água</small>}</span>
        {copos.length > 0 && <button type="button" className="link" disabled={ocupado} onClick={() => agir(() => apagarAgua(copos[copos.length - 1].id))}>desfazer</button>}
      </div>
      <div className="copos">
        {COPOS.map((q) => <button key={q} type="button" disabled={ocupado} onClick={() => beber(q)}>+{q} mL</button>)}
        <button type="button" onClick={() => setOutroCopo(true)}>outro</button>
      </div>

      {doses.map((d) => {
        const chave = d.suplemento.id + d.hora
        return (
          <label key={chave} className={'item-dia dose' + (d.tomada ? ' feito' : '')}>
            <Icone nome="comprimido" tamanho={22} />
            <span className="item-texto"><strong>{d.suplemento.nome}</strong><small>{[d.suplemento.horas.length ? d.hora : null, descreverDose(d.suplemento)].filter(Boolean).join(' · ') || 'uma vez no dia'}</small></span>
            <input type="checkbox" checked={d.tomada} disabled={ocupado} aria-label={`Tomei ${d.suplemento.nome}`} onChange={(e) => tomar(d, e.target.checked)} />
          </label>
        )
      })}
      {erro && <p className="erro">{erro}</p>}

      {pesando && (
        <Folha titulo={`Peso de ${pessoa.nome}`} acao="Fechar" onFechar={() => setPesando(false)}>
          <PesagemRapida compacta pessoa={pessoa} ultimo={deHoje?.peso_kg ?? ultimo?.peso_kg ?? null} data={data} onSalvo={() => { setPesando(false); ctx.dadosMudaram() }} />
          <p className="dica">De manhã, em jejum e depois do banheiro. A tendência fica na aba Peso.</p>
        </Folha>
      )}
      {outroCopo && (
        <Folha titulo="Água" acao="Fechar" onFechar={() => setOutroCopo(false)}>
          <form onSubmit={(e) => { e.preventDefault(); const q = Math.round(Number(ml)); if (q >= 10 && q <= 5000) beber(q) }}>
            <label>Quanto<span className="com-unidade"><input inputMode="numeric" autoFocus value={ml} onChange={(e) => setMl(e.target.value.replace(/\D/g, ''))} />mL</span></label>
            <button className="primario" disabled={ocupado || !(Number(ml) >= 10 && Number(ml) <= 5000)}>Somar</button>
          </form>
        </Folha>
      )}
    </section>
  )
}
