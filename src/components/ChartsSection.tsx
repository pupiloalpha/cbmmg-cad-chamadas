import React from 'react';
import {
  ChamadaAtiva,
  FiltrosOperacionais,
  RecursoCadAtivo,
  ResumoRecursosBase,
} from '../types/cbm';
import { exportarRecursosParaCSV } from '../services/csvExport';
import {
  calcularDistribuicaoPorNatureza,
  calcularDistribuicaoPorOrigem,
  calcularDistribuicaoPorPrioridade,
  calcularDistribuicaoPorSituacao,
  calcularDistribuicaoPorEmpenho,
  calcularEvolucaoHoras,
  calcularResumoRecursosBase,
} from '../services/cbmStorage';
import {
  CORES_SITUACAO_ATENDIMENTO,
  CORES_SITUACAO_EMPENHO,
  DICIONARIO_SIGLAS,
  formatarDescricaoMotivoIndisponibilidade,
} from '../data/catalogoAuxiliares';
import {
  BarChart3,
  TrendingUp,
  PhoneCall,
  PieChart,
  Truck,
  Send,
  Check,
  ExternalLink,
  AlertCircle,
  FileSpreadsheet,
  Users,
  UserCheck,
  UserX,
  ShieldCheck,
  HardHat,
  ClipboardCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface ChartsSectionProps {
  chamadas: ChamadaAtiva[];
  chamadasTodas?: ChamadaAtiva[];
  resumoRecursos?: ResumoRecursosBase;
  recursos?: RecursoCadAtivo[];
  filtros?: FiltrosOperacionais;
}

function formatarResumoFiltrosWhatsApp(
  filtros: FiltrosOperacionais | undefined,
  escopo: 'chamadas' | 'viaturas'
): string[] {
  if (!filtros) return ['Geral MG (sem filtros)'];

  const partes: string[] = [];
  const cobs =
    filtros.cobs && filtros.cobs.length > 0
      ? filtros.cobs.filter((c) => c !== 'TODOS')
      : filtros.cob && filtros.cob !== 'TODOS'
      ? [filtros.cob]
      : [];
  const bbms =
    filtros.bbms && filtros.bbms.length > 0
      ? filtros.bbms.filter((b) => b !== 'TODOS')
      : filtros.bbm && filtros.bbm !== 'TODOS'
      ? [filtros.bbm]
      : [];
  const cias =
    filtros.ciasInd && filtros.ciasInd.length > 0
      ? filtros.ciasInd.filter((c) => c !== 'TODOS')
      : filtros.ciaInd && filtros.ciaInd !== 'TODOS'
      ? [filtros.ciaInd]
      : [];

  if (cobs.length > 0) partes.push(`COB: ${cobs.join(', ')}`);
  if (bbms.length > 0) partes.push(`BBM: ${bbms.join(', ')}`);
  if (cias.length > 0) partes.push(`Cia/Unid: ${cias.join(', ')}`);

  if (escopo === 'chamadas') {
    if (filtros.periodoTempo && filtros.periodoTempo !== 'todas') {
      partes.push(`Período: Últimas ${filtros.periodoTempo}`);
    }
    const nats =
      filtros.naturezas && filtros.naturezas.length > 0
        ? filtros.naturezas
        : filtros.naturezaGrupo && filtros.naturezaGrupo !== 'TODOS'
        ? [filtros.naturezaGrupo]
        : [];
    if (nats.length > 0) {
      const resumoNat =
        nats.length <= 3 ? nats.join(', ') : `${nats.slice(0, 3).join(', ')} (+${nats.length - 3})`;
      partes.push(`Natureza: ${resumoNat}`);
    }
    if (filtros.situacaoChamada && filtros.situacaoChamada !== 'TODOS') {
      partes.push(
        `Situação: ${filtros.situacaoChamada === 'E' ? 'Em Atendimento (E)' : 'Aguardando (A)'}`
      );
    }
    if (filtros.situacaoAtendimento && filtros.situacaoAtendimento !== 'TODOS') {
      const descAtend =
        DICIONARIO_SIGLAS.chamada_atendimento_situacao[
          filtros.situacaoAtendimento as keyof typeof DICIONARIO_SIGLAS.chamada_atendimento_situacao
        ];
      partes.push(
        `Atendimento: ${filtros.situacaoAtendimento}${descAtend ? ` (${descAtend})` : ''}`
      );
    }
    if (filtros.origem && filtros.origem !== 'TODOS') {
      const descOrigem =
        DICIONARIO_SIGLAS.origem_acionamento[
          filtros.origem as keyof typeof DICIONARIO_SIGLAS.origem_acionamento
        ];
      partes.push(`Origem: ${descOrigem || filtros.origem}`);
    }
    if (filtros.prioridade && filtros.prioridade !== 'TODOS') {
      partes.push(`Prioridade: ${filtros.prioridade}`);
    }
    if (filtros.filtroChuva && filtros.filtroChuva !== 'TODOS') {
      partes.push(
        `Chuva: ${filtros.filtroChuva === 'ESTRITO' ? 'Relação Direta' : 'Direta + Correlata'}`
      );
    }
    if (filtros.apenasComGeolocalizacao) {
      partes.push('GPS: Somente c/ coordenadas');
    }
  }

  if (filtros.termoBusca && filtros.termoBusca.trim()) {
    partes.push(`Busca: "${filtros.termoBusca.trim()}"`);
  }

  return partes.length > 0 ? partes : ['Geral MG (sem filtros)'];
}

async function copiarTextoAreaTransferencia(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // Fallback abaixo
  }

  try {
    const textArea = document.createElement('textarea');
    textArea.value = texto;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    textArea.style.top = '-999999px';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textArea);
    return ok;
  } catch (e) {
    console.error('Falha ao copiar texto para WhatsApp:', e);
    return false;
  }
}

