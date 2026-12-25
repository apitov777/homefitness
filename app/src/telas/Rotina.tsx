import { useEffect, useMemo, useState } from 'react'
import type { Contexto } from '../App'
import { aplicarAlarmes, carregarAlarmes, horasDeAgua, lerAgua, PADRAO } from '../alarmes'
import { carregarDietas, carregarMetasVigentes, descreverDias, erroTexto, fmt, salvarMeta, type Meta, type Pessoa } from '../dados'
import { carregarMedidas, metaRefeita, type Medida } from '../peso'
import { carregarTreinos, nomeTreino, type Treino } from '../semana'
import { carregarExercicios, montarPrograma, type Exercicio } from '../treino'
import { EsteAparelho } from './Alarmes'
import { Chave, EscolherDias } from './Comuns'
import Icone from './Icones'
import { PerguntasDieta, PreviaDietas, salvarDietas, useDietas } from './MontarDieta'
import { PerguntasTreino, PreviaPrograma, salvarPrograma, TREINO_PADRAO, type EscolhasTreino } from './MontarTreino'

type Passo = { tipo: 'inicio' } | { tipo: 'treino'; pessoa: Pessoa } | { tipo: 'dieta' } | { tipo: 'alarmes' } | { tipo: 'pronto' }

interface Situacao { metas: Record<string, Meta>; medidas: Record<string, Medida[]>; treinos: Treino[]; comDieta: Set<string> }

const lista = (nomes: string[]) => nomes.join(', ').replace(/, ([^,]*)$/, ' e $1')

/** Configura treino, dieta, pesagem e alarmes de uma vez. Cada passo grava ao continuar; dá para pular e voltar depois. */
export default function Rotina({ ctx, onFim }: { ctx: Contexto; onFim: () => void }) {
  const [quem, setQuem] = useState<string[]>(ctx.pessoas.map((p) => p.id))
  const pessoas = useMemo(() => ctx.pessoas.filter((p) => quem.includes(p.id)), [ctx.pessoas, quem])
  const passos: Passo[] = [{ tipo: 'inicio' }, ...pessoas.map((pessoa) => ({ tipo: 'treino' as const, pessoa })), { tipo: 'dieta' }, { tipo: 'alarmes' }, { tipo: 'pronto' }]
  const [n, setN] = useState(0)
  const [s, setS] = useState<Situacao | null>(null)
  const [versao, setVersao] = useState(0)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [feito, setFeito] = useState<string[]>([])
  const passo = passos[Math.min(n, passos.length - 1)]

  useEffect(() => {
    let vivo = true
    const ids = ctx.pessoas.map((p) => p.id)
    Promise.all([carregarMetasVigentes(ids), Promise.all(ids.map(carregarMedidas)), carregarTreinos(ids), carregarDietas(ids)])
      .then(([metas, ms, treinos, dietas]) => {
        if (vivo) setS({ metas, medidas: Object.fromEntries(ids.map((id, i) => [id, ms[i]])), treinos, comDieta: new Set(dietas.filter((d) => d.dias.length).map((d) => d.pessoa_id)) })
      })
      .catch((e) => vivo && setErro(erroTexto(e)))
    return () => { vivo = false }
  }, [ctx.pessoas, versao])

  function ir(k: number) {
    setErro(null)
    setN(k)
    window.scrollTo(0, 0)
  }
  /** Grava o passo e segue; se falhar, fica na tela com o erro. */
  async function gravar(f: () => Promise<string | null>) {
    setOcupado(true)
    setErro(null)
    try {
      const texto = await f()
      if (texto) setFeito((x) => [...x.filter((y) => y !== texto), texto])
      setVersao((v) => v + 1)
      ctx.dadosMudaram()
      ir(n + 1)
    } catch (e) {
      setErro(erroTexto(e))
    }
    setOcupado(false)
  }

  return (
    <div className="tela rotina">
      <div className="rotina-topo">
        {n > 0 && passo.tipo !== 'pronto' ? <button type="button" className="link voltar" onClick={() => ir(n - 1)}>‹ Voltar</button> : <span />}
        {passo.tipo !== 'pronto' && <button type="button" className="link" onClick={onFim}>Fechar</button>}
      </div>
      <div className="passos-barra" role="progressbar" aria-label="Passo" aria-valuemin={1} aria-valuemax={passos.length} aria-valuenow={n + 1}>
        {passos.map((_, i) => <span key={i} className={i <= n ? 'feito' : ''} />)}
      </div>
      {!s && !erro && <p className="dica">Carregando…</p>}
      {erro && <p className="erro">{erro}</p>}

      {s && passo.tipo === 'inicio' && (
        <Inicio ctx={ctx} s={s} quem={quem} onQuem={setQuem} ocupado={ocupado} onSeguir={(novas) => gravar(async () => {
          for (const x of novas) await salvarMeta(x.pessoa.id, x.nova, s.metas[x.pessoa.id] ?? null)
          return novas.length ? `Meta atualizada: ${lista(novas.map((x) => `${x.pessoa.nome} ${fmt(x.nova.kcal)} kcal`))}` : null
        })} />
      )}
      {s && passo.tipo === 'treino' && (
        <PassoTreino key={passo.pessoa.id} pessoa={passo.pessoa} atuais={s.treinos.filter((t) => t.pessoa_id === passo.pessoa.id)} ocupado={ocupado} onPular={() => ir(n + 1)} onGravar={gravar} />
      )}
      {s && passo.tipo === 'dieta' && <PassoDieta pessoas={pessoas} comDieta={s.comDieta} versao={versao} ocupado={ocupado} onPular={() => ir(n + 1)} onGravar={gravar} />}
      {s && passo.tipo === 'alarmes' && <PassoAlarmes pessoas={pessoas} ocupado={ocupado} onPular={() => ir(n + 1)} onGravar={gravar} />}
      {passo.tipo === 'pronto' && (
        <>
          <h1>Rotina pronta</h1>
          {feito.length > 0
            ? <ul className="relatorio">{feito.map((f) => <li key={f} className="bom"><Icone nome="certo" tamanho={18} />{f}</li>)}</ul>
            : <p className="dica">Nada mudou desta vez. Dá para voltar aqui pelo Perfil.</p>}
          <EsteAparelho />
          {ctx.pessoas.filter((p) => quem.includes(p.id) && p.id !== ctx.eu?.id).map((p) => (
            <p key={p.id} className="dica">Para tocar no celular de {p.nome}, abra o app lá, toque no sino e em "Ligar alarmes".</p>
          ))}
          <button type="button" className="primario" onClick={onFim}>Ir para Hoje</button>
        </>
      )}
    </div>
  )
}

