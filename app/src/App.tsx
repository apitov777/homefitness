import { useCallback, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { sessaoGuardada, supabase } from './supabase'
import { cadastroIncompleto, carregarPessoas, erroTexto, type Pessoa } from './dados'
import { convitePendente, guardarConvitePendente } from './familia'
import { enviarMarcas, marcasNaFila } from './compras'
import { aoChegarAtraso, comCopia, limparLocal, pedirArmazenamentoFixo, semInternet } from './local'
import { renovarInscricao } from './avisos'
import { ultimoPeso, type Treino as TreinoPlano } from './semana'
import { avisarInicio, carregarUltimas, descartarSessao, enviarFila, guardarSessaoAtiva, iniciarSessao, lerSessaoAtiva, sessoesNaFila, type SessaoLocal } from './treino'
import { aoVoltar, destinoDaUrl, ouvirDestinos, useOnline, type Destino } from './uso'
import Login from './telas/Login'
import Onboarding from './telas/Onboarding'
import Cadastro from './telas/Cadastro'
import TelaConvite from './telas/Convite'
import Hoje from './telas/Hoje'
import Plano from './telas/Plano'
import Registrar, { type ItemInicial } from './telas/Registrar'
import Receitas from './telas/Receitas'
import Compras from './telas/Compras'
import Perfil from './telas/Perfil'
import Treino from './telas/Treino'
import Peso from './telas/Peso'
import Alarmes from './telas/Alarmes'
import Rotina from './telas/Rotina'
import SessaoTreino, { type ResultadoSessao } from './telas/SessaoTreino'
import TreinoFeito from './telas/TreinoFeito'
import Icone, { type NomeIcone } from './telas/Icones'

export interface Contexto {
  session: Session
  familiaId: string
  pessoas: Pessoa[]
  eu: Pessoa | undefined
  recarregarPessoas: () => Promise<void>
  /** Depois de entrar, sair ou ser removido de uma família. */
  recarregarFamilia: () => Promise<void>
  abrirCadastro: (pessoaId: string) => void
  irPara: (d: Destino) => void
  /** Avisa as outras abas de que algo do dia mudou (peso, treino, refeição). */
  dadosMudaram: () => void
  sessaoAtiva: SessaoLocal | null
  iniciarTreino: (t: TreinoPlano | null, pessoaId: string) => void
  abrirSessao: () => void
}

type Aba = Exclude<Destino, 'semana'> | 'registrar'

// Registrar não fica na barra: abre pelo botão do Hoje e pelo "Registrar agora" de uma receita.
// Perfil e Alarmes abrem pelo topo do Hoje; Exames ficam no Perfil.
const ABAS: { id: Aba; nome: string; icone: NomeIcone }[] = [
  { id: 'hoje', nome: 'Hoje', icone: 'hoje' },
  { id: 'dieta', nome: 'Dieta', icone: 'dieta' },
  { id: 'receitas', nome: 'Receitas', icone: 'receitas' },
  { id: 'treino', nome: 'Treino', icone: 'treino' },
  { id: 'peso', nome: 'Peso', icone: 'peso' },
  { id: 'compras', nome: 'Compras', icone: 'compras' },
]

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [familiaId, setFamiliaId] = useState<string | null | undefined>(undefined)
  const [pessoas, setPessoas] = useState<Pessoa[]>([])
  const [aba, setAba] = useState<Aba>('hoje')
  const [erro, setErro] = useState<string | null>(null)
  const [versaoHoje, setVersaoHoje] = useState(0)
  const [registrarInicial, setRegistrarInicial] = useState<ItemInicial | null>(null)
  // Pessoa em cadastro guiado; abre sozinho no primeiro acesso enquanto faltarem dados.
  const [cadastro, setCadastro] = useState<string | null>(null)
  // Código de convite aberto pelo link ou digitado; mostra a tela de aceitar depois do login.
  const [convite, setConvite] = useState<string | null>(convitePendente)
  const [partePeso, setPartePeso] = useState<'peso' | 'semana'>('peso')
  const [sessaoAtiva, setSessaoAtiva] = useState<SessaoLocal | null>(lerSessaoAtiva)
  const [verSessao, setVerSessao] = useState(false)
  const [pesoSessao, setPesoSessao] = useState<number | null>(null)
  const [resultado, setResultado] = useState<ResultadoSessao | null>(null)
  const atualizadoEm = useRef(Date.now())
  const online = useOnline()
  const estavaOnline = useRef(online)

  useEffect(() => {
    // Sem internet e com o acesso vencido, abre com a sessão guardada; ela se renova quando o sinal voltar.
    const daRede = (s: Session | null) => s ?? (navigator.onLine ? null : sessaoGuardada())
    supabase.auth.getSession().then(({ data, error }) => setSession(data.session ?? (error && semInternet(error) ? sessaoGuardada() : daRede(null))))
    const { data } = supabase.auth.onAuthStateChange((ev, s) => {
      if (ev === 'SIGNED_OUT') limparLocal()
      // A renovação do acesso chega de hora em hora com um objeto novo: só troca quando muda o usuário.
      setSession((antes) => (antes && s && antes.user.id === s.user.id ? antes : ev === 'INITIAL_SESSION' ? daRede(s) : s))
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const irPara = useCallback((d: Destino) => {
    if (d === 'semana' || d === 'peso') setPartePeso(d)
    setVerSessao(false)
    setAba(d === 'semana' ? 'peso' : d)
    window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    const d = destinoDaUrl()
    if (d) irPara(d)
    return ouvirDestinos(irPara)
  }, [irPara])

  // O iPhone congela o app por horas. Ao voltar: manda o que ficou na fila, atualiza as telas e procura versão nova.
  useEffect(() => {
    if (!session) return
    const mandar = () => Promise.all([enviarFila(), enviarMarcas()]).then(([n]) => n).then((n) => n && setVersaoHoje((v) => v + 1)).catch(() => undefined)
    mandar()
    pedirArmazenamentoFixo()
    renovarInscricao().catch(() => undefined)
    // Sinal fraco não dispara "voltou a internet": enquanto houver algo na fila, tenta de minuto em minuto.
    const tentar = setInterval(() => { if (sessoesNaFila() || marcasNaFila()) mandar() }, 60000)
    const parar = aoVoltar(() => {
      mandar()
      if (Date.now() - atualizadoEm.current < 60000) return
      atualizadoEm.current = Date.now()
      setVersaoHoje((v) => v + 1)
      renovarInscricao().catch(() => undefined)
      navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => undefined)
    })
    return () => { clearInterval(tentar); parar() }
  }, [session])

  useEffect(() => guardarSessaoAtiva(sessaoAtiva), [sessaoAtiva])

  const carregarFamilia = useCallback(async () => {
    if (!session) return
    try {
      const id = await comCopia('familia', async () => {
        await supabase.rpc('aceitar_convites')
        const { data, error } = await supabase
          .from('familia_membro')
          .select('familia_id')
          .eq('user_id', session.user.id)
          .order('created_at')
          .limit(1)
        if (error) throw error
        return (data[0]?.familia_id as string | undefined) ?? null
      })
      const lista = id ? await carregarPessoas(id) : []
      setFamiliaId(id)
      setPessoas(lista)
      const eu = lista.find((p) => p.user_id === session.user.id)
      if (eu && cadastroIncompleto(eu)) setCadastro(eu.id)
    } catch (e) {
      setErro(erroTexto(e))
    }
  }, [session])

  useEffect(() => {
    if (session) carregarFamilia()
    else setFamiliaId(undefined)
  }, [session, carregarFamilia])

  // As telas podem ter aberto com a cópia do celular: quando o sinal volta ou a leitura lenta termina, relê.
  useEffect(() => {
    if (online && !estavaOnline.current) {
      setVersaoHoje((v) => v + 1)
      carregarFamilia()
    }
    estavaOnline.current = online
  }, [online, carregarFamilia])
  useEffect(() => aoChegarAtraso((chave) => (chave === 'familia' || chave === 'pessoas' ? carregarFamilia() : setVersaoHoje((v) => v + 1))), [carregarFamilia])

  if (session === undefined) return <div className="carregando">Carregando…</div>
  if (!session) return <Login convite={convite} />
  if (erro)
    return (
      <div className="tela">
        <p className="erro">{erro}</p>
        <button onClick={() => { setErro(null); carregarFamilia() }}>Tentar de novo</button>
      </div>
    )
  if (familiaId === undefined) return <div className="carregando">Carregando…</div>
  if (convite)
    return (
      <TelaConvite
        codigo={convite}
        temFamilia={familiaId !== null}
        onPronto={() => { setConvite(null); setAba('hoje'); carregarFamilia() }}
        onFechar={() => setConvite(null)}
      />
    )
  if (familiaId === null)
    return <Onboarding onPronto={carregarFamilia} onConvite={(c) => { guardarConvitePendente(c); setConvite(c) }} />

  async function iniciarTreino(t: TreinoPlano | null, pessoaId: string) {
    if (sessaoAtiva && !confirm(`${sessaoAtiva.nome} ainda está aberto. Descartar e começar outro?`)) return setVerSessao(true)
    if (sessaoAtiva) descartarSessao(sessaoAtiva).catch(() => undefined)
    const ultimas = await carregarUltimas(pessoaId, t?.exercicios.map((e) => e.exercicio.id) ?? []).catch(() => ({}))
    const nova = iniciarSessao(t, pessoaId, ultimas)
    setSessaoAtiva(nova)
    setVerSessao(true)
    window.scrollTo(0, 0)
    ultimoPeso(pessoaId).then(setPesoSessao).catch(() => undefined)
    void avisarInicio(nova)
  }

  function fecharSessao() {
    setSessaoAtiva(null)
    setVerSessao(false)
    setVersaoHoje((v) => v + 1)
  }

  const ctx: Contexto = {
    session,
    familiaId,
    pessoas,
    eu: pessoas.find((p) => p.user_id === session.user.id),
    recarregarPessoas: async () => setPessoas(await carregarPessoas(familiaId)),
    recarregarFamilia: carregarFamilia,
    abrirCadastro: setCadastro,
    irPara,
    dadosMudaram: () => setVersaoHoje((v) => v + 1),
    sessaoAtiva,
    iniciarTreino,
    abrirSessao: () => {
      if (sessaoAtiva && pesoSessao == null) ultimoPeso(sessaoAtiva.pessoaId).then(setPesoSessao).catch(() => undefined)
      setVerSessao(true)
    },
  }

  function abrirRegistrar(inicial?: ItemInicial) {
    setRegistrarInicial(inicial ?? null)
    setAba('registrar')
  }

  const emCadastro = pessoas.find((p) => p.id === cadastro)
  if (emCadastro)
    return (
      <Cadastro
        key={emCadastro.id}
        ctx={ctx}
        p={emCadastro}
        onFim={() => {
          setCadastro(null)
          setVersaoHoje((v) => v + 1)
        }}
      />
    )

  if (sessaoAtiva && verSessao)
    return (
      <SessaoTreino
        sessao={sessaoAtiva}
        familiaId={familiaId}
        peso={pesoSessao}
        onMudar={(f) => setSessaoAtiva((s) => (s ? f(s) : s))}
        onMinimizar={() => setVerSessao(false)}
        onDescartar={() => { descartarSessao(sessaoAtiva).catch(() => undefined); fecharSessao() }}
        onFim={(r) => { fecharSessao(); setResultado(r) }}
      />
    )
  if (aba === 'rotina') return <Rotina ctx={ctx} onFim={() => { setVersaoHoje((v) => v + 1); setAba('hoje'); window.scrollTo(0, 0) }} />

  return (
    <div className="app">
      <main className="conteudo">
        {!online && <p className="sem-sinal" role="status">Sem internet: mostrando a última leitura.</p>}
        {aba === 'hoje' && <Hoje ctx={ctx} versao={versaoHoje} onRegistrar={() => abrirRegistrar()} />}
        {aba === 'registrar' && (
          <Registrar key={registrarInicial?.alimento.id ?? ''} ctx={ctx} inicial={registrarInicial} onSalvo={() => { setVersaoHoje((v) => v + 1); setAba('hoje') }} />
        )}
        {aba === 'dieta' && <Plano ctx={ctx} />}
        {aba === 'receitas' && <Receitas ctx={ctx} onRegistrar={abrirRegistrar} />}
        {aba === 'treino' && <Treino ctx={ctx} versao={versaoHoje} />}
        {aba === 'peso' && <Peso key={partePeso} ctx={ctx} parteInicial={partePeso} versao={versaoHoje} />}
        {aba === 'compras' && <Compras ctx={ctx} versao={versaoHoje} />}
        {aba === 'alarmes' && <Alarmes ctx={ctx} onVoltar={() => setAba('hoje')} />}
        {aba === 'perfil' && <Perfil ctx={ctx} onVoltar={() => setAba('hoje')} />}
      </main>
      {sessaoAtiva && (
        <button type="button" className="treino-aberto" onClick={ctx.abrirSessao}>
          <Icone nome="treino" tamanho={20} /><span><strong>{sessaoAtiva.nome}</strong><small>treino em andamento</small></span><span className="forte">Continuar</span>
        </button>
      )}
      <nav className="abas">
        {ABAS.map((a) => (
          <button key={a.id} className={aba === a.id ? 'ativa' : ''} aria-current={aba === a.id ? 'page' : undefined} onClick={() => { if (a.id === 'peso') setPartePeso('peso'); setAba(a.id); window.scrollTo(0, 0) }}>
            <Icone nome={a.icone} />
            {a.nome}
          </button>
        ))}
      </nav>
      {resultado && <TreinoFeito r={resultado} onFechar={() => setResultado(null)} />}
    </div>
  )
}
