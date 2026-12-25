import { useEffect, useMemo, useState } from 'react'
import type { Contexto } from '../App'
import { supabase } from '../supabase'
import {
  alarmesDoDia, apagarAlarme, carregarAlarmes, carregarAparelhos, carregarSuplementos, descreverDose, encerrarSuplemento, horasDeAgua, lerAgua, PADRAO,
  salvarAlarme, salvarSuplemento, TODOS_OS_DIAS, type Alarme, type Suplemento, type TipoAlarme,
} from '../alarmes'
import { avisoDeTeste, desligarAvisos, estadoAvisos, ligarAvisos, type EstadoAvisos } from '../avisos'
import {
  carregarMetasVigentes, carregarPlanos, descreverDias, erroTexto, fmt, hojeISO, lerNumero, nomeTipo, somarDias, type Pessoa, type PlanoRefeicao,
} from '../dados'
import { carregarTreinos, diaDaSemana, nomeTreino, type Treino } from '../semana'
import { aoVoltar, useHoje } from '../uso'
import { Chave, EscolherDias, EscolherPessoa } from './Comuns'
import Folha from './Folha'
import Icone, { type NomeIcone } from './Icones'
import CartaoInstalar from './Instalar'

/** Refeições do mesmo tipo e horário (uma por dieta) aparecem como um alarme só. */
interface GrupoRefeicao { chave: string; nome: string; hora: string; ids: string[]; dias: number[]; avisar: boolean }

function agruparRefeicoes(planos: PlanoRefeicao[]): GrupoRefeicao[] {
  const m = new Map<string, GrupoRefeicao>()
  for (const r of planos) {
    const hora = r.hora.slice(0, 5)
    const chave = `${r.tipo}|${r.nome ?? ''}|${hora}`
    const g = m.get(chave) ?? { chave, nome: r.nome ?? nomeTipo(r.tipo), hora, ids: [], dias: [], avisar: false }
    g.ids.push(r.id)
    g.dias = [...new Set([...g.dias, ...r.dias])].sort()
    g.avisar ||= r.avisar
    m.set(chave, g)
  }
  return [...m.values()].sort((a, b) => a.hora.localeCompare(b.hora))
}

type Edicao =
  | { tipo: 'refeicao'; g: GrupoRefeicao }
  | { tipo: 'treino'; t: Treino }
  | { tipo: 'alarme'; a: Omit<Alarme, 'id'> & { id: string | null } }
  | { tipo: 'suplemento'; s: Omit<Suplemento, 'id'> & { id: string | null } }
  | { tipo: 'resumo' }

const INFO: Record<Exclude<TipoAlarme, 'personalizado'>, { nome: string; icone: NomeIcone; dica: string }> = {
  pesagem: { nome: 'Pesagem', icone: 'peso', dica: 'De manhã, em jejum. Duas a três vezes por semana já mostram a tendência. Não toca se o peso do dia já foi anotado.' },
  medidas: { nome: 'Medidas do corpo', icone: 'regua', dica: 'De duas em duas semanas: o alarme pula o dia se a cintura foi medida nos últimos 13 dias.' },
  agua: { nome: 'Água', icone: 'agua', dica: 'Para de tocar quando a meta de água do dia é atingida.' },
  compras: { nome: 'Compra da semana', icone: 'compras', dica: 'Lembra de fazer a compra com a lista da próxima semana já somada.' },
  semana: { nome: 'Resumo da semana', icone: 'semana', dica: 'Treinos feitos, dias na meta e peso médio dos últimos 7 dias.' },
}

const listaHoras = (h: string[]) => (h.length > 3 ? `${h.length} vezes, das ${h[0]} às ${h[h.length - 1]}` : h.join(', '))