function Inicio({ ctx, s, quem, onQuem, ocupado, onSeguir }: {
  ctx: Contexto; s: Situacao; quem: string[]; onQuem: (q: string[]) => void; ocupado: boolean
  onSeguir: (novas: { pessoa: Pessoa; nova: NonNullable<ReturnType<typeof metaRefeita>>['nova'] }[]) => void
}) {
  const [recusadas, setRecusadas] = useState<string[]>([])
  const escolhidas = ctx.pessoas.filter((p) => quem.includes(p.id))
  const semMeta = escolhidas.filter((p) => !s.metas[p.id])
  const novas = escolhidas.flatMap((pessoa) => {
    const r = metaRefeita(pessoa, s.medidas[pessoa.id] ?? [], s.metas[pessoa.id])
    return r ? [{ pessoa, nova: r.nova }] : []
  })
  return (
    <>
      <h1>Montar a rotina</h1>
      <p className="dica">Em poucos minutos o app deixa prontos o treino, a dieta na meta de cada um, a pesagem e os alarmes. Tudo pode ser mudado depois.</p>
      {ctx.pessoas.length > 1 && (
        <fieldset className="quem">
          <legend>Para quem</legend>
          {ctx.pessoas.map((p) => (
            <label key={p.id} className="check"><input type="checkbox" checked={quem.includes(p.id)} onChange={(e) => onQuem(e.target.checked ? [...quem, p.id] : quem.filter((x) => x !== p.id))} />{p.nome}</label>
          ))}
        </fieldset>
      )}
      {escolhidas.filter((p) => s.metas[p.id]).map((p) => {
        const m = s.metas[p.id]
        const x = novas.find((k) => k.pessoa.id === p.id)
        return (
          <section key={p.id} className="cartao">
            <h2>Meta de {p.nome}</h2>
            {x ? (
              <>
                <p>O cadastro de hoje dá <strong>{fmt(x.nova.kcal)} kcal</strong> por dia (proteína {fmt(x.nova.proteinaG)} g). A meta gravada, de {fmt(m.kcal)} kcal, ficou desatualizada.</p>
                <div className="linha-ajuste"><span>Atualizar a meta</span><Chave ligada={!recusadas.includes(p.id)} rotulo={`Atualizar a meta de ${p.nome}`} onMudar={(v) => setRecusadas((r) => (v ? r.filter((id) => id !== p.id) : [...r, p.id]))} /></div>
              </>
            ) : <p><strong>{fmt(m.kcal)} kcal</strong> por dia, proteína {fmt(m.proteina_g)} g, água {fmt(m.agua_ml)} mL.</p>}
          </section>
        )
      })}
      {semMeta.map((p) => (
        <p key={p.id} className="aviso-caixa">{p.nome} ainda não tem meta. <button type="button" className="link inline" onClick={() => ctx.abrirCadastro(p.id)}>Fazer o cadastro</button></p>
      ))}
      <button type="button" className="primario" disabled={!escolhidas.length || ocupado} onClick={() => onSeguir(novas.filter((x) => !recusadas.includes(x.pessoa.id)))}>{ocupado ? 'Salvando…' : 'Continuar'}</button>
    </>
  )
}

