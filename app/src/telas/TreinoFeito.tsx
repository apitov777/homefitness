import { fmt } from '../dados'
import Folha from './Folha'
import Icone from './Icones'
import type { ResultadoSessao } from './SessaoTreino'

export default function TreinoFeito({ r, onFechar }: { r: ResultadoSessao; onFechar: () => void }) {
  return (
    <Folha titulo="Treino feito" onFechar={onFechar}>
      <p>{r.nome}</p>
      <div className="numeros">
        <span><small>Duração</small><strong>{fmt(r.minutos)}</strong>min</span>
        <span><small>Séries</small><strong>{r.series}</strong>{r.volume ? `${fmt(r.volume)} kg` : 'feitas'}</span>
        <span><small>Gasto</small><strong>{r.kcal != null ? `≈ ${fmt(r.kcal)}` : '–'}</strong>kcal</span>
      </div>
      {r.recordes.length > 0 && (
        <ul className="recordes">
          {r.recordes.map((x, i) => <li key={i}><Icone nome="trofeu" tamanho={20} /><span><strong>{x.nome}</strong><small>recorde: {x.texto}</small></span></li>)}
        </ul>
      )}
      {r.situacao === 'guardada'
        ? <p className="aviso-caixa">Sem internet agora. O treino está guardado no celular e sobe sozinho quando o sinal voltar.</p>
        : <p className="dica">Salvo. Na próxima vez, as cargas de hoje aparecem ao lado de cada série.</p>}
      <button type="button" className="primario" onClick={onFechar}>Pronto</button>
    </Folha>
  )
}