export default function Alarmes({ ctx, onVoltar }: { ctx: Contexto; onVoltar: () => void }) {
  const hoje = useHoje()
  const [sel, setSel] = useState(ctx.eu?.id ?? ctx.pessoas[0]?.id)
  const pessoa = ctx.pessoas.find((p) => p.id === sel)
  const [dados, setDados] = useState<{ planos: PlanoRefeicao[]; treinos: Treino[]; alarmes: Alarme[]; suplementos: Suplemento[]; agua: number | null } | null>(null)
  const [aparelhos, setAparelhos] = useState<Map<string, number> | null>(null)
  const [editando, setEditando] = useState<Edicao | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!sel) return
    let vivo = true
    ;(async () => {
      try {
        const [planos, treinos, alarmes, suplementos, metas] = await Promise.all([
          carregarPlanos([sel]), carregarTreinos([sel]), carregarAlarmes([sel]), carregarSuplementos([sel], hoje), carregarMetasVigentes([sel]),
        ])
        if (vivo) { setDados({ planos: planos.filter((p) => p.ativo), treinos, alarmes, suplementos, agua: metas[sel]?.agua_ml ?? null }); setErro(null) }
      } catch (e) {
        if (vivo) setErro(erroTexto(e))
      }
    })()
    return () => { vivo = false }
  }, [sel, tick, hoje])

  const contar = () => { carregarAparelhos().then(setAparelhos).catch(() => undefined) }
  useEffect(contar, [])

  if (!pessoa) return null

  async function agir(f: () => Promise<unknown>): Promise<boolean> {
    setOcupado(true)
    setErro(null)
    try {
      await f()
      setTick((t) => t + 1)
      ctx.dadosMudaram()
      return true
    } catch (e) {
      setErro(erroTexto(e))
      return false
    } finally {
      setOcupado(false)
    }
  }
  const salvarPessoa = (v: Partial<Pick<Pessoa, 'aviso_resumo' | 'aviso_insistir_min'>>) => agir(async () => {
    const { error } = await supabase.from('pessoa').update(v).eq('id', pessoa.id)
    if (error) throw error
    await ctx.recarregarPessoas()
  })
  const fechar = (ok: boolean) => { if (ok) setEditando(null) }

  const refeicoes = dados ? agruparRefeicoes(dados.planos) : []
  const doTipo = (t: TipoAlarme) => dados?.alarmes.find((a) => a.tipo === t)
  const novo = (tipo: Exclude<TipoAlarme, 'personalizado'>) => ({ id: null, pessoa_id: pessoa.id, tipo, nome: null, ativo: true, ...PADRAO[tipo] })
  const lista = dados ? alarmesDoDia(diaDaSemana(hoje), { refeicoes: dados.planos, treinos: dados.treinos, suplementos: dados.suplementos, alarmes: dados.alarmes, resumo: pessoa.aviso_resumo }) : []
  const recebe = aparelhos?.get(pessoa.id) ?? null

  function LinhaAlarme({ tipo }: { tipo: Exclude<TipoAlarme, 'personalizado'> }) {
    const a = doTipo(tipo)
    const v = a ?? novo(tipo)
    return (
      <Linha
        icone={INFO[tipo].icone} titulo={INFO[tipo].nome} ligada={!!a?.ativo} ocupado={ocupado}
        detalhe={a?.ativo ? `${listaHoras(a.horas)} · ${descreverDias(a.dias)}` : 'desligado'}
        onAbrir={() => setEditando({ tipo: 'alarme', a: { ...v, ativo: true } })}
        onMudar={(ativo) => agir(() => salvarAlarme({ ...v, ativo }))}
      />
    )
  }

  return (
    <div className="tela">
      <button type="button" className="link voltar" onClick={onVoltar}>‹ Hoje</button>
      <h1>Alarmes</h1>
      <EsteAparelho onMudou={contar} />
      <EscolherPessoa pessoas={ctx.pessoas} sel={sel} onSel={(id) => { setSel(id); setDados(null) }} />
      {recebe === 0 && pessoa.id !== ctx.eu?.id && (
        <p className="aviso-caixa">{pessoa.user_id
          ? `Nenhum aparelho de ${pessoa.nome} recebe os alarmes ainda. No celular de ${pessoa.nome}, abra o app pelo ícone da Tela de Início, toque no sino e em "Ligar alarmes".`
          : `${pessoa.nome} ainda não tem login. Mande o convite em Perfil › Família para os alarmes chegarem ao celular de ${pessoa.nome}.`}</p>
      )}
      {erro && <p className="erro">{erro}</p>}
      {!dados && !erro && <p className="dica">Carregando…</p>}

      {dados && (
        <>
          <DeHoje lista={lista} />

          <section className="cartao alarmes">
            <h2>Refeições</h2>
            {!refeicoes.length && <p className="dica">Nenhuma refeição no plano. Com a dieta montada, cada refeição ganha o próprio alarme. <button type="button" className="link inline" onClick={() => ctx.irPara('dieta')}>Montar dieta</button></p>}
            {refeicoes.map((g) => (
              <Linha
                key={g.chave} icone="dieta" titulo={g.nome} detalhe={`${g.hora}${g.dias.length < 7 ? ' · ' + descreverDias(g.dias) : ''}`} ligada={g.avisar} ocupado={ocupado}
                onAbrir={() => setEditando({ tipo: 'refeicao', g })}
                onMudar={(avisar) => agir(() => gravarRefeicoes(g.ids, { avisar }))}
              />
            ))}
          </section>

          <section className="cartao alarmes">
            <h2>Treino</h2>
            {!dados.treinos.length && <p className="dica">Nenhum treino cadastrado. <button type="button" className="link inline" onClick={() => ctx.irPara('treino')}>Montar treino</button></p>}
            {dados.treinos.map((t) => (
              <Linha
                key={t.id} icone="treino" titulo={nomeTreino(t)} ligada={t.avisar && !!t.hora} ocupado={ocupado}
                detalhe={t.hora ? `${t.hora}${t.antecedencia_min ? `, avisa ${t.antecedencia_min} min antes` : ''} · ${descreverDias(t.dias)}` : `sem horário · ${descreverDias(t.dias)}`}
                onAbrir={() => setEditando({ tipo: 'treino', t })}
                onMudar={(avisar) => (avisar && !t.hora ? setEditando({ tipo: 'treino', t }) : agir(() => gravarTreino(t.id, { avisar })))}
              />
            ))}
          </section>

          <section className="cartao alarmes">
            <h2>Corpo e água</h2>
            <LinhaAlarme tipo="pesagem" />
            <LinhaAlarme tipo="medidas" />
            <LinhaAlarme tipo="agua" />
          </section>

          <section className="cartao alarmes">
            <h2>Suplementos e remédios</h2>
            {dados.suplementos.map((s) => (
              <Linha
                key={s.id} icone="comprimido" titulo={`${s.nome}${descreverDose(s) ? ` ${descreverDose(s)}` : ''}`} ligada={s.avisar && s.horas.length > 0} ocupado={ocupado}
                detalhe={s.horas.length ? `${listaHoras(s.horas)} · ${descreverDias(s.dias)}` : 'sem horário'}
                onAbrir={() => setEditando({ tipo: 'suplemento', s: s.horas.length ? s : { ...s, horas: ['08:00'] } })}
                onMudar={(avisar) => (avisar && !s.horas.length ? setEditando({ tipo: 'suplemento', s: { ...s, horas: ['08:00'], avisar } }) : agir(() => salvarSuplemento({ ...s, avisar })))}
              />
            ))}
            <button type="button" className="link" onClick={() => setEditando({ tipo: 'suplemento', s: { id: null, pessoa_id: pessoa.id, nome: '', dose: null, unidade: 'mg', horas: ['08:00'], dias: TODOS_OS_DIAS, avisar: true } })}>＋ Adicionar</button>
          </section>

          <section className="cartao alarmes">
            <h2>Resumos e compras</h2>
            <Linha
              icone="grafico" titulo="Resumo do dia" detalhe={pessoa.aviso_resumo ? `${pessoa.aviso_resumo.slice(0, 5)} · todos os dias` : 'desligado'} ligada={!!pessoa.aviso_resumo} ocupado={ocupado}
              onAbrir={() => setEditando({ tipo: 'resumo' })} onMudar={(v) => salvarPessoa({ aviso_resumo: v ? '21:30' : null })}
            />
            <LinhaAlarme tipo="semana" />
            <LinhaAlarme tipo="compras" />
          </section>

          <section className="cartao alarmes">
            <h2>Seus lembretes</h2>
            {dados.alarmes.filter((a) => a.tipo === 'personalizado').map((a) => (
              <Linha
                key={a.id} icone="relogio" titulo={a.nome ?? 'Lembrete'} detalhe={`${listaHoras(a.horas)} · ${descreverDias(a.dias)}`} ligada={a.ativo} ocupado={ocupado}
                onAbrir={() => setEditando({ tipo: 'alarme', a })} onMudar={(ativo) => agir(() => salvarAlarme({ ...a, ativo }))}
              />
            ))}
            <button type="button" className="link" onClick={() => setEditando({ tipo: 'alarme', a: { id: null, pessoa_id: pessoa.id, tipo: 'personalizado', nome: '', horas: ['22:30'], dias: TODOS_OS_DIAS, ativo: true } })}>＋ Novo lembrete</button>
          </section>

          <section className="cartao alarmes">
            <h2>Se eu não marcar</h2>
            <label>Tocar de novo
              <select value={pessoa.aviso_insistir_min ?? ''} disabled={ocupado} onChange={(e) => salvarPessoa({ aviso_insistir_min: e.target.value ? Number(e.target.value) : null })}>
                <option value="">não tocar de novo</option>
                {[10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} min depois</option>)}
              </select>
            </label>
            <p className="dica">Vale para refeição, treino, suplemento, pesagem e medidas. Marcou no app, o segundo toque não vem.</p>
          </section>
        </>
      )}

      {editando && dados && (
        <Folha titulo={tituloDe(editando)} acao="Cancelar" onFechar={() => setEditando(null)}>
          {editando.tipo === 'refeicao' && (
            <SoHora valor={editando.g.hora} ocupado={ocupado} dica="Muda o horário desta refeição na dieta e no alarme."
              onSalvar={async (hora) => fechar(await agir(() => gravarRefeicoes(editando.g.ids, { hora, avisar: true })))} />
          )}
          {editando.tipo === 'resumo' && (
            <SoHora valor={pessoa.aviso_resumo?.slice(0, 5) ?? '21:30'} ocupado={ocupado} dica="Diz quanto você comeu, se bateu a meta e se o treino foi feito."
              onSalvar={async (hora) => fechar(await salvarPessoa({ aviso_resumo: hora }))} />
          )}
          {editando.tipo === 'treino' && <EditarTreino t={editando.t} ocupado={ocupado} onSalvar={async (v) => fechar(await agir(() => gravarTreino(editando.t.id, v)))} />}
          {editando.tipo === 'suplemento' && (
            <EditarSuplemento
              s={editando.s} ocupado={ocupado}
              onSalvar={async (s) => fechar(await agir(() => salvarSuplemento(s.id ? s : { ...s, inicio: hojeISO() })))}
              onParar={async () => editando.s.id && confirm(`Parar de tomar ${editando.s.nome}? O histórico continua.`) && fechar(await agir(() => encerrarSuplemento(editando.s.id!, somarDias(hoje, -1))))}
            />
          )}
          {editando.tipo === 'alarme' && (
            <EditarAlarme
              a={editando.a} metaAgua={dados.agua} ocupado={ocupado} onSalvar={async (a) => fechar(await agir(() => salvarAlarme(a)))}
              onApagar={async () => editando.a.id && confirm(`Apagar "${editando.a.nome}"?`) && fechar(await agir(() => apagarAlarme(editando.a.id!)))}
            />
          )}
          {erro && <p className="erro">{erro}</p>}
        </Folha>
      )}
    </div>
  )
}