interface PropsPasso { ocupado: boolean; onPular: () => void; onGravar: (f: () => Promise<string | null>) => Promise<void> }

function PassoTreino({ pessoa, atuais, ocupado, onPular, onGravar }: PropsPasso & { pessoa: Pessoa; atuais: Treino[] }) {
  const fichasAtuais = atuais.filter((t) => t.exercicios.length)
  const [refazer, setRefazer] = useState(!fichasAtuais.length)
  const [v, setV] = useState<EscolhasTreino>(TREINO_PADRAO)
  const [catalogo, setCatalogo] = useState<Exercicio[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => { carregarExercicios().then(setCatalogo).catch((e) => setErro(erroTexto(e))) }, [])
  const valido = v.dias.length >= 1 && v.dias.length <= 6
  const fichas = useMemo(() => (valido && catalogo ? montarPrograma(v, catalogo) : []), [v, catalogo, valido])

  if (!refazer)
    return (
      <>
        <h1>Treino de {pessoa.nome}</h1>
        <section className="cartao">
          <h2>Já montado</h2>
          <ul className="ingredientes">{fichasAtuais.map((t) => <li key={t.id}><span>{nomeTreino(t)}</span><span>{descreverDias(t.dias)}{t.hora ? ` ${t.hora}` : ''}</span></li>)}</ul>
        </section>
        <button type="button" className="primario" onClick={onPular}>Manter este treino</button>
        <button type="button" className="link centro-bloco" onClick={() => setRefazer(true)}>Montar outro no lugar</button>
      </>
    )
  return (
    <>
      <h1>Treino de {pessoa.nome}</h1>
      <PerguntasTreino v={v} onV={setV} />
      {!valido && <p className="aviso">{v.dias.length ? 'Deixe pelo menos um dia de descanso.' : 'Escolha pelo menos um dia.'}</p>}
      {fichas.length > 0 && <PreviaPrograma fichas={fichas} />}
      {erro && <p className="erro">{erro}</p>}
      {fichasAtuais.length > 0 && <p className="aviso">As {fichasAtuais.length} fichas atuais saem. O histórico de treinos continua.</p>}
      <p className="dica">Dor no peito, dor articular ou lesão: fale com um médico antes de começar.</p>
      <button type="button" className="primario" disabled={!fichas.length || ocupado} onClick={() => onGravar(async () => {
        await salvarPrograma(pessoa.id, fichas, v.hora, fichasAtuais)
        return `Treino de ${pessoa.nome}: ${fichas.length} ${fichas.length === 1 ? 'ficha' : 'fichas'}, ${descreverDias(v.dias)}`
      })}>{ocupado ? 'Salvando…' : 'Usar e continuar'}</button>
      <button type="button" className="link centro-bloco" disabled={ocupado} onClick={onPular}>{pessoa.nome} não treina agora</button>
    </>
  )
}