export const ChartsSection: React.FC<ChartsSectionProps> = ({
  chamadas,
  chamadasTodas,
  resumoRecursos,
  recursos = [],
  filtros,
}) => {
  const [modoHoras, setModoHoras] = React.useState<'24h' | '12h'>('24h');
  const [abaDesativados, setAbaDesativados] = React.useState<'VTR' | 'BM'>('VTR');
  const [mostrarAuditoriaEfetivo, setMostrarAuditoriaEfetivo] = React.useState(false);
  const [modoWhatsAppRecurso, setModoWhatsAppRecurso] = React.useState<
    'VTR' | 'EFETIVO' | 'VTR_EFETIVO'
  >('VTR');
  const [copiadoWhatsApp, setCopiadoWhatsApp] = React.useState(false);
  const [copiadoWhatsAppVtr, setCopiadoWhatsAppVtr] = React.useState(false);

  const distribuicaoNatureza = calcularDistribuicaoPorNatureza(chamadas);
  const distribuicaoSituacao = calcularDistribuicaoPorSituacao(chamadas);
  const distribuicaoEmpenho = calcularDistribuicaoPorEmpenho(chamadas);
  const distribuicaoOrigem = calcularDistribuicaoPorOrigem(chamadas);
  const distribuicaoPrioridade = calcularDistribuicaoPorPrioridade(chamadas);
  const evolucaoHoras = calcularEvolucaoHoras(chamadas, modoHoras);

  const maxHora = Math.max(...evolucaoHoras.map((h) => h.total), 1);
  const maxNatureza = Math.max(...distribuicaoNatureza.map((n) => n.total), 1);
  const totalChamadas = chamadas.length || 1;
  const totalRecursos = chamadas.reduce((acc, c) => acc + c.recursos.length, 0) || 1;

  // Formatação do texto do card de naturezas para envio via WhatsApp
  const gerarTextoWhatsApp = () => {
    const agora = new Date();
    const dataHora = agora.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const filtrosResumo = formatarResumoFiltrosWhatsApp(filtros, 'chamadas');

    const linhas: string[] = [
      `*🚨 CBMMG - OCORRÊNCIAS POR NATUREZA (MAIS FREQUENTES)*`,
      `📅 _Posição em: ${dataHora}_`,
      `🔎 _Filtros: ${filtrosResumo.join(' | ')}_`,
      `📊 _Total de chamadas ativas analisadas: ${chamadas.length}_`,
      ``,
      `*Ranking das Naturezas:*`,
    ];

    if (distribuicaoNatureza.length === 0) {
      linhas.push(`_Nenhuma ocorrência registrada no momento._`);
    } else {
      distribuicaoNatureza.forEach((item, index) => {
        const pct = Math.round((item.total / totalChamadas) * 100);
        linhas.push(`${index + 1}. *${item.nome}*: ${item.total} (${pct}%)`);
      });
    }

    linhas.push(``);
    linhas.push(`🚒 _Fonte: Sistema CAD • COBOM_`);

    return linhas.join('\n');
  };

  // Formatação do texto de recursos (Viaturas, Somente Efetivo ou VTR / BM) por BBM ou CIA IND BM para WhatsApp
  const gerarTextoWhatsAppRecursos = (
    modo: 'VTR' | 'EFETIVO' | 'VTR_EFETIVO',
    limitarParaUrl = false
  ) => {
    const agora = new Date();
    const dataHora = agora.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const filtrosResumo = formatarResumoFiltrosWhatsApp(filtros, 'viaturas');

    type TipoUnidadeWhatsApp = 'BBM' | 'CIA_IND' | 'OUTRO';
    interface GrupoUnidadeRecursos {
      nomeUnidadePrincipal: string;
      tipo: TipoUnidadeWhatsApp;
      itens: RecursoCadAtivo[];
    }

    const obterUnidadePrincipal = (
      r: RecursoCadAtivo
    ): { nome: string; tipo: TipoUnidadeWhatsApp } => {
      const cia = r.ciaInd?.trim();
      if (cia) {
        const nomeCia = /\bBM$/i.test(cia) ? cia : `${cia} BM`;
        return { nome: nomeCia, tipo: 'CIA_IND' };
      }

      const bbm = r.bbm?.trim();
      if (bbm) {
        const isBbm = /\bBBM$/i.test(bbm);
        return { nome: bbm, tipo: isBbm ? 'BBM' : 'OUTRO' };
      }

      const fallback = r.cob?.trim() || r.nomeUnidade?.trim() || 'Unidade não identificada';
      return { nome: fallback, tipo: 'OUTRO' };
    };

    const recursosFiltradosModo =
      modo === 'VTR' ? recursos.filter((r) => r.categoriaRecurso === 'VTR') : recursos;

    const gruposMap = new Map<string, GrupoUnidadeRecursos>();
    for (const r of recursosFiltradosModo) {
      const { nome, tipo } = obterUnidadePrincipal(r);
      const chave = `${tipo}||${nome.toUpperCase()}`;

      let grupo = gruposMap.get(chave);
      if (!grupo) {
        grupo = {
          nomeUnidadePrincipal: nome,
          tipo,
          itens: [],
        };
        gruposMap.set(chave, grupo);
      }
      grupo.itens.push(r);
    }

    const ordemTipo: Record<TipoUnidadeWhatsApp, number> = {
      BBM: 0,
      CIA_IND: 1,
      OUTRO: 2,
    };

    const unidadesOrdenadas = Array.from(gruposMap.values()).sort((a, b) => {
      if (ordemTipo[a.tipo] !== ordemTipo[b.tipo]) {
        return ordemTipo[a.tipo] - ordemTipo[b.tipo];
      }
      return a.nomeUnidadePrincipal.localeCompare(b.nomeUnidadePrincipal, 'pt-BR', {
        numeric: true,
      });
    });

    const resumoGeral = calcularResumoRecursosBase(recursosFiltradosModo);

    if (modo === 'VTR') {
      const linhas: string[] = [
        `*CBMMG - SITUAÇÃO DE VIATURAS*`,
        `Posição: ${dataHora}`,
        `Filtros: ${filtrosResumo.join(' | ')}`,
        `Total Geral: *${resumoGeral.viaturasTotal}* Disponível: *${resumoGeral.viaturasDisponiveis}*`,
        `Empenho: *${resumoGeral.viaturasEmCampo}*`,
        `Baixadas: *${resumoGeral.viaturasIndisponiveis}*`,
        ``,
      ];

      if (unidadesOrdenadas.length === 0) {
        linhas.push(`_Nenhuma viatura encontrada para os filtros aplicados._`);
        linhas.push(``);
      } else {
        for (const u of unidadesOrdenadas) {
          const ru = calcularResumoRecursosBase(u.itens);
          const bloco = [
            `*${u.nomeUnidadePrincipal}* — Total: *${ru.viaturasTotal}*`,
            `Disponível: *${ru.viaturasDisponiveis}*`,
            `Empenho: *${ru.viaturasEmCampo}*`,
            `Baixadas: *${ru.viaturasIndisponiveis}*`,
            ``,
          ];

          if (
            limitarParaUrl &&
            encodeURIComponent([...linhas, ...bloco].join('\n')).length > 5500
          ) {
            linhas.push(`_Lista completa copiada para a área de transferência (Ctrl+V)._`);
            linhas.push(``);
            break;
          }
          linhas.push(...bloco);
        }
      }

      linhas.push(`_Fonte: Sistema CAD / COBOM_`);
      return linhas.join('\n');
    }

    if (modo === 'EFETIVO') {
      const brigAtivosGeral =
        resumoGeral.brigadistasDisponiveis + resumoGeral.brigadistasEmCampo;
      const linhas: string[] = [
        `*CBMMG - SITUAÇÃO DO EFETIVO*`,
        `Posição: ${dataHora}`,
        `Filtros: ${filtrosResumo.join(' | ')}`,
        `*Total Geral (D+E)*`,
        `- ${resumoGeral.militaresEmServicoTotal} BM`,
        `- ${brigAtivosGeral} Brigadistas`,
        ``,
      ];

      let possuiUnidadeEfetivo = false;
      for (const u of unidadesOrdenadas) {
        const ru = calcularResumoRecursosBase(u.itens);
        const brigAtivosUnidade = ru.brigadistasDisponiveis + ru.brigadistasEmCampo;
        if (ru.militaresEmServicoTotal === 0 && brigAtivosUnidade === 0) {
          continue;
        }
        possuiUnidadeEfetivo = true;

        const bloco = [
          `*${u.nomeUnidadePrincipal}*`,
          `- ${ru.militaresEmServicoTotal} BM`,
          `- ${brigAtivosUnidade} Brigadistas`,
          ``,
        ];

        if (
          limitarParaUrl &&
          encodeURIComponent([...linhas, ...bloco].join('\n')).length > 5500
        ) {
          linhas.push(`_Lista completa copiada para a área de transferência (Ctrl+V)._`);
          linhas.push(``);
          break;
        }
        linhas.push(...bloco);
      }

      if (!possuiUnidadeEfetivo) {
        linhas.push(`_Nenhum efetivo em serviço encontrado para os filtros aplicados._`);
        linhas.push(``);
      }

      linhas.push(`_Fonte: Sistema CAD / COBOM_`);
      return linhas.join('\n');
    }

    // Modo VTR_EFETIVO: mesmo formato de Viaturas com a linha "Efetivo: X BM" por unidade
    const linhas: string[] = [
      `*CBMMG - SITUAÇÃO DE VIATURAS E EFETIVO*`,
      `Posição: ${dataHora}`,
      `Filtros: ${filtrosResumo.join(' | ')}`,
      `Total Geral: *${resumoGeral.viaturasTotal}* Disponível: *${resumoGeral.viaturasDisponiveis}*`,
      `Empenho: *${resumoGeral.viaturasEmCampo}*`,
      `Baixadas: *${resumoGeral.viaturasIndisponiveis}*`,
      `Efetivo: *${resumoGeral.militaresEmServicoTotal} BM*`,
      ``,
    ];

    if (unidadesOrdenadas.length === 0) {
      linhas.push(`_Nenhum recurso encontrado para os filtros aplicados._`);
      linhas.push(``);
    } else {
      for (const u of unidadesOrdenadas) {
        const ru = calcularResumoRecursosBase(u.itens);
        if (ru.viaturasTotal === 0 && ru.militaresEmServicoTotal === 0) {
          continue;
        }
        const bloco = [
          `*${u.nomeUnidadePrincipal}* — Total: *${ru.viaturasTotal}*`,
          `Disponível: *${ru.viaturasDisponiveis}*`,
          `Empenho: *${ru.viaturasEmCampo}*`,
          `Baixadas: *${ru.viaturasIndisponiveis}*`,
          `Efetivo: *${ru.militaresEmServicoTotal} BM*`,
          ``,
        ];

        if (
          limitarParaUrl &&
          encodeURIComponent([...linhas, ...bloco].join('\n')).length > 5500
        ) {
          linhas.push(`_Lista completa copiada para a área de transferência (Ctrl+V)._`);
          linhas.push(``);
          break;
        }
        linhas.push(...bloco);
      }
    }

    linhas.push(`_Fonte: Sistema CAD / COBOM_`);
    return linhas.join('\n');
  };

  const handleCopiarWhatsApp = async () => {
    await copiarTextoAreaTransferencia(gerarTextoWhatsApp());
    setCopiadoWhatsApp(true);
    setTimeout(() => {
      setCopiadoWhatsApp(false);
    }, 4000);
  };

  const handleCopiarWhatsAppRecursos = async (
    modo: 'VTR' | 'EFETIVO' | 'VTR_EFETIVO' = modoWhatsAppRecurso
  ) => {
    await copiarTextoAreaTransferencia(gerarTextoWhatsAppRecursos(modo, false));
    setCopiadoWhatsAppVtr(true);
    setTimeout(() => {
      setCopiadoWhatsAppVtr(false);
    }, 4000);
  };

  // Identificar hora de pico
  const horaPico = evolucaoHoras.reduce(
    (max, cur) => (cur.total > max.total ? cur : max),
    evolucaoHoras[0] || { hora: '--', total: 0 }
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* 1. Evolução Temporal das Aberturas por Hora */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800/80 shadow-xs dark:shadow-none rounded-xl p-4 flex flex-col justify-between overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3 border-b border-slate-200 dark:border-slate-800/70 pb-2.5">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Ocorrências por Hora
            </h3>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto">
            {horaPico.total > 0 && (
              <span className="text-[11px] text-amber-700 dark:text-amber-300/90 hidden md:inline tabular-nums">
                Pico: <strong>{horaPico.hora}</strong> ({horaPico.total})
              </span>
            )}
            <div className="flex items-center bg-slate-100 dark:bg-slate-950 p-0.5 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px]">
              <button
                type="button"
                onClick={() => setModoHoras('24h')}
                className={`px-2 py-0.5 rounded font-medium transition cursor-pointer ${
                  modoHoras === '24h'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-xs dark:shadow-none'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
                title="Visualizar distribuição nas 24 horas do dia (00h às 23h)"
              >
                24h
              </button>
              <button
                type="button"
                onClick={() => setModoHoras('12h')}
                className={`px-2 py-0.5 rounded font-medium transition cursor-pointer ${
                  modoHoras === '12h'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-xs dark:shadow-none'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
                title="Visualizar apenas as últimas 12 horas"
              >
                12h
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Bar Timeline Chart */}
        <div className="w-full overflow-x-auto overflow-y-hidden pb-2 pt-5 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700 scrollbar-track-slate-100 dark:scrollbar-track-slate-950">
          <div className="min-w-[560px] h-36 flex items-end gap-1.5 px-1">
            {evolucaoHoras.map((item, idx) => {
              const pct = item.total > 0 ? Math.round((item.total / maxHora) * 100) : 0;
              const isPico = item.total === horaPico.total && item.total > 0;
              return (
                <div
                  key={idx}
                  className="flex-1 min-w-[18px] max-w-[28px] flex flex-col items-center gap-1 group h-full justify-end cursor-pointer"
                  title={`Hora: ${item.hora} • ${item.total} ocorrência(s)`}
                >
                  <div className="relative w-full flex items-end justify-center h-28">
                    {item.total > 0 && (
                      <span
                        className={`absolute -top-5 text-[9px] font-mono font-bold transition px-1 rounded tabular-nums ${
                          isPico
                            ? 'text-amber-800 bg-amber-100 border border-amber-300 dark:text-amber-300 dark:bg-amber-950/70 dark:border-amber-800/60'
                            : 'text-slate-700 bg-slate-100 dark:text-slate-300 dark:bg-slate-950 opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        {item.total}
                      </span>
                    )}
                    <div
                      style={{ height: item.total > 0 ? `${Math.max(pct, 8)}%` : '3px' }}
                      className={`w-full rounded-t transition-all duration-300 ${
                        isPico
                          ? 'bg-amber-500 dark:bg-amber-400'
                          : item.total > 0
                          ? 'bg-red-500/85 group-hover:bg-red-500 dark:bg-red-500/80 dark:group-hover:bg-red-400'
                          : 'bg-slate-200 dark:bg-slate-800/60'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-[9px] font-mono transition whitespace-nowrap ${
                      isPico
                        ? 'text-amber-700 dark:text-amber-400 font-bold'
                        : item.total > 0
                        ? 'text-slate-600 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-white'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {item.hora}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800/60 flex flex-wrap items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 gap-2">
          <span>
            Pico: <strong className="text-amber-700 dark:text-amber-300 tabular-nums">{horaPico.hora}</strong> ({horaPico.total} chamadas)
          </span>
          <span className="text-slate-700 dark:text-slate-300 tabular-nums">
            Total: <strong>{chamadas.length}</strong>
          </span>
        </div>
      </div>

      {/* 2. Ocorrências por Natureza de Atendimento */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800/80 shadow-xs dark:shadow-none rounded-xl p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between mb-3 border-b border-slate-200 dark:border-slate-800/70 pb-2.5 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BarChart3 className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 truncate">
              Naturezas Mais Frequentes
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] text-slate-500 hidden sm:inline">Top 7</span>
            <button
              type="button"
              onClick={handleCopiarWhatsApp}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer shadow-sm active:scale-95 ${
                copiadoWhatsApp
                  ? 'bg-emerald-100 text-emerald-900 border-emerald-500 ring-1 ring-emerald-500/30 dark:bg-emerald-900/90 dark:text-emerald-200 dark:ring-emerald-500/40'
                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-950/70 dark:hover:bg-emerald-900/90 dark:text-emerald-400 dark:border-emerald-700/60'
              }`}
              title="Copiar texto formatado deste card para envio no WhatsApp"
            >
              {copiadoWhatsApp ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                  <span className="text-[11px] font-bold">Copiado p/ WhatsApp!</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span className="text-[11px]">Enviar WhatsApp</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Feedback com confirmação e atalho direto para o WhatsApp */}
        {copiadoWhatsApp && (
          <div className="mb-2 bg-emerald-50 border border-emerald-300 text-emerald-900 dark:bg-emerald-950/60 dark:border-emerald-800/80 dark:text-emerald-200 px-3 py-1.5 rounded-lg text-[11px] flex items-center justify-between animate-in fade-in">
            <span className="flex items-center gap-1.5 truncate">
              <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>Texto copiado com formatação! Cole no WhatsApp (Ctrl+V).</span>
            </span>
            <a
              href={`https://api.whatsapp.com/send?text=${encodeURIComponent(gerarTextoWhatsApp())}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-800 hover:text-emerald-950 dark:text-emerald-300 dark:hover:text-white underline font-semibold flex items-center gap-1 ml-2 shrink-0"
              title="Abrir no aplicativo ou web do WhatsApp"
            >
              <span>Abrir WhatsApp</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        )}

        <div className="space-y-2.5 my-auto">
          {distribuicaoNatureza.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-500">
              Nenhuma natureza no filtro selecionado
            </div>
          ) : (
            distribuicaoNatureza.map((item, idx) => {
              const pct = Math.round((item.total / totalChamadas) * 100);
              const barWidth = Math.round((item.total / maxNatureza) * 100);
              return (
                <div key={idx} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300 truncate max-w-[280px]">
                      {item.nome}
                    </span>
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-200 ml-2">
                      {item.total}{' '}
                      <span className="text-[10px] text-slate-500 font-normal">({pct}%)</span>
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-200 dark:border-slate-800">
                    <div
                      style={{ width: `${barWidth}%` }}
                      className="bg-gradient-to-r from-amber-500 to-red-500 dark:from-amber-600 dark:to-red-500 h-full rounded-full transition-all duration-500"
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800/60 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
          <span>Principal ocorrência</span>
          <span className="text-amber-700 dark:text-amber-300/90 font-medium truncate max-w-[240px] tabular-nums">
            {distribuicaoNatureza[0]?.nome || 'Sem dados'} ({distribuicaoNatureza[0]?.total || 0})
          </span>
        </div>
      </div>

      {/* 3. Situação do Atendimento + Origem & Prioridade (Card Combinado) */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800/80 shadow-xs dark:shadow-none rounded-xl p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-3 border-b border-slate-200 dark:border-slate-800/70 pb-2.5">
            <div className="flex items-center gap-2">
              <PieChart className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Situação do Atendimento
              </h3>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {chamadas.length} {chamadas.length === 1 ? 'chamada' : 'chamadas'}
            </span>
          </div>

          {distribuicaoSituacao.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-500">
              Nenhuma chamada no filtro selecionado.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
              {distribuicaoSituacao.map((item, idx) => {
                const pct = Math.round((item.total / totalChamadas) * 100);
                const siglaUpper = item.sigla?.toUpperCase();
                const cor = CORES_SITUACAO_ATENDIMENTO[siglaUpper as any] || {
                  bg: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300',
                };
                const desc =
                  DICIONARIO_SIGLAS.chamada_atendimento_situacao[siglaUpper as any] || item.situacao;

                return (
                  <div
                    key={idx}
                    className="bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800/70 rounded-lg p-2.5 flex flex-col justify-between hover:border-slate-300 dark:hover:border-slate-700 transition"
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <span
                        className={`font-mono font-bold text-[10px] px-1.5 py-0.5 rounded border ${cor.bg}`}
                      >
                        {siglaUpper}
                      </span>
                      <span className="text-[11px] text-slate-700 dark:text-slate-300 font-medium truncate capitalize">
                        {desc}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between mt-1 tabular-nums">
                      <span className="text-lg font-bold text-slate-900 dark:text-slate-200">{item.total}</span>
                      <span className="text-[11px] text-slate-500">{pct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Origem do Acionamento & Nível de Prioridade */}
          <div className="mt-4 pt-3.5 border-t border-slate-200 dark:border-slate-800/70 space-y-2.5">
            <div className="flex items-center gap-2">
              <PhoneCall className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Origem & Prioridade
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Origem */}
              <div className="space-y-2 bg-slate-50 dark:bg-slate-950/50 p-3 rounded-lg border border-slate-200 dark:border-slate-800/70">
                <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                  Canal de Entrada
                </div>
                {distribuicaoOrigem.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 dark:text-slate-300 truncate">{item.origem}</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{item.total}</span>
                  </div>
                ))}
              </div>

              {/* Prioridade */}
              <div className="space-y-2 bg-slate-50 dark:bg-slate-950/50 p-3 rounded-lg border border-slate-200 dark:border-slate-800/70">
                <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                  Prioridade
                </div>
                {distribuicaoPrioridade.map((item, idx) => {
                  const cor =
                    item.prioridade === 'Alta'
                      ? 'text-red-600 dark:text-red-400'
                      : item.prioridade === 'Média'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-blue-600 dark:text-blue-400';
                  return (
                    <div key={idx} className="flex items-center justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-300">{item.prioridade}</span>
                      <span className={`font-bold tabular-nums ${cor}`}>{item.total}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800/60 mt-3 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
          <span>Chamadas analisadas</span>
          <span className="text-slate-800 dark:text-slate-300 tabular-nums">
            Total: <strong>{chamadas.length}</strong>
          </span>
        </div>
      </div>

      {/* 4. Situação dos Recursos (Card Dedicado) */}
      <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800/80 shadow-xs dark:shadow-none rounded-xl p-4 flex flex-col justify-between">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 border-b border-slate-200 dark:border-slate-800/70 pb-2.5">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                Situação dos Recursos
              </h3>
            </div>

            {recursos.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <div
                  className="flex items-center bg-slate-100 dark:bg-slate-950 p-0.5 rounded-lg border border-slate-200 dark:border-slate-800 text-[10px] font-medium"
                  role="group"
                  aria-label="Modo de envio para WhatsApp"
                >
                  {(
                    [
                      {
                        id: 'VTR',
                        label: 'VTR',
                        hint: 'Enviar somente Viaturas',
                      },
                      {
                        id: 'EFETIVO',
                        label: 'Efetivo',
                        hint: 'Enviar somente Efetivo militar e brigadistas',
                      },
                      {
                        id: 'VTR_EFETIVO',
                        label: 'VTR/BM',
                        hint: 'Enviar viaturas acrescidas da linha Efetivo: X BM por unidade',
                      },
                    ] as const
                  ).map((op) => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => {
                        setModoWhatsAppRecurso(op.id);
                        setCopiadoWhatsAppVtr(false);
                      }}
                      className={`px-2 py-0.5 rounded transition cursor-pointer ${
                        modoWhatsAppRecurso === op.id
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-xs dark:shadow-none'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                      title={op.hint}
                    >
                      {op.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => handleCopiarWhatsAppRecursos(modoWhatsAppRecurso)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer shadow-sm active:scale-95 ${
                    copiadoWhatsAppVtr
                      ? 'bg-emerald-100 text-emerald-900 border-emerald-500 ring-1 ring-emerald-500/30 dark:bg-emerald-900/90 dark:text-emerald-200 dark:ring-emerald-500/40'
                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-950/70 dark:hover:bg-emerald-900/90 dark:text-emerald-400 dark:border-emerald-700/60'
                  }`}
                  title={
                    modoWhatsAppRecurso === 'VTR'
                      ? 'Copiar quantitativo de viaturas por BBM ou CIA IND BM para WhatsApp'
                      : modoWhatsAppRecurso === 'EFETIVO'
                      ? 'Copiar total de BM e brigadistas (D+E) por BBM ou CIA IND BM para WhatsApp'
                      : 'Copiar situação de viaturas com Efetivo: X BM por BBM ou CIA IND BM para WhatsApp'
                  }
                >
                  {copiadoWhatsAppVtr ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                      <span className="text-[11px] font-bold">Copiado!</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span className="text-[11px]">Enviar WhatsApp</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Feedback com confirmação e atalho direto para o WhatsApp (Viaturas / Efetivo / VTR+BM) */}
          {copiadoWhatsAppVtr && (
            <div className="mb-2 bg-emerald-50 border border-emerald-300 text-emerald-900 dark:bg-emerald-950/60 dark:border-emerald-800/80 dark:text-emerald-200 px-3 py-1.5 rounded-lg text-[11px] flex items-center justify-between animate-in fade-in">
              <span className="flex items-center gap-1.5 truncate">
                <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>
                  {modoWhatsAppRecurso === 'VTR'
                    ? 'Relatório de viaturas copiado! Cole no WhatsApp (Ctrl+V).'
                    : modoWhatsAppRecurso === 'EFETIVO'
                    ? 'Relatório de efetivo copiado! Cole no WhatsApp (Ctrl+V).'
                    : 'Relatório VTR / Efetivo copiado! Cole no WhatsApp (Ctrl+V).'}
                </span>
              </span>
              <a
                href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                  gerarTextoWhatsAppRecursos(modoWhatsAppRecurso, true)
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-800 hover:text-emerald-950 dark:text-emerald-300 dark:hover:text-white underline font-semibold flex items-center gap-1 ml-2 shrink-0"
                title="Abrir no aplicativo ou web do WhatsApp"
              >
                <span>Abrir WhatsApp</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          <div className="space-y-3 pt-1">
            {resumoRecursos && resumoRecursos.totalBase > 0 && (
              <>
                {/* Disponibilidade na Base CAD (D / E / I) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    {
                      sigla: 'D',
                      titulo: 'Disponíveis',
                      total: resumoRecursos.disponiveisTotal,
                      vtr: resumoRecursos.viaturasDisponiveis,
                      efetivo: resumoRecursos.efetivoDisponivel,
                      badgeClass:
                        'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/35 dark:text-emerald-300',
                      valorClass: 'text-emerald-600 dark:text-emerald-300',
                      extra:
                        resumoRecursos.disponiveisComRestricao > 0
                          ? `${resumoRecursos.disponiveisComRestricao} c/ restrição`
                          : undefined,
                    },
                    {
                      sigla: 'E',
                      titulo: 'Empenhados',
                      total: resumoRecursos.empenhadosTotal,
                      vtr: resumoRecursos.viaturasEmCampo,
                      efetivo: resumoRecursos.efetivoEmCampo,
                      badgeClass:
                        'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-500/15 dark:border-amber-500/35 dark:text-amber-300',
                      valorClass: 'text-amber-600 dark:text-amber-300',
                      extra:
                        resumoRecursos.empenhadosComRestricao > 0
                          ? `${resumoRecursos.empenhadosComRestricao} c/ restrição`
                          : undefined,
                    },
                    {
                      sigla: 'I',
                      titulo: 'Indisponíveis',
                      total: resumoRecursos.indisponiveisTotal,
                      vtr: resumoRecursos.viaturasIndisponiveis,
                      efetivo: resumoRecursos.efetivoIndisponivel,
                      badgeClass:
                        'bg-rose-50 border-rose-300 text-rose-700 dark:bg-rose-500/15 dark:border-rose-500/35 dark:text-rose-300',
                      valorClass: 'text-rose-600 dark:text-rose-300',
                      extra:
                        resumoRecursos.indisponiveisComRestricao > 0
                          ? `${resumoRecursos.indisponiveisComRestricao} c/ restrição`
                          : 'Baixados / inativos',
                    },
                  ].map((item) => {
                    const pct = Math.round((item.total / resumoRecursos.totalBase) * 100);
                    return (
                      <div
                        key={item.sigla}
                        className="bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800/70 rounded-lg p-2.5 flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between gap-1.5 mb-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`font-mono font-bold text-[10px] px-1.5 py-0.5 rounded border ${item.badgeClass}`}
                            >
                              {item.sigla}
                            </span>
                            <span className="text-[11px] text-slate-700 dark:text-slate-300 font-medium truncate">
                              {item.titulo}
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-500 tabular-nums shrink-0">
                            {pct}%
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between gap-2 tabular-nums">
                          <span className={`text-lg font-bold ${item.valorClass}`}>
                            {item.total.toLocaleString('pt-BR')}
                          </span>
                          <span
                            className="text-[10px] text-slate-600 dark:text-slate-400 truncate"
                            title={`Registros na base CAD: ${item.vtr} viaturas + ${item.efetivo} registros de efetivo (BM/BRIG)`}
                          >
                            {item.vtr} VTR · {item.efetivo} reg. efet.
                          </span>
                        </div>
                        {item.extra && (
                          <div className="mt-1 text-[10px] text-slate-500 truncate tabular-nums">
                            {item.extra}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Destaque: Efetivo Militar (VTR vs Recursos vs Indisponíveis) & Brigadistas */}
                <div className="bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80 rounded-lg p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      <Users className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                      Composição do Efetivo &amp; Brigadistas
                    </span>
                    <span
                      className="text-[10px] font-semibold text-cyan-700 dark:text-cyan-300 bg-cyan-50 dark:bg-cyan-500/10 border border-cyan-200 dark:border-cyan-500/30 px-1.5 py-0.5 rounded tabular-nums"
                      title="Total auditado de militares em serviço (integrantes de viaturas D/E + recursos BM D/E, sem duplicidade)"
                    >
                      Em serviço (D+E): {resumoRecursos.militaresEmServicoTotal.toLocaleString('pt-BR')} mil.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {/* 1. Militares integrantes de viaturas (D/E) */}
                    <div className="bg-white dark:bg-slate-900/85 border border-cyan-200/80 dark:border-cyan-500/25 rounded-lg p-2.5 flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-1.5 mb-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <UserCheck className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />
                          <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                            Integrantes de Viaturas
                          </span>
                        </div>
                        <span className="text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded border bg-cyan-50 border-cyan-200 text-cyan-700 dark:bg-cyan-500/15 dark:border-cyan-500/35 dark:text-cyan-300 shrink-0">
                          Em serviço
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="text-lg font-bold text-cyan-700 dark:text-cyan-300">
                          {resumoRecursos.militaresEmViaturaServico.toLocaleString('pt-BR')}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          militares em VTR
                        </span>
                      </div>
                      <div className="mt-1 text-[10px] text-slate-600 dark:text-slate-400 tabular-nums truncate">
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                          {resumoRecursos.militaresEmViaturaDisponiveis.toLocaleString('pt-BR')} disp.
                        </span>{' '}
                        ·{' '}
                        <span className="text-amber-700 dark:text-amber-300 font-medium">
                          {resumoRecursos.militaresEmViaturaEmCampo.toLocaleString('pt-BR')} emp.
                        </span>
                      </div>
                    </div>

                    {/* 2. Militares como recursos BM (D/E) */}
                    <div className="bg-white dark:bg-slate-900/85 border border-emerald-200/80 dark:border-emerald-500/25 rounded-lg p-2.5 flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-1.5 mb-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                            Militares como Recursos
                          </span>
                        </div>
                        <span className="text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded border bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/35 dark:text-emerald-300 shrink-0">
                          Em serviço
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="text-lg font-bold text-emerald-700 dark:text-emerald-300">
                          {resumoRecursos.militaresRecursoBmServico.toLocaleString('pt-BR')}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          em {(resumoRecursos.bmDisponiveis + resumoRecursos.bmEmCampo).toLocaleString('pt-BR')} reg. CAD
                        </span>
                      </div>
                      <div className="mt-1 text-[10px] text-slate-600 dark:text-slate-400 tabular-nums truncate">
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                          {resumoRecursos.militaresRecursoBmDisponiveis.toLocaleString('pt-BR')} disp.
                        </span>{' '}
                        ·{' '}
                        <span className="text-amber-700 dark:text-amber-300 font-medium">
                          {resumoRecursos.militaresRecursoBmEmCampo.toLocaleString('pt-BR')} emp.
                        </span>
                      </div>
                    </div>

                    {/* 3. Militares indisponíveis (I - fora de serviço) */}
                    <div className="bg-white dark:bg-slate-900/85 border border-rose-200/80 dark:border-rose-500/25 rounded-lg p-2.5 flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-1.5 mb-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <UserX className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                          <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                            Militares Indisponíveis
                          </span>
                        </div>
                        <span className="text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded border bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-500/15 dark:border-rose-500/35 dark:text-rose-300 shrink-0">
                          Fora de serviço
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="text-lg font-bold text-rose-700 dark:text-rose-300">
                          {resumoRecursos.militaresIndisponiveisTotal.toLocaleString('pt-BR')}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          situação I
                        </span>
                      </div>
                      <div className="mt-1 text-[10px] text-slate-600 dark:text-slate-400 tabular-nums truncate">
                        {resumoRecursos.militaresIndisponiveisRecursoBm.toLocaleString('pt-BR')} mil. BM ·{' '}
                        {resumoRecursos.militaresIndisponiveisEmViatura.toLocaleString('pt-BR')} em VTR indisp.
                      </div>
                    </div>

                    {/* 4. Brigadistas (BRIG) */}
                    <div className="bg-white dark:bg-slate-900/85 border border-amber-200/80 dark:border-amber-500/25 rounded-lg p-2.5 flex flex-col justify-between">
                      <div className="flex items-center justify-between gap-1.5 mb-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <HardHat className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                            Brigadistas
                          </span>
                        </div>
                        <span className="text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded border bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-500/15 dark:border-amber-500/35 dark:text-amber-300 shrink-0">
                          BRIG / Apoio
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="text-lg font-bold text-amber-700 dark:text-amber-300">
                          {resumoRecursos.brigadistasTotal.toLocaleString('pt-BR')}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          recursos BRIG
                        </span>
                      </div>
                      <div className="mt-1 text-[10px] text-slate-600 dark:text-slate-400 tabular-nums truncate">
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                          {resumoRecursos.brigadistasDisponiveis.toLocaleString('pt-BR')} disp.
                        </span>{' '}
                        ·{' '}
                        <span className="text-amber-700 dark:text-amber-300 font-medium">
                          {resumoRecursos.brigadistasEmCampo.toLocaleString('pt-BR')} emp.
                        </span>{' '}
                        ·{' '}
                        <span className="text-rose-700 dark:text-rose-400 font-medium">
                          {resumoRecursos.brigadistasIndisponiveis.toLocaleString('pt-BR')} indisp.
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Barra e Painel de Auditoria: Registros CAD BM × Militares Individuais */}
                  {(() => {
                    const regBmAtivos = resumoRecursos.bmDisponiveis + resumoRecursos.bmEmCampo;
                    const difEquipesIndisp = resumoRecursos.equipesMultiMilitares
                      .filter((eq) => eq.situacao === 'I')
                      .reduce((acc, eq) => acc + eq.diferencaRegistros, 0);
                    const difEquipesServico = resumoRecursos.equipesMultiMilitares
                      .filter((eq) => eq.situacao !== 'I')
                      .reduce((acc, eq) => acc + eq.diferencaRegistros, 0);

                    return (
                      <div className="border-t border-slate-200/80 dark:border-slate-800/80 pt-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 tabular-nums min-w-0">
                            <ClipboardCheck className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                            <span className="truncate">
                              <strong className="text-slate-700 dark:text-slate-300">Auditoria BM:</strong>{' '}
                              D/E {regBmAtivos} reg. →{' '}
                              <strong className="text-slate-800 dark:text-slate-200">
                                {resumoRecursos.militaresRecursoBmServico} mil.
                              </strong>{' '}
                              · I {resumoRecursos.bmIndisponiveis} reg. →{' '}
                              <strong className="text-slate-800 dark:text-slate-200">
                                {resumoRecursos.militaresIndisponiveisRecursoBm} mil.
                              </strong>
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => setMostrarAuditoriaEfetivo((prev) => !prev)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium transition cursor-pointer shrink-0 tabular-nums"
                            title="Exibir conciliação completa entre registros de recurso BM no CAD e militares individuais (equipes multi-integrantes e deduplicação)"
                          >
                            <span>
                              {resumoRecursos.equipesMultiMilitares.length > 0
                                ? `${resumoRecursos.equipesMultiMilitares.length} equipes c/ +1 mil.`
                                : 'Auditar contagem'}
                            </span>
                            {mostrarAuditoriaEfetivo ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                        </div>

                        {mostrarAuditoriaEfetivo && (
                          <div className="mt-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 space-y-2 text-[10px]">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 tabular-nums">
                              <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 rounded p-2">
                                <div className="font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                                  Conciliação Indisponíveis (I)
                                </div>
                                <div className="text-slate-600 dark:text-slate-400">
                                  {resumoRecursos.bmIndisponiveis} reg. BM{' '}
                                  {difEquipesIndisp >= 0 ? `+ ${difEquipesIndisp}` : difEquipesIndisp} de equipes{' '}
                                  {resumoRecursos.bmSobreposicaoServicoIndisp > 0
                                    ? `- ${resumoRecursos.bmSobreposicaoServicoIndisp} ativos D/E `
                                    : ''}
                                  {resumoRecursos.bmDuplicadosIndisp > 0
                                    ? `- ${resumoRecursos.bmDuplicadosIndisp} dupl. `
                                    : ''}
                                  ={' '}
                                  <strong className="text-rose-700 dark:text-rose-300">
                                    {resumoRecursos.militaresIndisponiveisRecursoBm} mil. BM
                                  </strong>
                                </div>
                                <div className="text-slate-500 mt-0.5">
                                  + {resumoRecursos.militaresIndisponiveisEmViatura} em VTR indisp. ={' '}
                                  <strong>{resumoRecursos.militaresIndisponiveisTotal} mil. indisp.</strong>
                                </div>
                              </div>

                              <div className="bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 rounded p-2">
                                <div className="font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                                  Conciliação Em Serviço (D/E)
                                </div>
                                <div className="text-slate-600 dark:text-slate-400">
                                  {regBmAtivos} reg. BM{' '}
                                  {difEquipesServico >= 0 ? `+ ${difEquipesServico}` : difEquipesServico} de equipes{' '}
                                  {resumoRecursos.bmDuplicadosServico > 0
                                    ? `- ${resumoRecursos.bmDuplicadosServico} dupl. `
                                    : ''}
                                  ={' '}
                                  <strong className="text-emerald-700 dark:text-emerald-300">
                                    {resumoRecursos.militaresRecursoBmServico} mil. BM
                                  </strong>
                                </div>
                                <div className="text-slate-500 mt-0.5">
                                  + {resumoRecursos.militaresEmViaturaServico} em VTR D/E ={' '}
                                  <strong>{resumoRecursos.militaresEmServicoTotal} mil. em serviço</strong>
                                </div>
                              </div>
                            </div>

                            {resumoRecursos.equipesMultiMilitares.length > 0 ? (
                              <div className="space-y-1">
                                <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                                  Registros BM com equipe multi-integrante (ou ≠ 1 militar):
                                </div>
                                <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200/80 dark:border-slate-800 rounded">
                                  {resumoRecursos.equipesMultiMilitares.map((eq) => (
                                    <div
                                      key={eq.id}
                                      className="px-2 py-1.5 flex flex-wrap items-center justify-between gap-1.5 bg-white dark:bg-slate-900/60 tabular-nums"
                                    >
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span
                                          className={`font-mono font-bold text-[9px] px-1 py-0.5 rounded border shrink-0 ${
                                            eq.situacao === 'I'
                                              ? 'bg-rose-50 border-rose-300 text-rose-700 dark:bg-rose-500/15 dark:border-rose-500/35 dark:text-rose-300'
                                              : eq.situacao === 'E'
                                              ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-500/15 dark:border-amber-500/35 dark:text-amber-300'
                                              : 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-500/15 dark:border-emerald-500/35 dark:text-emerald-300'
                                          }`}
                                        >
                                          {eq.situacao}
                                        </span>
                                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                          {eq.prefixo}
                                        </span>
                                        <span className="text-slate-500 truncate">
                                          · {eq.unidade}
                                          {eq.motivoIndisponibilidade ? ` · ${eq.motivoIndisponibilidade}` : ''}
                                        </span>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                                          {eq.qtdMilitares} mil. (
                                          {eq.diferencaRegistros >= 0
                                            ? `+${eq.diferencaRegistros}`
                                            : eq.diferencaRegistros}
                                          )
                                        </span>
                                        {eq.codigosMilitares.length > 0 && (
                                          <span
                                            className="font-mono text-[9px] text-slate-500 dark:text-slate-400 max-w-[200px] truncate"
                                            title={eq.codigosMilitares.join(', ')}
                                          >
                                            [{eq.codigosMilitares.join(', ')}]
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <p className="text-slate-500">
                                Todos os registros BM possuem exatamente 1 militar vinculado neste filtro.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Desativados, Restrições e Expiração */}
                {(resumoRecursos.comRestricaoTotal > 0 ||
                  resumoRecursos.comExpiracaoTotal > 0 ||
                  resumoRecursos.motivosIndisponibilidade.length > 0) && (() => {
                  const isVtrTab = abaDesativados === 'VTR';
                  const totalEfetivoMilIndisp =
                    resumoRecursos.militaresIndisponiveisRecursoBm +
                    resumoRecursos.brigadistasIndisponiveis;
                  const motivosFiltrados = resumoRecursos.motivosIndisponibilidade
                    .map((m) => ({
                      ...m,
                      qtdCategoria: isVtrTab ? m.viaturas : m.bmMilitares + m.brigadistas,
                    }))
                    .filter((m) => m.qtdCategoria > 0)
                    .sort((a, b) => b.qtdCategoria - a.qtdCategoria);

                  const totalIndispCategoria = isVtrTab
                    ? resumoRecursos.viaturasIndisponiveis
                    : totalEfetivoMilIndisp;
                  const restricaoCategoria = isVtrTab
                    ? resumoRecursos.viaturasComRestricao
                    : resumoRecursos.efetivoComRestricao;
                  const expiracaoCategoria = isVtrTab
                    ? resumoRecursos.viaturasComExpiracao
                    : resumoRecursos.efetivoComExpiracao;

                  return (
                    <div className="bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80 rounded-lg p-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                          <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                          Desativados & Restrições de Empenho
                        </span>

                        <div className="flex items-center bg-slate-200/70 dark:bg-slate-900 p-0.5 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] font-medium">
                          <button
                            type="button"
                            onClick={() => setAbaDesativados('VTR')}
                            className={`px-2.5 py-0.5 rounded transition flex items-center gap-1 cursor-pointer ${
                              isVtrTab
                                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-xs dark:shadow-none'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            <Truck className="w-3 h-3" />
                            VTR ({resumoRecursos.viaturasIndisponiveis})
                          </button>
                          <button
                            type="button"
                            onClick={() => setAbaDesativados('BM')}
                            className={`px-2.5 py-0.5 rounded transition flex items-center gap-1 cursor-pointer ${
                              !isVtrTab
                                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-xs dark:shadow-none'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            <Users className="w-3 h-3" />
                            BM ({totalEfetivoMilIndisp})
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-600 dark:text-slate-400 tabular-nums">
                        <span className="bg-rose-50 border border-rose-300 text-rose-800 dark:bg-rose-950/50 dark:border-rose-800/60 dark:text-rose-300 px-1.5 py-0.5 rounded">
                          {totalIndispCategoria} {isVtrTab ? 'VTR' : 'efetivo'} indisponíveis
                          {!isVtrTab && resumoRecursos.brigadistasIndisponiveis > 0
                            ? ` (${resumoRecursos.militaresIndisponiveisRecursoBm} BM + ${resumoRecursos.brigadistasIndisponiveis} brig.)`
                            : ''}
                        </span>
                        {restricaoCategoria > 0 && (
                          <span className="bg-amber-50 border border-amber-300 text-amber-800 dark:bg-amber-950/50 dark:border-amber-800/60 dark:text-amber-300 px-1.5 py-0.5 rounded">
                            {restricaoCategoria} c/ restrição
                          </span>
                        )}
                        {expiracaoCategoria > 0 && (
                          <span className="bg-white border border-slate-300 text-slate-700 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded">
                            {expiracaoCategoria} c/ expiração
                          </span>
                        )}
                      </div>

                      {motivosFiltrados.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {motivosFiltrados.map((m) => {
                            const label = formatarDescricaoMotivoIndisponibilidade(
                              m.codigo,
                              m.descricao
                            );
                            const detalheEfetivo =
                              !isVtrTab
                                ? m.brigadistas > 0
                                  ? ` (${m.bmMilitares} BM + ${m.brigadistas} Brigadistas)`
                                  : m.bmMilitares !== m.bm
                                  ? ` (${m.bmMilitares} mil. em ${m.bm} reg. CAD)`
                                  : ''
                                : '';
                            return (
                              <span
                                key={`${abaDesativados}-${m.codigo}-${m.descricao}`}
                                className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[10px] text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded tabular-nums"
                                title={`Código #${m.codigo} (${m.descricao}): ${m.qtdCategoria} ${
                                  isVtrTab ? 'viaturas' : 'militares/efetivo'
                                }${detalheEfetivo}`}
                              >
                                <span className="text-rose-700 dark:text-rose-300 font-medium">{label}</span>
                                <strong className="text-slate-900 dark:text-white">{m.qtdCategoria}</strong>
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-[10px] text-slate-500">
                          {isVtrTab
                            ? 'Nenhuma viatura indisponível no filtro atual.'
                            : 'Nenhum BM / efetivo indisponível no filtro atual.'}
                        </p>
                      )}

                      {restricaoCategoria > 0 && (
                        <p className="text-[10px] text-slate-500 leading-tight">
                          Motivos de indisponibilidade convertidos pelo catálogo CAD; códigos de restrição de empenho seguem numéricos na API.
                        </p>
                      )}
                    </div>
                  );
                })()}
              </>
            )}

            {/* Estágio dos Empenhos em Campo */}
            <div className="space-y-1.5">
              {resumoRecursos && resumoRecursos.totalBase > 0 && (
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Estágio dos Empenhos nas Chamadas
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {distribuicaoEmpenho.length === 0 ? (
                  <div className="col-span-3 text-center py-4 text-xs text-slate-500">
                    Nenhum recurso empenhado nas ocorrências filtradas.
                  </div>
                ) : (
                  distribuicaoEmpenho.map((item, idx) => {
                    const pct = Math.round((item.total / totalRecursos) * 100);
                    const siglaUpper = item.sigla?.toUpperCase();
                    const cor = CORES_SITUACAO_EMPENHO[siglaUpper as any] || {
                      bg: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300',
                    };
                    const desc =
                      DICIONARIO_SIGLAS.empenho_situacao[siglaUpper as any] || item.descricao;

                    return (
                      <div
                        key={idx}
                        className="bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800/70 rounded-lg p-2 flex flex-col justify-between hover:border-slate-300 dark:hover:border-slate-700 transition"
                      >
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span
                            className={`font-mono font-bold text-[10px] px-1.5 py-0.5 rounded border ${cor.bg}`}
                          >
                            {siglaUpper}
                          </span>
                          <span className="text-[11px] text-slate-700 dark:text-slate-300 font-medium truncate capitalize">
                            {desc}
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between mt-0.5 tabular-nums">
                          <span className="text-base font-bold text-amber-600 dark:text-amber-300">{item.total}</span>
                          <span className="text-[10px] text-slate-500">{pct}%</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800/60 mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
          <span>
            {resumoRecursos && resumoRecursos.totalBase > 0
              ? 'Base CAD / Empenhos em campo'
              : 'Recursos empenhados'}
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-slate-700 dark:text-slate-300 tabular-nums">
              {resumoRecursos && resumoRecursos.totalBase > 0 ? (
                <>
                  Base: <strong>{resumoRecursos.totalBase.toLocaleString('pt-BR')}</strong> · Empenho:{' '}
                  <strong>{chamadas.reduce((acc, c) => acc + c.recursos.length, 0)}</strong>
                </>
              ) : (
                <>
                  Total: <strong>{chamadas.reduce((acc, c) => acc + c.recursos.length, 0)}</strong>
                </>
              )}
            </span>
            {recursos.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const dataHoraStr = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
                  exportarRecursosParaCSV(
                    recursos,
                    chamadasTodas || chamadas,
                    `cbmmg_cad_recursos_${dataHoraStr}.csv`
                  );
                }}
                className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/70 dark:hover:bg-emerald-900/90 dark:text-emerald-300 dark:border-emerald-700/60 rounded-md text-[11px] font-semibold transition cursor-pointer"
                title={`Exportar CSV completo de ${recursos.length.toLocaleString('pt-BR')} viaturas e recursos conforme filtros`}
              >
                <FileSpreadsheet className="w-3 h-3" />
                <span>Exportar CSV ({recursos.length.toLocaleString('pt-BR')})</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