function tituloDe(e: Edicao): string {
  switch (e.tipo) {
    case 'refeicao': return e.g.nome
    case 'treino': return nomeTreino(e.t)
    case 'resumo': return 'Resumo do dia'
    case 'suplemento': return e.s.id ? e.s.nome : 'Suplemento ou remédio'
    case 'alarme': return e.a.tipo !== 'personalizado' ? INFO[e.a.tipo].nome : e.a.id ? e.a.nome ?? 'Lembrete' : 'Novo lembrete'
  }
}

async function gravarRefeicoes(ids: string[], v: { avisar?: boolean; hora?: string }): Promise<void> {
  const { error } = await supabase.from('plano_refeicao').update(v).in('id', ids)
  if (error) throw error
}

async function gravarTreino(id: string, v: { avisar?: boolean; hora?: string; antecedencia_min?: number }): Promise<void> {
  const { error } = await supabase.from('treino_plano').update(v).eq('id', id)
  if (error) throw error
}

function Linha({ icone, titulo, detalhe, ligada, ocupado, onAbrir, onMudar }: {
  icone: NomeIcone; titulo: string; detalhe: string; ligada: boolean; ocupado: boolean; onAbrir: () => void; onMudar: (v: boolean) => void
}) {
  return (
    <div className="linha-alarme">
      <button type="button" className="alarme-texto" onClick={onAbrir}>
        <Icone nome={icone} tamanho={22} />
        <span><strong>{titulo}</strong><small>{detalhe}</small></span>
      </button>
      <Chave ligada={ligada} desativada={ocupado} onMudar={onMudar} rotulo={`Alarme de ${titulo}`} />
    </div>
  )
}