function PassoDieta({ pessoas, comDieta, versao, ocupado, onPular, onGravar }: PropsPasso & { pessoas: Pessoa[]; comDieta: Set<string>; versao: number }) {
  const todasTem = pessoas.length > 0 && pessoas.every((p) => comDieta.has(p.id))
  const [refazer, setRefazer] = useState(!todasTem)
  const d = useDietas(pessoas, versao)
  const prontas = d.dietas.length > 0 && d.dietas.every((x) => x.refeicoes.some((r) => r.opcoes.length))
  if (!refazer)
    return (
      <>
        <h1>Dieta</h1>
        <p className="dica">{lista(pessoas.map((p) => p.nome))} já {pessoas.length > 1 ? 'têm' : 'tem'} dieta com dias marcados.</p>
        <button type="button" className="primario" onClick={onPular}>Manter a dieta</button>
        <button type="button" className="link centro-bloco" onClick={() => setRefazer(true)}>Montar outra no lugar</button>
      </>
    )
  const jaTem = pessoas.filter((p) => comDieta.has(p.id))
  return (
    <>
      <h1>Dieta</h1>
      <p className="dica">Os mesmos pratos para a casa, com as gramas de cada um calculadas para a própria meta.</p>
      <PerguntasDieta d={d} />
      <PreviaDietas d={d} pessoas={pessoas} />
      {jaTem.length > 0 && <p className="aviso">A dieta atual de {lista(jaTem.map((p) => p.nome))} fica guardada, sem dia marcado.</p>}
      <button type="button" className="primario" disabled={!prontas || ocupado} onClick={() => onGravar(async () => {
        await salvarDietas(d.dietas)
        return `Dieta de ${lista([...new Set(d.dietas.map((x) => x.pessoa.nome))])}: ${d.refeicoes.length} refeições por dia, com opções A, B e C`
      })}>{ocupado ? 'Salvando…' : 'Usar e continuar'}</button>
      <button type="button" className="link centro-bloco" disabled={ocupado} onClick={onPular}>Montar a dieta depois</button>
    </>
  )
}

