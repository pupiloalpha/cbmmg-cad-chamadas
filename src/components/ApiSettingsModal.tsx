import React, { useEffect, useState } from 'react';
import {
  carregarTodasTabelasAuxiliares,
  obterTotalNaturezasOficiaisCarregadas,
  obterTotalUnidadesOficiaisCarregadas,
  restaurarDadosPadrao,
  limparCacheOperacionalLocal,
} from '../services/cbmStorage';
import { ChamadaAtiva } from '../types/cbm';
import {
  ShieldCheck,
  CheckCircle2,
  RotateCcw,
  X,
  Lock,
  BookOpen,
  Database,
  RefreshCw,
  Trash2,
  AlertTriangle,
} from 'lucide-react';

interface ApiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onResetData: (chamadas: ChamadaAtiva[]) => void;
  ultimaSync: string;
  onAuxiliaresUpdated?: () => void;
}

interface StatusServidor {
  tokenConfigurado: boolean;
  tokenInvalido: boolean;
  totalChamadasEmCache: number;
  totalRecursosEmCache: number;
}

export const ApiSettingsModal: React.FC<ApiSettingsModalProps> = ({
  isOpen,
  onClose,
  onResetData,
  ultimaSync,
  onAuxiliaresUpdated,
}) => {
  const [carregandoAuxiliares, setCarregandoAuxiliares] = useState(false);
  const [statusAuxiliares, setStatusAuxiliares] = useState<string | null>(null);
  const [statusServidor, setStatusServidor] = useState<StatusServidor | null>(null);
  const [cacheLimpoMsg, setCacheLimpoMsg] = useState(false);
  const [totalNaturezas, setTotalNaturezas] = useState(() => obterTotalNaturezasOficiaisCarregadas());
  const [totalUnidades, setTotalUnidades] = useState(() => obterTotalUnidadesOficiaisCarregadas());
  const [confirmandoReset, setConfirmandoReset] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let ativo = true;
    fetch('/api/cbm/status', { headers: { Accept: 'application/json' } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!ativo || !data?.sucesso) return;
        setStatusServidor({
          tokenConfigurado: Boolean(data.tokenConfigurado),
          tokenInvalido: Boolean(data.tokenInvalido),
          totalChamadasEmCache: Number(data.totalChamadasEmCache || 0),
          totalRecursosEmCache: Number(data.totalRecursosEmCache || 0),
        });
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCarregarTabelasAuxiliares = async () => {
    setCarregandoAuxiliares(true);
    setStatusAuxiliares(null);
    try {
      const res = await carregarTodasTabelasAuxiliares(true);
      if (res.sucesso) {
        setTotalNaturezas(res.totalNaturezas);
        setTotalUnidades(res.totalUnidades);
        onAuxiliaresUpdated?.();
        setStatusAuxiliares(
          `Tabelas auxiliares carregadas: ${res.totalNaturezas} naturezas CAD, ${res.totalUnidades} unidades CBMMG e dicionários operacionais atualizados.`
        );
      } else {
        setStatusAuxiliares('Não foi possível obter as tabelas da API oficial. O catálogo local continua em uso.');
      }
    } catch (err: any) {
      setStatusAuxiliares(`Erro ao carregar tabelas auxiliares: ${err.message}`);
    } finally {
      setCarregandoAuxiliares(false);
    }
  };

  const handleLimparCacheSessao = () => {
    limparCacheOperacionalLocal();
    const dados = restaurarDadosPadrao();
    onResetData(dados);
    setCacheLimpoMsg(true);
    setTimeout(() => setCacheLimpoMsg(false), 3000);
  };

  const handleResetar = () => {
    limparCacheOperacionalLocal();
    const dados = restaurarDadosPadrao();
    onResetData(dados);
    onClose();
  };

  const tokenOk = statusServidor ? statusServidor.tokenConfigurado && !statusServidor.tokenInvalido : true;
  const subtituloStatus = !statusServidor
    ? 'Verificando conexão...'
    : !statusServidor.tokenConfigurado
      ? 'Configure CBM_API_TOKEN em Settings → Secrets'
      : statusServidor.tokenInvalido
        ? 'Token recusado (HTTP 401) • Revise CBM_API_TOKEN'
        : `${statusServidor.totalChamadasEmCache} chamadas · ${statusServidor.totalRecursosEmCache} recursos em cache`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 dark:bg-black/80 backdrop-blur-sm animate-in fade-in">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/LogoCorpoDeBombeiros_57dfdd49.png`}
              alt="CBMMG"
              className="w-8 h-8 object-contain shrink-0"
            />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-wide">
                Configurações da API CAD CBMMG
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Conexão Oficial, Cache Local e Tabelas Auxiliares
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Fechar configurações"
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-4 text-xs font-sans overflow-y-auto">
          {/* Information Banner */}
          <div className="bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 p-3.5 rounded-xl space-y-2 text-slate-700 dark:text-slate-300">
            <div className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5 text-xs">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Integração Direta Conforme Manual CBMMG</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              <div className="bg-white dark:bg-slate-900/80 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                <span className="font-semibold text-slate-900 dark:text-slate-100 block">Token Protegido</span>
                <span className="text-slate-600 dark:text-slate-400">
                  A credencial permanece apenas no servidor (Secret <code>CBM_API_TOKEN</code>), nunca no navegador.
                </span>
              </div>
              <div className="bg-white dark:bg-slate-900/80 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                <span className="font-semibold text-slate-900 dark:text-slate-100 block">Cadência & Privacidade</span>
                <span className="text-slate-600 dark:text-slate-400">
                  Chamadas seriais (≥6s global / ≥30s em <code>/ativos</code>), cache de 6h nos catálogos e sanitização LGPD.
                </span>
              </div>
            </div>
          </div>

          {/* Live Direct API Status */}
          <div className="p-3.5 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`p-2 rounded-lg border shrink-0 ${
                  tokenOk
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                    : 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-400'
                }`}
              >
                {tokenOk ? <Lock className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <div className="text-slate-900 dark:text-slate-200 font-semibold">
                  API Oficial CBMMG (Direto)
                </div>
                <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate tabular-nums">
                  {subtituloStatus}
                </div>
              </div>
            </div>
            <span
              className={`text-[11px] font-semibold shrink-0 ${
                tokenOk ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {!statusServidor ? '...' : tokenOk ? 'Ativo' : 'Atenção'}
            </span>
          </div>

          {/* Tabelas Auxiliares */}
          <div className="p-4 bg-slate-50 dark:bg-slate-950/90 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-slate-900 dark:text-slate-200">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="font-semibold text-sm">Tabelas Auxiliares do CAD</span>
              </div>
              <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                Sync: {new Date(ultimaSync).toLocaleTimeString('pt-BR')}
              </span>
            </div>

            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              Carrega sequencialmente as tabelas oficiais de naturezas, unidades de serviço e dicionário de códigos (cache de 6h).
            </p>

            <div className="bg-white dark:bg-slate-900 p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-200">Tabelas em Memória</div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                    Naturezas: <strong className="text-emerald-700 dark:text-emerald-400 font-mono">{totalNaturezas || 2245}</strong>
                    {' · '}
                    Unidades CBMMG: <strong className="text-emerald-700 dark:text-emerald-400 font-mono">{totalUnidades || 588}</strong>
                  </div>
                </div>
              </div>

              <button
                onClick={handleCarregarTabelasAuxiliares}
                disabled={carregandoAuxiliares}
                className="flex items-center gap-2 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-lg font-semibold transition cursor-pointer text-xs shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${carregandoAuxiliares ? 'animate-spin' : ''}`} />
                <span>{carregandoAuxiliares ? 'Carregando...' : 'Atualizar Tabelas'}</span>
              </button>
            </div>

            {statusAuxiliares && (
              <div className="text-[11px] text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                {statusAuxiliares}
              </div>
            )}
          </div>

          {/* Local Data Hygiene & Reset */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-300">
                  Limpeza do Cache Offline (IndexedDB)
                </div>
                <div className="text-[11px] text-slate-500">
                  Remove ocorrências e recursos salvos localmente no navegador (TTL padrão: 12h).
                </div>
              </div>
              <button
                type="button"
                onClick={handleLimparCacheSessao}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-red-50 dark:bg-slate-800 dark:hover:bg-red-950/70 text-red-700 dark:text-red-300 border border-slate-300 hover:border-red-300 dark:border-slate-700 dark:hover:border-red-700/70 rounded-lg text-[11px] font-semibold transition cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar Cache Local</span>
              </button>
            </div>

            {cacheLimpoMsg && (
              <div className="text-emerald-700 dark:text-emerald-400 text-[11px] flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Dados operacionais removidos do armazenamento local do navegador.
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-slate-500">
                Restaurar base de demonstração:
              </span>
              {confirmandoReset ? (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">Confirmar?</span>
                  <button
                    onClick={handleResetar}
                    className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-[11px] font-bold cursor-pointer"
                  >
                    Sim
                  </button>
                  <button
                    onClick={() => setConfirmandoReset(false)}
                    className="px-2 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-300 rounded text-[11px] cursor-pointer"
                  >
                    Não
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmandoReset(true)}
                  className="text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300 font-medium flex items-center gap-1 text-[11px] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Restaurar Base</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-lg transition cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