/** Tudo que toca hoje, na ordem, com o próximo em destaque. */
function DeHoje({ lista }: { lista: { hora: string; texto: string }[] }) {
  const agora = new Date().toTimeString().slice(0, 5)
  const prox = lista.findIndex((x) => x.hora >= agora)
  if (!lista.length) return <p className="aviso-caixa">Nenhum alarme ligado para hoje.</p>
  return (
    <details className="acordeao cartao-acordeao">
      <summary>Hoje: {lista.length} {lista.length === 1 ? 'alarme' : 'alarmes'}<small>{prox >= 0 ? `próximo ${lista[prox].hora}, ${lista[prox].texto}` : 'todos já tocaram'}</small></summary>
      <ul className="ingredientes corpo">
        {lista.map((x, i) => <li key={x.hora + x.texto} className={i === prox ? 'proximo' : undefined}><span>{x.texto}</span><span>{x.hora}</span></li>)}
      </ul>
    </details>
  )
}

function SoHora({ valor, dica, ocupado, onSalvar }: { valor: string; dica: string; ocupado: boolean; onSalvar: (h: string) => void }) {
  const [hora, setHora] = useState(valor)
  return (
    <>
      <label>Horário<input type="time" value={hora} onChange={(e) => setHora(e.target.value)} /></label>
      <p className="dica">{dica}</p>
      <button type="button" className="primario" disabled={ocupado || !hora} onClick={() => onSalvar(hora)}>Salvar</button>
    </>
  )
}