function PassoAlarmes({ pessoas, ocupado, onPular, onGravar }: PropsPasso & { pessoas: Pessoa[] }) {
  const [pesagem, setPesagem] = useState({ ligada: true, hora: PADRAO.pesagem.horas[0], dias: PADRAO.pesagem.dias })
  const [agua, setAgua] = useState({ ligada: true, ...lerAgua(PADRAO.agua.horas) })
  const [outros, setOutros] = useState({ medidas: true, semana: true, compras: true })
  const [carregado, setCarregado] = useState(false)

  // Refazendo a rotina: parte do que já está ligado, para não trocar um horário escolhido antes.
  useEffect(() => {
    const primeira = pessoas[0]
    if (!primeira) return setCarregado(true)
    carregarAlarmes([primeira.id]).then((as) => {
      const p = as.find((a) => a.tipo === 'pesagem')
      const g = as.find((a) => a.tipo === 'agua')
      if (p) setPesagem({ ligada: p.ativo, hora: p.horas[0], dias: p.dias })
      if (g) setAgua({ ligada: g.ativo, ...lerAgua(g.horas) })
      setOutros((o) => ({
        medidas: as.find((a) => a.tipo === 'medidas')?.ativo ?? o.medidas, semana: as.find((a) => a.tipo === 'semana')?.ativo ?? o.semana, compras: as.find((a) => a.tipo === 'compras')?.ativo ?? o.compras,
      }))
    }).catch(() => undefined).finally(() => setCarregado(true))
  }, [])

  const tipos = [pesagem.ligada && 'pesagem', agua.ligada && 'agua', outros.medidas && 'medidas', outros.semana && 'semana', outros.compras && 'compras'].filter(Boolean) as (keyof typeof PADRAO)[]
  if (!carregado) return <p className="dica">Carregando…</p>
  return (
    <>
      <h1>Pesagem e alarmes</h1>
      <p className="dica">As refeições e os treinos já têm alarme no horário de cada um. Escolha o resto{pessoas.length > 1 ? `; vale para ${lista(pessoas.map((p) => p.nome))}, e cada um ajusta o seu depois no sino` : ''}.</p>
      <section className="cartao">
        <div className="linha-ajuste"><span><strong>Pesagem</strong><small>em jejum, 2 a 3 vezes por semana</small></span><Chave ligada={pesagem.ligada} onMudar={(ligada) => setPesagem({ ...pesagem, ligada })} rotulo="Alarme de pesagem" /></div>
        {pesagem.ligada && (
          <>
            <label>Horário<input type="time" value={pesagem.hora} onChange={(e) => e.target.value && setPesagem({ ...pesagem, hora: e.target.value })} /></label>
            <EscolherDias dias={pesagem.dias} onDias={(dias) => dias.length && setPesagem({ ...pesagem, dias })} />
          </>
        )}
      </section>
      <section className="cartao">
        <div className="linha-ajuste"><span><strong>Água</strong><small>para de tocar quando bate a meta do dia</small></span><Chave ligada={agua.ligada} onMudar={(ligada) => setAgua({ ...agua, ligada })} rotulo="Alarme de água" /></div>
        {agua.ligada && (
          <div className="linha">
            <label>Das<input type="time" value={agua.de} onChange={(e) => e.target.value && setAgua({ ...agua, de: e.target.value })} /></label>
            <label>Até<input type="time" value={agua.ate} onChange={(e) => e.target.value && setAgua({ ...agua, ate: e.target.value })} /></label>
            <label>A cada
              <select value={agua.intervalo} onChange={(e) => setAgua({ ...agua, intervalo: Number(e.target.value) })}>
                {[...new Set([60, 90, 120, 180, agua.intervalo])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m < 60 || m % 60 ? `${m} min` : `${m / 60} h`}</option>)}
              </select>
            </label>
          </div>
        )}
      </section>
      <section className="cartao">
        <div className="linha-ajuste"><span>Medidas do corpo<small>sábado de manhã, de duas em duas semanas</small></span><Chave ligada={outros.medidas} onMudar={(medidas) => setOutros({ ...outros, medidas })} rotulo="Alarme de medidas" /></div>
        <div className="linha-ajuste"><span>Compra da semana<small>sábado às 09:00</small></span><Chave ligada={outros.compras} onMudar={(compras) => setOutros({ ...outros, compras })} rotulo="Alarme de compras" /></div>
        <div className="linha-ajuste"><span>Resumo da semana<small>domingo às 20:00</small></span><Chave ligada={outros.semana} onMudar={(semana) => setOutros({ ...outros, semana })} rotulo="Resumo da semana" /></div>
      </section>
      <button type="button" className="primario" disabled={ocupado || (agua.ligada && !horasDeAgua(agua.de, agua.ate, agua.intervalo).length)} onClick={() => onGravar(async () => {
        const escolha = {
          pesagem: pesagem.ligada ? { horas: [pesagem.hora], dias: pesagem.dias } : null,
          agua: agua.ligada ? { horas: horasDeAgua(agua.de, agua.ate, agua.intervalo), dias: PADRAO.agua.dias } : null,
          medidas: outros.medidas ? PADRAO.medidas : null, semana: outros.semana ? PADRAO.semana : null, compras: outros.compras ? PADRAO.compras : null,
        }
        for (const p of pessoas) await aplicarAlarmes(p.id, escolha)
        return `Alarmes ligados: refeições, treino${tipos.map((t) => `, ${{ pesagem: 'pesagem', agua: 'água', medidas: 'medidas', semana: 'resumo da semana', compras: 'compras' }[t]}`).join('')}`
      })}>{ocupado ? 'Salvando…' : 'Ligar e continuar'}</button>
      <button type="button" className="link centro-bloco" disabled={ocupado} onClick={onPular}>Escolher depois</button>
    </>
  )
}
