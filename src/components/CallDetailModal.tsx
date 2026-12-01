import React, { useState } from 'react';
import { ChamadaAtiva } from '../types/cbm';
import {
  CORES_SITUACAO_ATENDIMENTO,
  CORES_SITUACAO_EMPENHO,
  DICIONARIO_SIGLAS,
} from '../data/catalogoAuxiliares';
import { classificarCategoriaRecursoEmpenho } from '../services/cbmStorage';
import {
  X,
  MapPin,
  Clock,
  Truck,
  Shield,
  Radio,
  ExternalLink,
  Copy,
  Check,
  AlertTriangle,
  Users,
  CloudRain,
} from 'lucide-react';

interface CallDetailModalProps {
  chamada: ChamadaAtiva | null;
  onClose: () => void;
}

export const CallDetailModal: React.FC<CallDetailModalProps> = ({ chamada, onClose }) => {
  const [copiado, setCopiado] = useState(false);
  if (!chamada) return null;

  const corObj = CORES_SITUACAO_ATENDIMENTO[chamada.codigoSituacaoAtendimentoChamada] || {
    hex: '#ef4444',
    bg: 'bg-red-50 text-red-700 border-red-300 dark:bg-red-500/20 dark:text-red-300 dark:border-red-500/40',
  };
  const sitTexto =
    DICIONARIO_SIGLAS.chamada_atendimento_situacao[chamada.codigoSituacaoAtendimentoChamada] ||
    chamada.codigoSituacaoAtendimentoChamada;
  const sitChamadaTexto =
    DICIONARIO_SIGLAS.SituacaoChamada[chamada.codigoSituacaoChamada] ||
    chamada.codigoSituacaoChamada;
  const origemTexto =
    DICIONARIO_SIGLAS.origem_acionamento[chamada.codigoOrigemChamada] ||
    chamada.codigoOrigemChamada;

  const copiarDados = () => {
    const extTexto =
      chamada.recursosExternos && chamada.recursosExternos.length > 0
        ? `\nOutras Instituições: ${chamada.recursosExternos
            .map((r) => `${r.prefixo} [${r.codigoSituacaoEmpenhoRecurso || 'ED'}]`)
            .join(', ')}`
        : '';
    const texto = `CBMMG CAD - Ocorrência: ${chamada.numeroOcorrencia}
Natureza: ${chamada.descricaoNatureza}
Status: ${sitTexto}
Endereço: ${chamada.endereco.logradouro || ''}, ${chamada.endereco.bairro || ''} - ${chamada.endereco.municipio}/MG
Unidade: ${chamada.cob} • ${chamada.bbm}${chamada.ciaInd ? ` • ${chamada.ciaInd}` : ''}${chamada.subunidade ? ` • ${chamada.subunidade}` : ''}${
      (chamada.semAreaDefinida || chamada.cob === 'CEB') && chamada.areaCob
        ? `\nÁrea Territorial: ${chamada.areaCob} • ${chamada.areaBbm}${chamada.areaCiaInd ? ` • ${chamada.areaCiaInd}` : ''}`
        : ''
    }
Recursos CBMMG: ${chamada.recursos.map((r) => r.prefixo).join(', ') || 'Nenhum'}${extTexto}`;
    navigator.clipboard.writeText(texto);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-[10050] flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 dark:bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="bg-slate-50 dark:bg-slate-950 p-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 p-0.5 flex items-center justify-center shrink-0">
              <img
                src={`${import.meta.env.BASE_URL}assets/aistudio/LogoCorpoDeBombeiros_57dfdd49.png`}
                alt="CBMMG"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-base font-black text-slate-900 dark:text-white">
                  {chamada.numeroOcorrencia}
                </span>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                  {chamada.idChamada}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Abertura: {new Date(chamada.dataHoraAbertura).toLocaleString('pt-BR')} (
                {chamada.tempoDecorridoMinutos || 0} min atrás)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={copiarDados}
              title={copiado ? 'Copiado!' : 'Copiar dados da chamada'}
              className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 transition flex items-center gap-1 cursor-pointer"
            >
              {copiado ? (
                <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-xs">
                  <Check className="w-4 h-4" />
                  <span>Copiado</span>
                </span>
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs font-sans">
          {/* Status Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold border flex items-center gap-1.5 ${corObj.bg}`}
              title="Situação atual do atendimento"
            >
              <span className="font-mono font-black">{chamada.codigoSituacaoAtendimentoChamada}</span>
              <span>•</span>
              <span className="capitalize">{sitTexto}</span>
            </span>

            <span className="px-3 py-1 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
              Chamada {sitChamadaTexto}
            </span>

            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-red-50 text-red-700 border border-red-300 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800/60 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3 text-red-600 dark:text-red-400" />
              Prioridade {chamada.prioridade}
            </span>

            <span className="px-3 py-1 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-300 dark:border-slate-700 flex items-center gap-1">
              <Radio className="w-3 h-3 text-amber-600 dark:text-amber-400" />
              {origemTexto}
            </span>

            {chamada.relacaoChuva && (
              <span
                className={`px-3 py-1 rounded-full text-xs font-semibold border flex items-center gap-1.5 ${
                  chamada.relacaoChuva === 'direta'
                    ? 'bg-cyan-50 text-cyan-800 border-cyan-300 dark:bg-cyan-950/70 dark:text-cyan-300 dark:border-cyan-700/60'
                    : 'bg-sky-50 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60'
                }`}
                title="Classificação operacional de eventos hidrológicos, vendavais e riscos pós-chuva"
              >
                <CloudRain className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {chamada.motivoChuva ||
                    (chamada.relacaoChuva === 'direta'
                      ? 'Chuva / Temporal (Direta)'
                      : 'Consequência / Risco Pós-Chuva')}
                </span>
              </span>
            )}
          </div>

          {/* Natureza Card */}
          <div className="bg-slate-50 dark:bg-slate-950/80 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Natureza da Ocorrência
            </span>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{chamada.descricaoNatureza}</div>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-slate-500 dark:text-slate-400">
              <span className="bg-amber-50 dark:bg-slate-800 border border-amber-200 dark:border-transparent px-2 py-0.5 rounded font-mono text-[11px] text-amber-800 dark:text-amber-300 font-bold">
                Código CAD: {chamada.codigoNatureza || 'S0101'}
                {chamada.idNatureza ? ` (ID CAD: ${chamada.idNatureza})` : ''}
              </span>
              <span>•</span>
              <span className="text-slate-700 dark:text-slate-300">{chamada.grupoNatureza}</span>
              {chamada.categoriaNatureza && (
                <>
                  <span>•</span>
                  <span className="text-[10px] text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50 px-2 py-0.5 rounded border border-red-200 dark:border-red-900/50">
                    {chamada.categoriaNatureza}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Localização Card */}
          <div className="bg-slate-50 dark:bg-slate-950/80 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-red-600 dark:text-red-500" />
                Localização do Incidente
              </span>
              {chamada.latitude && chamada.longitude && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${chamada.latitude},${chamada.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 flex items-center gap-1 font-semibold"
                >
                  <span>Abrir no Google Maps</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            <div className="text-slate-800 dark:text-slate-200">
              <strong>
                {chamada.endereco.logradouro || 'Logradouro não informado'}
                {chamada.endereco.numero ? `, ${chamada.endereco.numero}` : ''}
              </strong>
              {chamada.endereco.bairro && ` - Bairro ${chamada.endereco.bairro}`}
            </div>
            <div className="text-slate-600 dark:text-slate-400">
              Município: <strong>{chamada.endereco.municipio}</strong> - {chamada.endereco.uf}
              {chamada.endereco.referencia && ` (Ref: ${chamada.endereco.referencia})`}
            </div>

            {chamada.latitude !== null && (
              <div className="text-[11px] font-mono text-slate-500 pt-1 border-t border-slate-200 dark:border-slate-800">
                Coordenadas: Lat {chamada.latitude.toFixed(5)}, Long {chamada.longitude?.toFixed(5)}
              </div>
            )}
          </div>

          {/* Unidade Responsável */}
          <div className="bg-slate-50 dark:bg-slate-950/80 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              Enquadramento Militar CBMMG
            </span>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-200">
              {chamada.cob} • {chamada.bbm}
              {chamada.ciaInd ? ` • ${chamada.ciaInd}` : ''}
              {chamada.subunidade ? ` • ${chamada.subunidade}` : ''}
            </div>
            <div className="text-slate-600 dark:text-slate-400 text-[11px]">{chamada.nomeUnidade}</div>
            {(chamada.semAreaDefinida || chamada.cob === 'CEB') && chamada.areaCob && (
              <div className="text-[11px] text-cyan-700 dark:text-cyan-300 pt-1 border-t border-slate-200 dark:border-slate-800/80">
                Unidade especializada sem área fixa • Atuação na área territorial:{' '}
                <strong>
                  {chamada.areaCob} • {chamada.areaBbm}
                  {chamada.areaCiaInd ? ` • ${chamada.areaCiaInd}` : ''}
                </strong>
              </div>
            )}
            {chamada.unidadesApoio && chamada.unidadesApoio.length > 0 && (
              <div className="text-[11px] text-amber-700 dark:text-amber-300 pt-1">
                Apoio empenhado:{' '}
                <strong>
                  {chamada.unidadesApoio
                    .map((ap) => `${ap.cob} • ${ap.bbm}${ap.subunidade ? ` (${ap.subunidade})` : ap.ciaInd ? ` (${ap.ciaInd})` : ''}`)
                    .join(' | ')}
                </strong>
              </div>
            )}
          </div>

          {/* Recursos Empenhados */}
          <div className="bg-slate-50 dark:bg-slate-950/80 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
            {(() => {
              const recursosAtivosSemTr = chamada.recursos.filter(
                (r) => (r.codigoSituacaoEmpenhoRecurso || '').toUpperCase() !== 'TR'
              );
              const viaturasAtivasQtd = recursosAtivosSemTr.filter(
                (r) => classificarCategoriaRecursoEmpenho(r) === 'VTR'
              ).length;
              const bombeirosSemVtrQtd = recursosAtivosSemTr.filter(
                (r) => classificarCategoriaRecursoEmpenho(r) === 'BM'
              ).length;
              const brigEquipesQtd = recursosAtivosSemTr.filter(
                (r) => classificarCategoriaRecursoEmpenho(r) === 'BRIG'
              ).length;
              const externosAtivosQtd = (chamada.recursosExternos || []).filter(
                (r) => (r.codigoSituacaoEmpenhoRecurso || '').toUpperCase() !== 'TR'
              ).length;
              return (
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-500" />
                    Viaturas e Recursos Operacionais ({chamada.recursos.length})
                  </span>
                  <span className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1">
                    <Users className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                    {recursosAtivosSemTr.length} recursos CBMMG ({viaturasAtivasQtd} viaturas
                    {bombeirosSemVtrQtd > 0 ? `, ${bombeirosSemVtrQtd} BM a pé` : ''}
                    {brigEquipesQtd > 0 ? `, ${brigEquipesQtd} brig./equipe` : ''}
                    {externosAtivosQtd > 0 ? ` + ${externosAtivosQtd} outra(s) inst.` : ''})
                  </span>
                </div>
              );
            })()}

            {chamada.recursos.length === 0 ? (
              <p className="text-slate-500 italic py-2">
                Nenhum recurso CBMMG empenhado no momento.
                {chamada.recursosExternos && chamada.recursosExternos.length > 0
                  ? ' Há viatura(s) de outra instituição vinculada(s) abaixo.'
                  : ' Ocorrência aguardando disponibilidade de guarnição.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {chamada.recursos.map((r, i) => {
                  const cat = classificarCategoriaRecursoEmpenho(r);
                  const isBm = cat === 'BM';
                  const isBrig = cat === 'BRIG';
                  const isInd = cat === 'IND';
                  return (
                    <div
                      key={i}
                      className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`font-mono font-bold text-xs ${
                              isBm
                                ? 'text-blue-700 dark:text-blue-400'
                                : isBrig
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : isInd
                                ? 'text-slate-500 dark:text-slate-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {r.prefixo}
                          </span>
                          {isBm && (
                            <span
                              className="text-[9px] font-semibold bg-blue-50 text-blue-700 border border-blue-300 dark:bg-blue-950/80 dark:text-blue-300 dark:border-blue-700/50 px-1 py-0.2 rounded"
                              title="Bombeiro empenhado sem viatura (máscara BM0000000)"
                            >
                              BM sem Viatura
                            </span>
                          )}
                          {isBrig && (
                            <span
                              className="text-[9px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-700/50 px-1 py-0.2 rounded"
                              title="Brigadista / Equipe / Posto sem meio material vinculado"
                            >
                              Brig./Equipe
                            </span>
                          )}
                          {isInd && (
                            <span
                              className="text-[9px] font-semibold bg-slate-100 text-slate-600 border border-slate-300 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700 px-1 py-0.2 rounded"
                              title="Registro histórico de empenho terminado (TR) sem prefixo informado pela API CAD"
                            >
                              Sem prefixo CAD
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-700 dark:text-slate-300 font-medium">
                          {isBm
                            ? 'Bombeiro militar a pé / sem viatura'
                            : isBrig
                            ? r.tipo || 'Brigadista / Equipe / Posto'
                            : isInd
                            ? r.tipo || 'Registro CAD sem prefixo (TR)'
                            : r.tipo || 'Viatura Operacional'}
                          {r.placaMeioMaterial ? ` • ${r.placaMeioMaterial}` : ''}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {r.unidadeNome || 'CBMMG'}
                        </div>
                      </div>
                    {(() => {
                      const codEmp = (r.codigoSituacaoEmpenhoRecurso || 'NL').toUpperCase();
                      const descEmp = DICIONARIO_SIGLAS.empenho_situacao[codEmp] || codEmp;
                      const corEmp = CORES_SITUACAO_EMPENHO[codEmp] || {
                        bg: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
                        dot: 'bg-slate-500 dark:bg-slate-400',
                      };
                      return (
                        <div className="flex flex-col items-end">
                          <span
                            title={`Situação do recurso: ${descEmp}`}
                            className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded-full border flex items-center gap-1.5 shadow-sm ${corEmp.bg}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${corEmp.dot}`} />
                            <strong>{codEmp}</strong> • {descEmp}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
            )}

            {chamada.recursosExternos && chamada.recursosExternos.length > 0 && (
              <div className="pt-2.5 mt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 uppercase tracking-wider flex items-center gap-1">
                    <Shield className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    Viaturas de Outras Instituições ({chamada.recursosExternos.length})
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    Integração SIDS / CAD (não contabilizadas na frota CBMMG)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {chamada.recursosExternos.map((r, i) => {
                    const codEmp = (r.codigoSituacaoEmpenhoRecurso || 'ED').toUpperCase();
                    const descEmp = DICIONARIO_SIGLAS.empenho_situacao[codEmp] || codEmp;
                    const corEmp = CORES_SITUACAO_EMPENHO[codEmp] || {
                      bg: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
                      dot: 'bg-slate-500 dark:bg-slate-400',
                    };
                    return (
                      <div
                        key={`ext-${i}`}
                        className="bg-indigo-50/70 dark:bg-indigo-950/25 p-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800/50 flex items-start justify-between gap-2"
                      >
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-bold text-xs text-indigo-800 dark:text-indigo-300">
                              {r.prefixo}
                            </span>
                            <span className="text-[9px] font-semibold bg-indigo-100 text-indigo-800 border border-indigo-300 dark:bg-indigo-900/70 dark:text-indigo-200 dark:border-indigo-700/60 px-1 py-0.2 rounded">
                              {r.orgaoSigla || 'Outra Inst.'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-700 dark:text-slate-300 font-medium">
                            {r.tipo || 'Viatura de Outra Instituição'}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {r.unidadeNome || 'Órgão Integrado SIDS'}
                          </div>
                        </div>
                        <div className="flex flex-col items-end">
                          <span
                            title={`Situação do recurso: ${descEmp}`}
                            className={`text-[10px] font-mono font-medium px-2 py-0.5 rounded-full border flex items-center gap-1.5 shadow-sm ${corEmp.bg}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${corEmp.dot}`} />
                            <strong>{codEmp}</strong> • {descEmp}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Histórico & Observações */}
          {chamada.historicoObservacoes && chamada.historicoObservacoes.length > 0 && (
            <div className="bg-slate-50 dark:bg-slate-950/80 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                Despacho e Histórico Operacional
              </span>
              <div className="space-y-1 pl-1">
                {chamada.historicoObservacoes.map((obs, idx) => (
                  <div key={idx} className="text-slate-700 dark:text-slate-300 text-[11px] flex items-start gap-1.5">
                    <span className="text-red-600 dark:text-red-500 font-bold">•</span>
                    <span>{obs}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Órgãos de Apoio */}
          {chamada.orgaoApoio && (
            <div className="text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/40 p-2 rounded-lg border border-slate-200 dark:border-slate-800">
              <strong className="text-slate-800 dark:text-slate-300">Órgãos de Apoio empenhados:</strong>{' '}
              {chamada.orgaoApoio}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end">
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