/** Vários horários no mesmo dia (de 8 em 8 horas, por exemplo). */
function EditarHoras({ horas, onHoras }: { horas: string[]; onHoras: (h: string[]) => void }) {
  return (
    <fieldset className="quem">
      <legend>Horários</legend>
      <div className="horas-lista">
        {horas.map((h, i) => (
          <span key={i} className="hora-item">
            <input type="time" aria-label={`Horário ${i + 1}`} value={h} onChange={(e) => onHoras(horas.map((x, k) => (k === i ? e.target.value : x)))} />
            {horas.length > 1 && <button type="button" className="apagar" aria-label={`Tirar horário ${h}`} onClick={() => onHoras(horas.filter((_, k) => k !== i))}>×</button>}
          </span>
        ))}
        {horas.length < 8 && <button type="button" className="link" onClick={() => onHoras([...horas, horas.length ? '12:00' : '08:00'])}>＋ horário</button>}
      </div>
    </fieldset>
  )
}

function EditarTreino({ t, ocupado, onSalvar }: { t: Treino; ocupado: boolean; onSalvar: (v: { hora: string; antecedencia_min: number; avisar: boolean }) => void }) {
  const [hora, setHora] = useState(t.hora ?? '18:30')
  const [antes, setAntes] = useState(t.antecedencia_min)
  return (
    <>
      <div className="linha">
        <label>Começa às<input type="time" value={hora} onChange={(e) => setHora(e.target.value)} /></label>
        <label>Avisar
          <select value={antes} onChange={(e) => setAntes(Number(e.target.value))}>
            {[...new Set([0, 10, 15, 30, 45, 60, 90, 120, antes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m ? `${m} min antes` : 'na hora'}</option>)}
          </select>
        </label>
      </div>
      <p className="dica">Os dias do treino mudam na aba Treino › Fichas.</p>
      <button type="button" className="primario" disabled={ocupado || !hora} onClick={() => onSalvar({ hora, antecedencia_min: antes, avisar: true })}>Salvar</button>
    </>
  )
}

const UNIDADES = ['mg', 'mcg', 'g', 'UI', 'mL', 'cápsula', 'comprimido', 'gota']

function EditarSuplemento({ s, ocupado, onSalvar, onParar }: {
  s: Omit<Suplemento, 'id'> & { id: string | null }; ocupado: boolean; onSalvar: (s: Omit<Suplemento, 'id'> & { id: string | null }) => void; onParar: () => void
}) {
  const [v, setV] = useState({ ...s, dose: s.dose == null ? '' : fmt(s.dose, 2) })
  const horas = v.horas.filter(Boolean)
  return (
    <>
      <label>Nome<input value={v.nome} maxLength={60} placeholder="Vitamina D, creatina…" onChange={(e) => setV({ ...v, nome: e.target.value })} /></label>
      <div className="linha">
        <label>Dose<input inputMode="decimal" value={v.dose} onChange={(e) => setV({ ...v, dose: e.target.value })} /></label>
        <label>Unidade
          <select value={v.unidade ?? 'mg'} onChange={(e) => setV({ ...v, unidade: e.target.value })}>
            {[...new Set([...UNIDADES, v.unidade ?? 'mg'])].map((u) => <option key={u}>{u}</option>)}
          </select>
        </label>
      </div>
      <EditarHoras horas={v.horas} onHoras={(h) => setV({ ...v, horas: h })} />
      <EscolherDias dias={v.dias} onDias={(dias) => setV({ ...v, dias })} />
      <p className="dica">Copie a dose da receita ou do rótulo: o app lembra, quem define a dose é o médico ou nutricionista.</p>
      <button type="button" className="primario" disabled={ocupado || !v.nome.trim() || !v.dias.length}
        onClick={() => { const d = lerNumero(v.dose); onSalvar({ ...v, nome: v.nome.trim(), dose: d > 0 ? d : null, horas, avisar: horas.length > 0 }) }}>Salvar</button>
      {s.id && <button type="button" className="link perigo" disabled={ocupado} onClick={onParar}>Parei de tomar</button>}
    </>
  )
}

function EditarAlarme({ a, metaAgua, ocupado, onSalvar, onApagar }: {
  a: Omit<Alarme, 'id'> & { id: string | null }; metaAgua: number | null; ocupado: boolean; onSalvar: (a: Omit<Alarme, 'id'> & { id: string | null }) => void; onApagar: () => void
}) {
  const [v, setV] = useState(a)
  const [agua, setAgua] = useState(() => lerAgua(a.horas))
  const ehAgua = a.tipo === 'agua'
  const horas = useMemo(() => (ehAgua ? horasDeAgua(agua.de, agua.ate, agua.intervalo) : v.horas.filter(Boolean)), [ehAgua, agua, v.horas])
  const valido = horas.length > 0 && v.dias.length > 0 && (a.tipo !== 'personalizado' || !!v.nome?.trim())
  return (
    <>
      {a.tipo === 'personalizado' && <label>Lembrar de<input value={v.nome ?? ''} maxLength={60} placeholder="Dormir, alongar, marmita…" onChange={(e) => setV({ ...v, nome: e.target.value })} /></label>}
      {ehAgua ? (
        <>
          <div className="linha">
            <label>Das<input type="time" value={agua.de} onChange={(e) => e.target.value && setAgua({ ...agua, de: e.target.value })} /></label>
            <label>Até<input type="time" value={agua.ate} onChange={(e) => e.target.value && setAgua({ ...agua, ate: e.target.value })} /></label>
            <label>A cada
              <select value={agua.intervalo} onChange={(e) => setAgua({ ...agua, intervalo: Number(e.target.value) })}>
                {[...new Set([60, 90, 120, 150, 180, agua.intervalo])].sort((x, y) => x - y).map((m) => <option key={m} value={m}>{m % 60 ? `${Math.floor(m / 60) ? Math.floor(m / 60) + ' h ' : ''}${m % 60} min` : `${m / 60} h`}</option>)}
              </select>
            </label>
          </div>
          {horas.length > 0 && <p className="dica">{horas.length} avisos por dia{metaAgua ? `: ≈ ${fmt(Math.ceil(metaAgua / horas.length / 50) * 50)} mL a cada um para chegar a ${fmt(metaAgua)} mL` : ''}.</p>}
        </>
      ) : <EditarHoras horas={v.horas} onHoras={(h) => setV({ ...v, horas: h })} />}
      <EscolherDias dias={v.dias} onDias={(dias) => setV({ ...v, dias })} />
      {a.tipo !== 'personalizado' && <p className="dica">{INFO[a.tipo].dica}</p>}
      <button type="button" className="primario" disabled={ocupado || !valido} onClick={() => onSalvar({ ...v, nome: v.nome?.trim() || null, horas, ativo: true })}>Salvar</button>
      {a.tipo === 'personalizado' && a.id && <button type="button" className="link perigo" disabled={ocupado} onClick={onApagar}>Apagar lembrete</button>}
    </>
  )
}

/** Permissão deste aparelho: sem ela nada toca, por isso vem primeiro. Também usada em "Montar minha rotina". */
export function EsteAparelho({ onMudou }: { onMudou?: () => void }) {
  const [estado, setEstado] = useState<EstadoAvisos | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    const ler = () => { estadoAvisos().then(setEstado).catch(() => setEstado('desligado')) }
    ler()
    // Volta dos Ajustes do iPhone com a permissão já liberada.
    return aoVoltar(ler)
  }, [])

  async function fazer(f: () => Promise<string | null>) {
    setOcupado(true)
    setErro(null)
    setMsg(null)
    try {
      setMsg(await f())
      setEstado(await estadoAvisos())
      onMudou?.()
    } catch (e) {
      setErro(erroTexto(e))
    }
    setOcupado(false)
  }

  if (!estado) return null
  if (estado === 'instalar') return <><p className="aviso-caixa">No iPhone, os alarmes só tocam com o app instalado na Tela de Início.</p><CartaoInstalar /></>
  return (
    <section className={'cartao este-aparelho' + (estado === 'ligado' ? ' ligado' : '')}>
      <div className="aparelho-topo">
        <Icone nome={estado === 'ligado' ? 'sino' : 'sinoOff'} tamanho={26} />
        <span>
          <strong>{estado === 'ligado' ? 'Alarmes ligados neste aparelho' : 'Os alarmes estão desligados neste aparelho'}</strong>
          {estado === 'desligado' && <small>Sem isso, nenhum dos horários abaixo toca aqui.</small>}
        </span>
      </div>
      {estado === 'desligado' && (
        <button type="button" className="primario" disabled={ocupado} onClick={() => fazer(async () => { await ligarAvisos(); await avisoDeTeste(); return 'Pronto. Um aviso de teste chega em alguns segundos.' })}>
          {ocupado ? 'Ligando…' : 'Ligar alarmes'}
        </button>
      )}
      {estado === 'bloqueado' && <p className="aviso">A permissão foi negada. No iPhone: Ajustes › Notificações › Homefitness › Permitir Notificações, com Sons ligado. Depois volte aqui.</p>}
      {estado === 'sem_suporte' && <p className="aviso">Este navegador não recebe avisos. Use o app no celular.</p>}
      {estado === 'ligado' && (
        <div className="acoes">
          <button type="button" className="link" disabled={ocupado} onClick={() => fazer(async () => ((await avisoDeTeste()) ? 'Aviso de teste enviado.' : 'Nenhum aparelho recebeu. Desligue e ligue de novo.'))}>Testar</button>
          <button type="button" className="link" disabled={ocupado} onClick={() => fazer(async () => { await desligarAvisos(); return null })}>Desligar aqui</button>
        </div>
      )}
      {msg && <p className="ok">{msg}</p>}
      {erro && <p className="erro">{erro}</p>}
      {(estado === 'ligado' || estado === 'desligado') && (
        <details className="acordeao">
          <summary>Como tocam no iPhone</summary>
          <p className="dica corpo">
            Chegam como notificação, com o som de avisos do iPhone. No silencioso eles vibram e não tocam som, e com um Foco ligado podem ficar calados.
            Para furar o Foco: Ajustes › Foco › escolha o modo › Apps › adicione o Homefitness. Para acordar cedo, use também o despertador do Relógio.
          </p>
        </details>
      )}
    </section>
  )
}
