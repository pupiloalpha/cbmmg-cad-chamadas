import {
  CATALOGO_NATUREZAS_CBMMG,
  DICIONARIO_SIGLAS,
  UNIDADES_SERVICO_CBMMG,
  GRUPOS_NATUREZAS_CBMMG,
  normalizarCodigoMotivoIndisponibilidade,
  normalizarCodigoMotivoRestricao,
  obterDescricaoMotivoIndisponibilidade,
  obterDescricaoMotivoRestricao,
  obterDescricaoSubclasseViatura,
} from '../data/catalogoAuxiliares';
import { MOCK_CHAMADAS_INICIAIS } from '../data/mockChamadas';
import {
  CategoriaRecursoBase,
  ChamadaAtiva,
  CodigoOrigemChamada,
  CodigoSituacaoAtendimento,
  CodigoSituacaoChamada,
  CodigoSituacaoEmpenho,
  EquipeMultiMilitarAudit,
  FiltrosOperacionais,
  KpiOperacional,
  MotivoRecursoResumo,
  MotivoRestricaoResumo,
  RecursoCadAtivo,
  RecursoComponenteBase,
  RecursoEmpenhoBase,
  RecursoEmpenhado,
  ResumoRecursosBase,
  SituacaoRecursoBase,
} from '../types/cbm';
import { isViaturaFaltaDeEfetivo } from './frotaSheetService';
import {
  idbDelete,
  idbGet,
  idbSet,
  safeLocalStorageRemove,
  safeLocalStorageSet,
} from './idbCache';

const STORAGE_KEY_CHAMADAS = 'cbmmg_cad_chamadas_v1';
const STORAGE_KEY_RECURSOS = 'cbmmg_cad_recursos_v1';
const STORAGE_KEY_ULTIMA_SYNC = 'cbmmg_cad_ultima_sync';
const STORAGE_KEY_REFERENCIA_DADOS = 'cbmmg_cad_referencia_dados_ms';
const STORAGE_KEY_CATALOGOS = 'cbmmg_cad_catalogos_v1';
const STORAGE_KEY_CATALOGOS_TS = 'cbmmg_cad_catalogos_ts';
const STORAGE_KEY_NATUREZAS = 'cbmmg_cad_naturezas_v1';
const STORAGE_KEY_NATUREZAS_TS = 'cbmmg_cad_naturezas_ts';
const STORAGE_KEY_UNIDADES = 'cbmmg_cad_unidades_v1';
const STORAGE_KEY_UNIDADES_TS = 'cbmmg_cad_unidades_ts';
const STORAGE_KEY_VERSAO_ATIVOS = 'cbmmg_cad_ativos_versao';

// Expiração automática de dados operacionais em cache no navegador (12 horas)
const CACHE_OPERACIONAL_TTL_MS = 12 * 3600 * 1000;
// Expiração das tabelas auxiliares (6 horas conforme Manual CBMMG)
const CACHE_AUX_TTL_MS = 6 * 3600 * 1000;

// Regras de Ouro do Manual CAD CBMMG
const INTERVALO_MINIMO_LEITURA_MS = 30 * 1000; // Regra 3: Mínimo 30 segundos (evita HTTP 429)

let ultimoAcessoAtivosMs = 0;

// ==========================================
// ESTRUTURA OFICIAL CAD (GET /dados-auxiliares/naturezas)
// ==========================================

export interface NaturezaCadOficial {
  id: number;
  codigo: string;
  descricao: string;
  codigoPrioridade?: string;
  codigoTipoServico?: string;
  atividade?: boolean;
  emergencia?: boolean;
  permiteTentado?: boolean;
  dataHoraAtivacao?: number;
  dataHoraExpiracao?: number | null;
  codigosTiposServico?: string[];
}

const mapaNaturezasPorId = new Map<string, NaturezaCadOficial>();
const mapaNaturezasPorCodigo = new Map<string, NaturezaCadOficial>();
let tabelaNaturezasCarregada = false;

export function formatarCodigoNatureza(codigo: string): string {
  if (!codigo) return '';
  const clean = codigo.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (clean.length === 6 && /^[A-Z]\d{5}$/.test(clean)) {
    return `${clean.slice(0, 3)}.${clean.slice(3)}`;
  }
  return codigo.toUpperCase();
}

export function popularMapasNaturezas(lista: NaturezaCadOficial[]): void {
  if (!Array.isArray(lista) || lista.length === 0) return;
  for (const n of lista) {
    if (!n) continue;
    if (n.id !== undefined && n.id !== null) {
      mapaNaturezasPorId.set(String(n.id), n);
    }
    if (n.codigo) {
      const codNorm = n.codigo.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      mapaNaturezasPorCodigo.set(codNorm, n);
      mapaNaturezasPorCodigo.set(n.codigo.toUpperCase(), n);
    }
  }
  tabelaNaturezasCarregada = true;
}

export function obterNaturezaCadPorId(id: string | number): NaturezaCadOficial | undefined {
  if (!id) return undefined;
  return mapaNaturezasPorId.get(String(id));
}

export function obterNaturezaCadPorCodigo(codigo: string): NaturezaCadOficial | undefined {
  if (!codigo) return undefined;
  const clean = codigo.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return mapaNaturezasPorCodigo.get(clean) || mapaNaturezasPorCodigo.get(codigo.toUpperCase());
}

export function obterTotalNaturezasOficiaisCarregadas(): number {
  return mapaNaturezasPorId.size;
}

// ==========================================
// ESTRUTURA OFICIAL CAD (GET /dados-auxiliares/unidades-servico)
// ==========================================

export interface UnidadeServicoCadOficial {
  id: number;
  codigo: string;
  descricao: string;
  idOrgao?: number;
  operacional?: boolean;
  dataHoraAtivacao?: number;
  dataHoraExpiracao?: number | null;
}

const mapaUnidadesPorId = new Map<string, UnidadeServicoCadOficial>();
let tabelaUnidadesCarregada = false;

export function popularMapasUnidades(lista: UnidadeServicoCadOficial[]): void {
  if (!Array.isArray(lista) || lista.length === 0) return;
  for (const u of lista) {
    if (!u || u.id === undefined || u.id === null) continue;
    const isCbmmg =
      u.idOrgao === 2 ||
      String(u.idOrgao) === '2' ||
      (typeof u.codigo === 'string' && u.codigo.toUpperCase().startsWith('B'));
    if (isCbmmg) {
      mapaUnidadesPorId.set(String(u.id), u);
    }
  }
  if (mapaUnidadesPorId.size > 0) {
    tabelaUnidadesCarregada = true;
  }
}

export function obterUnidadeCadPorId(id?: string | number | null): UnidadeServicoCadOficial | undefined {
  if (id === undefined || id === null || id === '') return undefined;
  return mapaUnidadesPorId.get(String(id));
}

export function obterTotalUnidadesOficiaisCarregadas(): number {
  return mapaUnidadesPorId.size;
}

export function obterTodasNaturezasOficiais(): NaturezaCadOficial[] {
  const unicos = Array.from(new Set(mapaNaturezasPorId.values()));
  return unicos.sort((a, b) => a.codigo.localeCompare(b.codigo));
}

export function obterNaturezasBombeiroAtivas(): NaturezaCadOficial[] {
  const todas = obterTodasNaturezasOficiais();
  const filtradas = todas.filter((n) => {
    const naoExpirada = !n.dataHoraExpiracao;
    const servicos = n.codigosTiposServico;
    const isBombeiro = !Array.isArray(servicos) || servicos.length === 0 || servicos.includes('B');
    return naoExpirada && isBombeiro;
  });
  return filtradas.length > 0 ? filtradas : todas;
}

export function normalizarParaBusca(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

// Códigos CAD diretamente ligados a chuva, eventos hidrológicos, geológicos e tempestades
const CODIGOS_CHUVA_DIRETA = new Set([
  'R03002', // DESCARGAS ATMOSFERICAS (RAIOS)
  'R03003', // VENDAVAL
  'R03004', // CHUVAS INTENSAS
  'R03005', // GRANIZO
  'R03006', // QUEDAS/ROLAMENTOS/TOMBAMENTOS
  'R03007', // DESLIZAMENTOS/CORRIDAS DE MASSA
  'R03008', // INUNDACOES/ALAGAMENTOS/ENXURRADAS
  'S01006', // SALVAMENTO DE PESSOA EM INUNDACAO / ALAGAMENTO / ENXURRADA
  'S04005', // DESLIZAMENTO/SOTERRAMENTO/CORRIDA DE MASSA
  'P02005', // VISTORIA EM RISCO DE DESLIZAMENTO/CORRIDA DE MASSA
  'P02007', // VISTORIA EM RISCO DE INUNDACAO/ALAGAMENTO/ENXURRADA
  'V03023', // VITIMA DE SOTERRAMENTO/DESLIZAMENTO
  'Y40025', // MONITORAMENTO AEREO EM ENCHENTES
  'Y40026', // MONITORAMENTO AEREO EM DESMORONAMENTO / SOTERRAMENTO
  'Y40037', // MONITORAMENTO/ENCHENTE/INUNDACAO/ALAGAMENTO COM RPA
  'U31104', // COMUNICA VIA ALAGADA
  'E01254', // INUNDACAO
  'E01255', // PERIGO DE INUNDACAO
]);

// Códigos CAD frequentemente decorrentes de chuvas fortes (árvores, colapsos, fiação)
const CODIGOS_CHUVA_CONSEQUENCIA = new Set([
  'P02002', // VISTORIA EM RISCO DE QUEDA DE ARVORE
  'S06007', // CORTE / PODA DE ARVORE COM RISCO IMINENTE DE QUEDA
  'S06008', // CORTE DE ARVORE CAIDA EM VIA PUBLICA
  'S06010', // CORTE/PODA DE ARVORE CAIDA SOBRE RESIDENCIA
  'S06011', // CORTE DE ARVORE CAIDA SOBRE VEICULO
  'S04004', // DESABAMENTO / DESMORONAMENTO / COLAPSO DE ESTRUTURAS
  'P02004', // VISTORIA EM RISCO DE DESABAMENTO / DESMORONAMENTO
  'P02012', // VISTORIA EM RISCO DE QUEDA/ROLAMENTOS/TOMBAMENTOS
  'R04002', // COLAPSO DE EDIFICACOES
  'V03024', // VITIMA DE DESABAMENTO
  'E01256', // DESABAMENTO OU DESMORONAMENTO
  'E08029', // DESABAMENTO DE CONSTRUCAO
  'E08030', // PERIGO DE DESABAMENTO
  'O02038', // INCENDIO EM REDE ELETRICA / POSTE / CURTO-CIRCUITO
]);

const TERMOS_CHUVA_REGEX: { regex: RegExp; rotulo: string }[] = [
  { regex: /\b(chuva|chuvas|chuvoso|chuvosa|chovendo|chove)\b/, rotulo: 'chuva' },
  { regex: /\b(tempestade|tempestades|temporal|temporais)\b/, rotulo: 'temporal/tempestade' },
  { regex: /\b(enxurrada|enxurradas)\b/, rotulo: 'enxurrada' },
  { regex: /\b(alagamento|alagamentos|alagada|alagado|alagadas|alagados|alagou)\b/, rotulo: 'alagamento' },
  { regex: /\b(inundacao|inundacoes|inundada|inundado|inundou)\b/, rotulo: 'inundação' },
  { regex: /\b(enchente|enchentes)\b/, rotulo: 'enchente' },
  { regex: /\b(transbordamento|transbordou)\b/, rotulo: 'transbordamento' },
  { regex: /\b(deslizamento|deslizamentos)\b/, rotulo: 'deslizamento' },
  { regex: /\b(desmoronamento|desmoronamentos|desmoronou)\b/, rotulo: 'desmoronamento' },
  { regex: /\b(soterramento|soterramentos|soterrado|soterrada)\b/, rotulo: 'soterramento' },
  { regex: /\b(destelhamento|destelhamentos|destelhou|destelhada|destelhado)\b/, rotulo: 'destelhamento' },
  { regex: /\b(vendaval|ventania|vento forte|ventos fortes)\b/, rotulo: 'vendaval/ventania' },
  { regex: /\b(granizo)\b/, rotulo: 'granizo' },
  { regex: /\b(toro|aguaceiro|correnteza)\b/, rotulo: 'correnteza/aguaceiro' },
  { regex: /\b(barranco|encosta)\b/, rotulo: 'barranco/encosta' },
  { regex: /\b(agua invadiu|entrou agua|entrada de agua|encheu de agua|nivel da agua)\b/, rotulo: 'invasão de água' },
  { regex: /\b(ilhado|ilhada|ilhados|ilhadas)\b/, rotulo: 'pessoa ilhada' },
  { regex: /\b(descarga atmosferica|descargas atmosfericas|raio|raios)\b/, rotulo: 'descarga atmosférica' },
];

export function classificarRelacaoChuva(
  codigoNatureza?: string,
  descricaoNatureza?: string,
  historicos?: string[],
  referencia?: string
): { relacaoChuva?: 'direta' | 'consequencia'; motivoChuva?: string } {
  const codNorm = (codigoNatureza || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();

  // 1. Natureza diretamente meteorológica / hidrológica / geológica
  if (codNorm && CODIGOS_CHUVA_DIRETA.has(codNorm)) {
    return {
      relacaoChuva: 'direta',
      motivoChuva: `Natureza ${formatarCodigoNatureza(codNorm)}`,
    };
  }

  // 2. Mineração lexical no histórico, referência e descrição (removendo ruídos como "raios-x" e "sem chuva")
  const textoBruto = [
    ...(Array.isArray(historicos) ? historicos : []),
    referencia || '',
    descricaoNatureza || '',
  ].join(' ');

  const textoLimpo = normalizarParaBusca(textoBruto)
    .replace(/\braios?[\s-]*x\b/g, ' ')
    .replace(/\bsem\s+chuva(s)?\b/g, ' ')
    .replace(/\bnao\s+chove\b/g, ' ');

  for (const item of TERMOS_CHUVA_REGEX) {
    if (item.regex.test(textoLimpo)) {
      return {
        relacaoChuva: 'direta',
        motivoChuva: `Histórico: ${item.rotulo}`,
      };
    }
  }

  // 3. Natureza frequentemente associada a períodos chuvosos (árvores, colapsos, postes)
  if (codNorm && CODIGOS_CHUVA_CONSEQUENCIA.has(codNorm)) {
    return {
      relacaoChuva: 'consequencia',
      motivoChuva: `Correlata ${formatarCodigoNatureza(codNorm)}`,
    };
  }

  return {};
}

// ==========================================
// HIGIENE DE CACHE LOCAL & STORAGE
// ==========================================

function cacheOperacionalExpirado(): boolean {
  try {
    const rawSync = localStorage.getItem(STORAGE_KEY_ULTIMA_SYNC);
    if (!rawSync) return false;
    const syncMs = new Date(rawSync).getTime();
    if (isNaN(syncMs)) return false;
    return Date.now() - syncMs > CACHE_OPERACIONAL_TTL_MS;
  } catch {
    return false;
  }
}

let cacheMemoriaChamadas: ChamadaAtiva[] | null = null;
let cacheMemoriaRecursos: RecursoCadAtivo[] | null = null;

function limparChavesPesadasLegadasLocalStorage(): void {
  safeLocalStorageRemove(STORAGE_KEY_CHAMADAS);
  safeLocalStorageRemove(STORAGE_KEY_RECURSOS);
  safeLocalStorageRemove(STORAGE_KEY_NATUREZAS);
  safeLocalStorageRemove(STORAGE_KEY_UNIDADES);
}

export function limparCacheOperacionalLocal(): void {
  cacheMemoriaChamadas = null;
  cacheMemoriaRecursos = null;
  limparChavesPesadasLegadasLocalStorage();
  safeLocalStorageRemove(STORAGE_KEY_ULTIMA_SYNC);
  safeLocalStorageRemove(STORAGE_KEY_REFERENCIA_DADOS);
  safeLocalStorageRemove(STORAGE_KEY_VERSAO_ATIVOS);
  void idbDelete(STORAGE_KEY_CHAMADAS);
  void idbDelete(STORAGE_KEY_RECURSOS);
}

export function formatarNumeroChamadaCad(numero?: string | number): string {
  const s = String(numero || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d+-\d$/.test(s)) return s;
  const digits = s.replace(/\D/g, '');
  const m = digits.match(/^(\d{4})(\d+)(\d)$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : s;
}

export function formatarNumeroRedsCad(numero?: string | number, idOrgao?: string | number): string {
  const digits = String(numero || '').replace(/\D/g, '');
  if (!digits) return '';
  const org = String(idOrgao ?? '2');
  const prefixoOrgao = org === '2' ? '(BM)' : org === '0' ? '(PM)' : org === '1' ? '(PC)' : '(CAD)';
  const m = digits.match(/^(\d{4})(\d{9})(\d{3})$/);
  const corpo = m ? `${m[1]}-${m[2]}-${m[3]}` : digits;
  return `${prefixoOrgao} ${corpo}`;
}

export function parseDataCadParaIso(raw: unknown): string | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'number') {
    const ms = raw > 0 && raw < 1e12 ? raw * 1000 : raw;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? undefined : d.toISOString();
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d{10,13}$/.test(trimmed)) {
      const num = parseInt(trimmed, 10);
      const ms = trimmed.length === 10 ? num * 1000 : num;
      const d = new Date(ms);
      return isNaN(d.getTime()) ? undefined : d.toISOString();
    }
    const brMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[,\s]+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
    if (brMatch) {
      const [, dd, mm, yyyy, hh = '00', min = '00', ss = '00'] = brMatch;
      const d = new Date(
        Number(yyyy),
        Number(mm) - 1,
        Number(dd),
        Number(hh),
        Number(min),
        Number(ss)
      );
      return isNaN(d.getTime()) ? undefined : d.toISOString();
    }
    const d = new Date(trimmed);
    return isNaN(d.getTime()) ? undefined : d.toISOString();
  }
  return undefined;
}

function extrairReferenciaDadosMs(jsonResposta: any): number | undefined {
  const candidatos = [
    jsonResposta?.chamadas_ativas?.atualizado_em,
    jsonResposta?.atualizado_em,
    jsonResposta?.dados?.atualizado_em,
  ];
  for (const cand of candidatos) {
    const iso = parseDataCadParaIso(cand);
    if (iso) {
      const ms = new Date(iso).getTime();
      if (!isNaN(ms) && ms > 0) return ms;
    }
  }
  return undefined;
}

function salvarReferenciaDadosMs(refMs?: number): void {
  try {
    if (refMs && !isNaN(refMs) && refMs > 0) {
      localStorage.setItem(STORAGE_KEY_REFERENCIA_DADOS, String(refMs));
    } else {
      localStorage.removeItem(STORAGE_KEY_REFERENCIA_DADOS);
    }
  } catch {
    // ignora erro de quota
  }
}

export function obterReferenciaTemporalChamadas(chamadas: ChamadaAtiva[]): number {
  const agora = Date.now();
  let storedRefMs = NaN;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REFERENCIA_DADOS);
    if (raw) storedRefMs = parseInt(raw, 10);
  } catch {
    // ignora
  }

  let maxTimestampChamada = 0;
  for (const c of chamadas) {
    if (!c.dataHoraAbertura) continue;
    const iso = parseDataCadParaIso(c.dataHoraAbertura);
    const ts = iso ? new Date(iso).getTime() : NaN;
    if (!isNaN(ts) && ts > maxTimestampChamada) {
      maxTimestampChamada = ts;
    }
  }

  if (!isNaN(storedRefMs) && storedRefMs > 0) {
    // Se a captura do dado for recente (<= 30 min), usa o relógio atual;
    // se for snapshot/cache antigo, usa a referência do próprio conjunto de dados.
    if (agora >= storedRefMs && agora - storedRefMs <= 30 * 60 * 1000) {
      return agora;
    }
    return Math.max(storedRefMs, maxTimestampChamada || 0);
  }

  // Contingência para caches antigos sem metadata salvo: se todas as chamadas têm mais de 2h
  // em relação ao relógio do navegador, ancora na chamada ativa mais recente da base.
  if (maxTimestampChamada > 0 && agora - maxTimestampChamada > 2 * 3600 * 1000) {
    return maxTimestampChamada;
  }

  return agora;
}

export function classificarCategoriaRecursoEmpenho(
  r: RecursoEmpenhado
): CategoriaRecursoBase | 'IND' {
  const pref = (r.prefixo || '').trim().toUpperCase();
  if (r.indeterminado || pref.startsWith('REC-') || pref.startsWith('VTR-')) {
    return 'IND';
  }
  if (r.categoriaRecurso === 'VTR' || r.categoriaRecurso === 'BM' || r.categoriaRecurso === 'BRIG') {
    return r.categoriaRecurso;
  }
  if (r.idMeioMaterial || r.placaMeioMaterial || r.prefixoMeioMaterial) {
    return 'VTR';
  }
  if (pref.startsWith('BM')) {
    return 'BM';
  }
  if (/^\d{9,11}$/.test(pref)) {
    return 'BRIG';
  }
  if (obterDescricaoSubclasseViatura(pref) || /^\d{3,6}$/.test(pref) || /\d/.test(pref)) {
    return 'VTR';
  }
  return 'BRIG';
}

function formatarCodigoUnidadeRec(params: {
  idUnidadeServico?: string | number;
  unidadeNome?: string;
  subunidade?: string;
  ciaInd?: string;
  bbm?: string;
  cob?: string;
}): string {
  const cadUn =
    params.idUnidadeServico !== undefined && params.idUnidadeServico !== null
      ? obterUnidadeCadPorId(params.idUnidadeServico)
      : undefined;
  const parsed = cadUn
    ? interpretarDescricaoUnidadeCad(cadUn.descricao)
    : params.unidadeNome
    ? interpretarDescricaoUnidadeCad(params.unidadeNome)
    : undefined;

  const bruto =
    parsed?.subunidade ||
    parsed?.ciaInd ||
    parsed?.bbm ||
    parsed?.hintBbm ||
    params.subunidade ||
    params.ciaInd ||
    params.bbm ||
    parsed?.cob ||
    params.cob ||
    params.unidadeNome ||
    'CBMMG';

  let token = normalizarTexto(bruto)
    .replace(/[ºª°]/g, '')
    .replace(/\s+/g, '');

  if (token.startsWith('APOIODIRECAO')) {
    token = 'APOIO';
  }
  token = token.replace(/[^A-Z0-9]/g, '');
  return token || 'CBMMG';
}

function extrairIdLimpoRecursoSemRef(
  idRecurso?: string | number | null,
  prefixoAtual?: string
): string {
  if (idRecurso !== undefined && idRecurso !== null) {
    const s = String(idRecurso).trim();
    if (s && !/^(?:CAD|SN)$/i.test(s) && !/^(?:REC|VTR)-/i.test(s)) {
      return s;
    }
  }

  const pref = String(prefixoAtual || '').trim();
  if (pref) {
    const mVtr = pref.match(/^VTR-(.+)$/i);
    if (mVtr && mVtr[1]) {
      const candidato = mVtr[1].trim();
      if (candidato && !/^(?:CAD|SN|PMMG|PCMG)$/i.test(candidato)) {
        return candidato;
      }
    }
    const mRec = pref.match(/^REC-(?:[A-Z0-9]+-)?(.+)$/i);
    if (mRec && mRec[1]) {
      const candidato = mRec[1].trim();
      if (candidato && !/^(?:CAD|SN)$/i.test(candidato)) {
        return candidato;
      }
    }
  }

  return 'SN';
}

function montarPrefixoRecursoSemReferencia(params: {
  idUnidadeServico?: string | number;
  unidadeNome?: string;
  subunidade?: string;
  ciaInd?: string;
  bbm?: string;
  cob?: string;
  idRecurso?: string | number | null;
  prefixoAtual?: string;
}): string {
  const unidadeCodigo = formatarCodigoUnidadeRec(params);
  const idCodigo = extrairIdLimpoRecursoSemRef(params.idRecurso, params.prefixoAtual);
  return `REC-${unidadeCodigo}-${idCodigo}`;
}

function normalizarRecursoEmpenho(
  r: RecursoEmpenhado,
  unidadeFallback?: {
    subunidade?: string;
    ciaInd?: string;
    bbm?: string;
    cob?: string;
    nomeUnidade?: string;
  }
): RecursoEmpenhado {
  const prefRaw = String(r.prefixo || '').trim();
  const eraFallbackVtr = /^VTR-(?!PMMG$|PCMG$|ORG-)/i.test(prefRaw);
  const eraRecSemPrefixo = /^REC-/i.test(prefRaw);
  const indeterminado = Boolean(
    r.indeterminado || !prefRaw || eraFallbackVtr || eraRecSemPrefixo
  );
  const prefixo = indeterminado
    ? montarPrefixoRecursoSemReferencia({
        idUnidadeServico: r.idUnidadeServico,
        unidadeNome: r.unidadeNome || unidadeFallback?.nomeUnidade,
        subunidade: unidadeFallback?.subunidade,
        ciaInd: unidadeFallback?.ciaInd,
        bbm: unidadeFallback?.bbm,
        cob: unidadeFallback?.cob,
        idRecurso: r.idRecurso,
        prefixoAtual: prefRaw,
      })
    : prefRaw;

  const categoria = classificarCategoriaRecursoEmpenho({
    ...r,
    prefixo,
    indeterminado,
  });

  const tipo =
    categoria === 'IND'
      ? (r.codigoSituacaoEmpenhoRecurso || '').toUpperCase() === 'TR'
        ? 'Registro CAD sem referência (TR)'
        : 'Registro CAD sem referência'
      : r.tipo ||
        (categoria === 'BM'
          ? 'BM a pé / sem viatura'
          : categoria === 'BRIG'
          ? 'Brigadista / Equipe / Posto'
          : obterDescricaoSubclasseViatura(prefixo) || 'Viatura Operacional');

  return {
    ...r,
    prefixo,
    indeterminado: indeterminado || undefined,
    categoriaRecurso: categoria === 'IND' ? undefined : categoria,
    tipo,
  };
}

export function normalizarChamadaSids(c: ChamadaAtiva): ChamadaAtiva {
  let codigo = c.codigoNatureza || '';
  let codigoRaw = c.codigoNaturezaRaw || '';
  let descricao = c.descricaoNatureza || '';
  let grupo = c.grupoNatureza || '';
  let letra = c.letraGrupoNatureza || '';
  let codigoPrioridadeCad = c.codigoPrioridadeCad;
  let naturezaAtividade = c.naturezaAtividade;

  // Se a tabela oficial CAD já estiver carregada, sincroniza descrição e código
  if (c.idNatureza) {
    const cad = obterNaturezaCadPorId(c.idNatureza);
    if (cad) {
      codigoRaw = cad.codigo.toUpperCase();
      codigo = formatarCodigoNatureza(cad.codigo);
      descricao = cad.descricao;
      letra = cad.codigo.charAt(0).toUpperCase();
      codigoPrioridadeCad = codigoPrioridadeCad || cad.codigoPrioridade;
      if (naturezaAtividade === undefined && cad.atividade !== undefined) {
        naturezaAtividade = cad.atividade;
      }
    }
  } else if (codigo) {
    const cad = obterNaturezaCadPorCodigo(codigo);
    if (cad) {
      codigoRaw = cad.codigo.toUpperCase();
      codigo = formatarCodigoNatureza(cad.codigo);
      descricao = cad.descricao;
      letra = cad.codigo.charAt(0).toUpperCase();
      codigoPrioridadeCad = codigoPrioridadeCad || cad.codigoPrioridade;
      if (naturezaAtividade === undefined && cad.atividade !== undefined) {
        naturezaAtividade = cad.atividade;
      }
    }
  }
  if (!codigoRaw && codigo) {
    codigoRaw = codigo.replace(/\./g, '').toUpperCase();
  }

  // Migra códigos ou grupos legados se presentes
  if (codigo.startsWith('A01') && (grupo.includes('Incêndio') || descricao.toLowerCase().includes('incêndio'))) {
    codigo = 'O' + codigo.slice(1);
    letra = 'O';
  } else if (codigo.startsWith('B02') || grupo.includes('Salvamento')) {
    codigo = 'S' + codigo.slice(1);
    letra = 'S';
  } else if (codigo.startsWith('C03') || grupo.includes('Pré-Hospitalar') || descricao.toLowerCase().includes('pcr')) {
    codigo = 'V' + codigo.slice(1);
    letra = 'V';
  } else if (codigo.startsWith('D04') || grupo.includes('Defesa Civil')) {
    codigo = 'R' + codigo.slice(1);
    letra = 'R';
  }

  if (!letra && codigo) {
    letra = codigo.charAt(0).toUpperCase();
  }

  let sitAtend = (c.codigoSituacaoAtendimentoChamada || 'CL').toUpperCase() as CodigoSituacaoAtendimento;
  let sitChamada = c.codigoSituacaoChamada;

  // 1. Chamadas "Aguardando" são aquelas com situação AO
  if (sitChamada === 'A' && (!sitAtend || sitAtend === 'CL')) {
    sitAtend = 'AO';
  }
  if (sitAtend === 'AO') {
    sitChamada = 'A';
  } else if (!sitChamada || sitChamada === 'A') {
    sitChamada = 'E';
  }

  // Classificação híbrida para período chuvoso
  const { relacaoChuva, motivoChuva } = classificarRelacaoChuva(
    codigo,
    descricao || c.descricaoNatureza,
    c.historicoObservacoes,
    c.endereco?.referencia
  );

  // Re-resolve unidade operacional CBMMG caso tabelas auxiliares já estejam disponíveis
  const unidadeResolvida = resolverUnidadeCbmmg({
    idUnidadeServico: c.idUnidadeServico,
    recursos: c.recursos || [],
    municipio: c.endereco?.municipio || '',
    latitude: c.latitude,
    longitude: c.longitude,
    cobAtual: c.cob,
    bbmAtual: c.bbm,
    ciaIndAtual: c.ciaInd,
    subunidadeAtual: c.subunidade,
    nomeUnidadeAtual: c.nomeUnidade,
  });

  // 2.1. Substituir cálculo inferido de bombeiros por recursos empenhados (sem TR) e normalizar recursos
  const recursosValidos = (c.recursos || []).map((rec) =>
    normalizarRecursoEmpenho(rec, unidadeResolvida)
  );
  const recursosSemTr = recursosValidos.filter(
    (r) => (r.codigoSituacaoEmpenhoRecurso || '').toUpperCase() !== 'TR'
  );
  const totalRecursosSemTr = recursosSemTr.length;

  const cadUnidadeResp = obterUnidadeCadPorId(c.idUnidadeServico);
  const unidadeResponsavelCad =
    c.unidadeResponsavelCad ||
    cadUnidadeResp?.descricao ||
    (c.nomeUnidade && !c.nomeUnidade.endsWith('- CBMMG') ? c.nomeUnidade : undefined) ||
    unidadeResolvida.nomeUnidade;
  const numeroChamadaFormatado = c.numeroChamadaFormatado || formatarNumeroChamadaCad(c.numeroOcorrencia);

  if (letra && GRUPOS_NATUREZAS_CBMMG[letra]) {
    const def = GRUPOS_NATUREZAS_CBMMG[letra];
    return {
      ...c,
      numeroChamadaFormatado,
      codigoNatureza: codigo,
      codigoNaturezaRaw: codigoRaw,
      codigoPrioridadeCad,
      naturezaAtividade,
      descricaoNatureza: descricao || c.descricaoNatureza,
      letraGrupoNatureza: letra,
      grupoNatureza: def.rotuloCompleto,
      categoriaNatureza: def.categoria,
      relacaoChuva,
      motivoChuva,
      cob: unidadeResolvida.cob,
      bbm: unidadeResolvida.bbm,
      ciaInd: unidadeResolvida.ciaInd,
      subunidade: unidadeResolvida.subunidade,
      semAreaDefinida: unidadeResolvida.semAreaDefinida,
      areaCob: unidadeResolvida.areaCob,
      areaBbm: unidadeResolvida.areaBbm,
      areaCiaInd: unidadeResolvida.areaCiaInd,
      unidadesApoio: unidadeResolvida.unidadesApoio,
      nomeUnidade: unidadeResolvida.nomeUnidade,
      unidadeResponsavelCad,
      codigoSituacaoAtendimentoChamada: sitAtend,
      codigoSituacaoChamada: sitChamada,
      recursos: recursosValidos,
      totalBombeiros: totalRecursosSemTr,
    };
  }

  return {
    ...c,
    numeroChamadaFormatado,
    codigoNatureza: codigo || 'S0101',
    codigoNaturezaRaw: codigoRaw || 'S0101',
    codigoPrioridadeCad,
    naturezaAtividade,
    descricaoNatureza: descricao || c.descricaoNatureza,
    letraGrupoNatureza: letra || 'S',
    grupoNatureza: c.grupoNatureza || 'S - REFERENTE À BUSCA E SALVAMENTO',
    categoriaNatureza: c.categoriaNatureza || 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR',
    relacaoChuva,
    motivoChuva,
    cob: unidadeResolvida.cob,
    bbm: unidadeResolvida.bbm,
    ciaInd: unidadeResolvida.ciaInd,
    subunidade: unidadeResolvida.subunidade,
    semAreaDefinida: unidadeResolvida.semAreaDefinida,
    areaCob: unidadeResolvida.areaCob,
    areaBbm: unidadeResolvida.areaBbm,
    areaCiaInd: unidadeResolvida.areaCiaInd,
    unidadesApoio: unidadeResolvida.unidadesApoio,
    nomeUnidade: unidadeResolvida.nomeUnidade,
    unidadeResponsavelCad,
    codigoSituacaoAtendimentoChamada: sitAtend,
    codigoSituacaoChamada: sitChamada,
    recursos: recursosValidos,
    totalBombeiros: totalRecursosSemTr,
  };
}

export async function hidratarCacheOperacionalLocal(): Promise<{
  chamadas: ChamadaAtiva[];
  recursos: RecursoCadAtivo[];
}> {
  if (cacheOperacionalExpirado()) {
    limparCacheOperacionalLocal();
    return {
      chamadas: MOCK_CHAMADAS_INICIAIS.map(normalizarChamadaSids),
      recursos: [],
    };
  }

  let recursos: RecursoCadAtivo[] | null = cacheMemoriaRecursos;
  if (!recursos) {
    const recursosIdb = await idbGet<RecursoCadAtivo[]>(STORAGE_KEY_RECURSOS);
    if (Array.isArray(recursosIdb) && recursosIdb.length > 0) {
      recursos = reconciliarUnidadesRecursos(recursosIdb);
      safeLocalStorageRemove(STORAGE_KEY_RECURSOS);
    } else {
      try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY_RECURSOS) : null;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            recursos = reconciliarUnidadesRecursos(parsed);
            void idbSet(STORAGE_KEY_RECURSOS, recursos);
          }
        }
      } catch {
        // Ignora cache legado corrompido
      } finally {
        safeLocalStorageRemove(STORAGE_KEY_RECURSOS);
      }
    }
    cacheMemoriaRecursos = recursos || [];
  }

  let chamadas: ChamadaAtiva[] | null = cacheMemoriaChamadas;
  if (!chamadas) {
    const chamadasIdb = await idbGet<ChamadaAtiva[]>(STORAGE_KEY_CHAMADAS);
    if (Array.isArray(chamadasIdb) && chamadasIdb.length > 0) {
      chamadas = chamadasIdb.map(normalizarChamadaSids);
      safeLocalStorageRemove(STORAGE_KEY_CHAMADAS);
    } else {
      try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY_CHAMADAS) : null;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            chamadas = parsed.map(normalizarChamadaSids);
            void idbSet(STORAGE_KEY_CHAMADAS, chamadas);
          }
        }
      } catch {
        // Ignora cache legado corrompido
      } finally {
        safeLocalStorageRemove(STORAGE_KEY_CHAMADAS);
      }
    }
    if (chamadas && chamadas.length > 0) {
      cacheMemoriaChamadas = chamadas;
    }
  }

  return {
    chamadas: chamadas && chamadas.length > 0 ? chamadas : MOCK_CHAMADAS_INICIAIS.map(normalizarChamadaSids),
    recursos: recursos || [],
  };
}

export function carregarRecursosArmazenados(): RecursoCadAtivo[] {
  if (cacheOperacionalExpirado()) {
    limparCacheOperacionalLocal();
    return [];
  }
  if (cacheMemoriaRecursos && cacheMemoriaRecursos.length > 0) {
    return cacheMemoriaRecursos;
  }
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY_RECURSOS) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const reconciliados = reconciliarUnidadesRecursos(parsed);
        cacheMemoriaRecursos = reconciliados;
        void idbSet(STORAGE_KEY_RECURSOS, reconciliados);
        safeLocalStorageRemove(STORAGE_KEY_RECURSOS);
        return reconciliados;
      }
    }
  } catch {
    safeLocalStorageRemove(STORAGE_KEY_RECURSOS);
  }
  return [];
}

export function salvarRecursosArmazenados(recursos: RecursoCadAtivo[]): void {
  cacheMemoriaRecursos = recursos;
  safeLocalStorageRemove(STORAGE_KEY_RECURSOS);
  void idbSet(STORAGE_KEY_RECURSOS, recursos);
}

export function carregarChamadasArmazenadas(): ChamadaAtiva[] {
  if (cacheOperacionalExpirado()) {
    limparCacheOperacionalLocal();
  } else {
    if (cacheMemoriaChamadas && cacheMemoriaChamadas.length > 0) {
      return cacheMemoriaChamadas;
    }
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY_CHAMADAS) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalizadas = parsed.map(normalizarChamadaSids);
          cacheMemoriaChamadas = normalizadas;
          void idbSet(STORAGE_KEY_CHAMADAS, normalizadas);
          safeLocalStorageRemove(STORAGE_KEY_CHAMADAS);
          return normalizadas;
        }
      }
    } catch {
      safeLocalStorageRemove(STORAGE_KEY_CHAMADAS);
    }
  }
  return MOCK_CHAMADAS_INICIAIS.map(normalizarChamadaSids);
}

export function salvarChamadasArmazenadas(chamadas: ChamadaAtiva[]): void {
  cacheMemoriaChamadas = chamadas;
  limparChavesPesadasLegadasLocalStorage();
  safeLocalStorageSet(STORAGE_KEY_ULTIMA_SYNC, new Date().toISOString());
  void idbSet(STORAGE_KEY_CHAMADAS, chamadas);
}

export function obterUltimaSync(): string {
  try {
    return localStorage.getItem(STORAGE_KEY_ULTIMA_SYNC) || new Date().toISOString();
  } catch {
    return new Date().toISOString();
  }
}

// ==========================================
// TABELAS AUXILIARES DO CAD (NATUREZAS E CÓDIGOS OPERACIONAIS)
// ==========================================

export async function sincronizarCatalogosAuxiliares(forcar = false): Promise<{ sucesso: boolean; renovado: boolean; dados: any }> {
  try {
    const agora = Date.now();
    const catSalvoStr = localStorage.getItem(STORAGE_KEY_CATALOGOS);
    const catTs = Number(localStorage.getItem(STORAGE_KEY_CATALOGOS_TS) || '0');
    const expirado = !catTs || agora - catTs > CACHE_AUX_TTL_MS;

    // Se já carregado dentro da janela de 6h e não forçar, usa o cache local
    if (!forcar && catSalvoStr && !expirado) {
      const dados = JSON.parse(catSalvoStr);
      return { sucesso: true, renovado: false, dados };
    }

    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 15000);
    let res: Response;
    try {
      res = await fetch('/api/cbm/codigos', {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(t);
    }

    if (res.ok) {
      const codigos = await res.json();
      limparChavesPesadasLegadasLocalStorage();
      safeLocalStorageSet(STORAGE_KEY_CATALOGOS, JSON.stringify(codigos));
      safeLocalStorageSet(STORAGE_KEY_CATALOGOS_TS, String(agora));
      return { sucesso: true, renovado: true, dados: codigos };
    }
  } catch (e) {
    console.warn('Não foi possível renovar catálogos remotos agora, mantendo catálogo local:', e);
  }

  return { sucesso: false, renovado: false, dados: DICIONARIO_SIGLAS };
}

// ==========================================
// TABELA OFICIAL DE NATUREZAS CAD (GET /dados-auxiliares/naturezas)
// ==========================================

export async function sincronizarTabelaNaturezas(
  forcar = false
): Promise<{ sucesso: boolean; renovado: boolean; total: number; fonte: string }> {
  const agora = Date.now();

  // 1. Se já populado em memória e não forçado
  if (!forcar && tabelaNaturezasCarregada && mapaNaturezasPorId.size > 0) {
    return { sucesso: true, renovado: false, total: mapaNaturezasPorId.size, fonte: 'Memória' };
  }

  // 2. Se não estiver em memória mas estiver em IndexedDB e não forçado
  if (!forcar && !tabelaNaturezasCarregada) {
    try {
      const listaIdb = await idbGet<NaturezaCadOficial[]>(STORAGE_KEY_NATUREZAS);
      if (Array.isArray(listaIdb) && listaIdb.length > 0) {
        popularMapasNaturezas(listaIdb);
        safeLocalStorageRemove(STORAGE_KEY_NATUREZAS);
        return { sucesso: true, renovado: false, total: listaIdb.length, fonte: 'IndexedDB Cache' };
      }
      safeLocalStorageRemove(STORAGE_KEY_NATUREZAS);
    } catch {
      // continua para fetch
    }
  }

  let listaExtraida: NaturezaCadOficial[] | null = null;
  let fonteObtida = '';

  const carregarNaturezasEstaticas = async () => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}cad_naturezas.json`);
      if (res.ok) {
        const data = await res.json();
        const itens = data?.dados?.value || data?.dados || data;
        if (Array.isArray(itens) && itens.length > 0) {
          listaExtraida = itens;
          fonteObtida = 'Snapshot Local Contingência (/cad_naturezas.json)';
        }
      }
    } catch (e: any) {
      console.warn('Erro ao carregar snapshot local de naturezas:', e);
    }
  };

  // Quando não forçado (boot inicial), usa primeiro o snapshot estático local para não competir com /ativos no rate limit
  if (!forcar) {
    await carregarNaturezasEstaticas();
  }

  if (!listaExtraida) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 15000);
      let res: Response;
      try {
        res = await fetch('/api/cbm/naturezas', {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
      } finally {
        clearTimeout(t);
      }
      if (res.ok) {
        const data = await res.json();
        const itens = data?.dados?.dados?.value || data?.dados?.value || data?.dados || data;
        if (Array.isArray(itens) && itens.length > 0) {
          listaExtraida = itens;
          fonteObtida = data?.fonte || 'API Oficial CBMMG';
        }
      }
    } catch {
      // segue para fallback estático
    }
  }

  // Fallback estático caso a chamada forçada à API falhe
  if (!listaExtraida && forcar) {
    await carregarNaturezasEstaticas();
  }

  if (listaExtraida && listaExtraida.length > 0) {
    popularMapasNaturezas(listaExtraida);
    safeLocalStorageRemove(STORAGE_KEY_NATUREZAS);
    safeLocalStorageSet(STORAGE_KEY_NATUREZAS_TS, String(agora));
    void idbSet(STORAGE_KEY_NATUREZAS, listaExtraida);
    return { sucesso: true, renovado: true, total: listaExtraida.length, fonte: fonteObtida };
  }

  return { sucesso: false, renovado: false, total: mapaNaturezasPorId.size, fonte: 'Nenhuma' };
}

// ==========================================
// TABELA OFICIAL DE UNIDADES CAD (GET /dados-auxiliares/unidades-servico)
// ==========================================

export async function sincronizarTabelaUnidadesServico(
  forcar = false
): Promise<{ sucesso: boolean; renovado: boolean; total: number; fonte: string }> {
  const agora = Date.now();

  if (!forcar && tabelaUnidadesCarregada && mapaUnidadesPorId.size > 0) {
    return { sucesso: true, renovado: false, total: mapaUnidadesPorId.size, fonte: 'Memória' };
  }

  if (!forcar && !tabelaUnidadesCarregada) {
    try {
      const listaIdb = await idbGet<UnidadeServicoCadOficial[]>(STORAGE_KEY_UNIDADES);
      if (Array.isArray(listaIdb) && listaIdb.length > 0) {
        popularMapasUnidades(listaIdb);
        safeLocalStorageRemove(STORAGE_KEY_UNIDADES);
        return { sucesso: true, renovado: false, total: mapaUnidadesPorId.size, fonte: 'IndexedDB Cache' };
      }
      safeLocalStorageRemove(STORAGE_KEY_UNIDADES);
    } catch {
      // continua para fetch
    }
  }

  let listaExtraida: UnidadeServicoCadOficial[] | null = null;
  let fonteObtida = '';

  const carregarUnidadesEstaticas = async () => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}cad_unidades_servico.json`);
      if (res.ok) {
        const data = await res.json();
        const itens = data?.dados?.value || data?.dados || data;
        if (Array.isArray(itens) && itens.length > 0) {
          listaExtraida = itens;
          fonteObtida = 'Snapshot Local Contingência (/cad_unidades_servico.json)';
        }
      }
    } catch (e: any) {
      console.warn('Erro ao carregar snapshot local de unidades-servico:', e);
    }
  };

  // Quando não forçado (boot inicial), usa primeiro o snapshot estático local para evitar rate limit no startup
  if (!forcar) {
    await carregarUnidadesEstaticas();
  }

  if (!listaExtraida) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 15000);
      let res: Response;
      try {
        res = await fetch('/api/cbm/unidades-servico', {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
      } finally {
        clearTimeout(t);
      }
      if (res.ok) {
        const data = await res.json();
        const itens = data?.dados?.dados?.value || data?.dados?.value || data?.dados || data;
        if (Array.isArray(itens) && itens.length > 0) {
          listaExtraida = itens;
          fonteObtida = data?.fonte || 'API Oficial CBMMG';
        }
      }
    } catch {
      // segue para fallback estático
    }
  }

  // Fallback estático caso a chamada forçada à API falhe
  if (!listaExtraida && forcar) {
    await carregarUnidadesEstaticas();
  }

  if (listaExtraida && listaExtraida.length > 0) {
    popularMapasUnidades(listaExtraida);
    try {
      const apenasCbmmg = Array.from(mapaUnidadesPorId.values());
      safeLocalStorageRemove(STORAGE_KEY_UNIDADES);
      safeLocalStorageSet(STORAGE_KEY_UNIDADES_TS, String(agora));
      void idbSet(STORAGE_KEY_UNIDADES, apenasCbmmg);
    } catch {
      // Se estourar cota do localStorage, os mapas em memória garantem a resolução
    }
    return { sucesso: true, renovado: true, total: mapaUnidadesPorId.size, fonte: fonteObtida };
  }

  return { sucesso: false, renovado: false, total: mapaUnidadesPorId.size, fonte: 'Nenhuma' };
}

export async function carregarTodasTabelasAuxiliares(forcar = true): Promise<{
  sucesso: boolean;
  totalNaturezas: number;
  totalUnidades: number;
  codigos: any;
  fonte: string;
  mensagem: string;
}> {
  // Carrega sequencialmente (uma chamada por vez) conforme Manual de Integração CBMMG
  const resNat = await sincronizarTabelaNaturezas(forcar);
  const resUn = await sincronizarTabelaUnidadesServico(forcar);
  const resCod = await sincronizarCatalogosAuxiliares(forcar);
  const sucesso = resNat.sucesso || resUn.sucesso || resCod.sucesso;
  return {
    sucesso,
    totalNaturezas: resNat.total || mapaNaturezasPorId.size,
    totalUnidades: resUn.total || mapaUnidadesPorId.size,
    codigos: resCod.dados,
    fonte: resNat.fonte || 'API Oficial CBMMG',
    mensagem: `Tabelas auxiliares sincronizadas! ${resNat.total || mapaNaturezasPorId.size} naturezas e ${resUn.total || mapaUnidadesPorId.size} unidades CBMMG carregadas.`,
  };
}

function tabelaAuxiliarExpirada(chaveTs: string): boolean {
  try {
    const ts = Number(localStorage.getItem(chaveTs) || '0');
    return !ts || Date.now() - ts > CACHE_AUX_TTL_MS;
  } catch {
    return false;
  }
}

// ==========================================
// CONSUMO DE /ativos COM CADÊNCIA DE 10 MINUTOS (≥ 30S)
// ==========================================

export async function sincronizarChamadasAtivas(
  forcar = false
): Promise<{
  sucesso: boolean;
  mensagem: string;
  dados?: ChamadaAtiva[];
  recursos?: RecursoCadAtivo[];
  total?: number;
}> {
  const agora = Date.now();
  const tempoDesdeUltimo = agora - ultimoAcessoAtivosMs;

  // Proteção estrita do manual: nunca ler /ativos com intervalo < 30s
  if (!forcar && tempoDesdeUltimo < INTERVALO_MINIMO_LEITURA_MS) {
    const restante = Math.ceil((INTERVALO_MINIMO_LEITURA_MS - tempoDesdeUltimo) / 1000);
    if (!cacheMemoriaChamadas) await hidratarCacheOperacionalLocal();
    const existentes = carregarChamadasArmazenadas();
    const recursosExistentes = carregarRecursosArmazenados();
    return {
      sucesso: true,
      mensagem: `Aguarde ${restante}s para nova leitura (intervalo mínimo ≥30s). Exibindo dados locais.`,
      dados: existentes,
      recursos: recursosExistentes,
      total: existentes.length,
    };
  }

  // Envia ?versao= somente quando já temos cache real em memória/IndexedDB
  let versaoLocal: string | null = null;
  if (!forcar && cacheMemoriaChamadas && cacheMemoriaChamadas.length > 0 && cacheMemoriaRecursos && cacheMemoriaRecursos.length > 0) {
    try {
      versaoLocal = localStorage.getItem(STORAGE_KEY_VERSAO_ATIVOS);
    } catch {
      versaoLocal = null;
    }
  }

  const urlSync = versaoLocal
    ? `/api/cbm/sync?versao=${encodeURIComponent(versaoLocal)}`
    : '/api/cbm/sync';

  let jsonResposta: any = null;
  let novaVersaoServidor: string | null = null;
  let semAlteracao = false;
  let fonteUtilizada = 'API Oficial CBMMG';
  let erroGatewayDetalhe: string | null = null;
  let erroCredencialMensagem: string | null = null;
  let rateLimitResposta: {
    sucesso: boolean;
    mensagem: string;
    dados: ChamadaAtiva[];
    recursos: RecursoCadAtivo[];
    total: number;
  } | null = null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const resBackend = await fetch(urlSync, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (resBackend.status === 401) {
      let msg = 'Credencial inválida (HTTP 401). Verifique o Secret CBM_API_TOKEN.';
      try {
        const errData = await resBackend.json();
        if (errData?.aviso || errData?.mensagem) msg = errData.aviso || errData.mensagem;
      } catch {
        // mantém padrão
      }
      erroCredencialMensagem = msg;
    } else if (resBackend.status === 429) {
      let msgRate =
        'HTTP 429 (Rate Limit): Aguardando próxima janela de atualização. Mantendo ocorrências em cache.';
      try {
        const errData = await resBackend.json();
        if (errData?.aviso || errData?.mensagem) {
          msgRate = errData.aviso || errData.mensagem;
        }
      } catch {
        // mantém padrão
      }
      if (!cacheMemoriaChamadas) await hidratarCacheOperacionalLocal();
      const existentes = carregarChamadasArmazenadas();
      const recursosExistentes = carregarRecursosArmazenados();
      rateLimitResposta = {
        sucesso: true,
        mensagem: msgRate,
        dados: existentes,
        recursos: recursosExistentes,
        total: existentes.length,
      };
    } else {
      let data: any = null;
      try {
        data = await resBackend.json();
      } catch {
        data = null;
      }

      if (resBackend.ok && data?.sucesso) {
        fonteUtilizada = data.fonte || 'API Oficial CBMMG';
        novaVersaoServidor = typeof data.versao === 'string' ? data.versao : null;
        if (data.semAlteracao) {
          semAlteracao = true;
          ultimoAcessoAtivosMs = Date.now();
        } else if (data.dados) {
          jsonResposta = data.dados;
          ultimoAcessoAtivosMs = Date.now();
        } else {
          erroGatewayDetalhe = 'Resposta da API sem dados operacionais.';
        }
      } else {
        const detalhe = data?.aviso || data?.mensagem;
        erroGatewayDetalhe = detalhe
          ? `${detalhe} (HTTP ${resBackend.status})`
          : `Servidor retornou HTTP ${resBackend.status}.`;
      }
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      erroGatewayDetalhe = 'Tempo limite excedido (30s) ao aguardar resposta da API.';
    } else {
      erroGatewayDetalhe = 'Falha de rede ao consultar o servidor.';
    }
  } finally {
    clearTimeout(timeout);
  }

  if (erroCredencialMensagem) {
    return {
      sucesso: false,
      mensagem: erroCredencialMensagem,
    };
  }

  if (rateLimitResposta) {
    return rateLimitResposta;
  }

  if (semAlteracao) {
    if (!cacheMemoriaChamadas) await hidratarCacheOperacionalLocal();
    const existentes = carregarChamadasArmazenadas();
    const recursosExistentes = carregarRecursosArmazenados();
    return {
      sucesso: true,
      mensagem: `Dados já estão atualizados (${existentes.length} chamadas e ${recursosExistentes.length} recursos).`,
      dados: existentes,
      recursos: recursosExistentes,
      total: existentes.length,
    };
  }

  if (!jsonResposta) {
    if (!cacheMemoriaChamadas) await hidratarCacheOperacionalLocal();
    const existentes = carregarChamadasArmazenadas();
    const recursosExistentes = carregarRecursosArmazenados();
    return {
      sucesso: false,
      mensagem: erroGatewayDetalhe
        ? `${erroGatewayDetalhe} Mantendo ${existentes.length} chamadas em cache local.`
        : `Não foi possível sincronizar com a API oficial. Mantendo ${existentes.length} chamadas em cache local.`,
      dados: existentes,
      recursos: recursosExistentes,
      total: existentes.length,
    };
  }

  // Extrair chamadas do envelope oficial
  const chamadasBrutas = extrairChamadasDeJson(jsonResposta);
  if (chamadasBrutas.length === 0) {
    if (!cacheMemoriaChamadas) await hidratarCacheOperacionalLocal();
    const existentes = carregarChamadasArmazenadas();
    return {
      sucesso: false,
      mensagem: 'API conectada, porém o envelope retornou 0 ocorrências ativas no momento.',
      dados: existentes,
      total: existentes.length,
    };
  }

  // Renova tabelas auxiliares sequencialmente apenas se o cache de 6h expirou
  if (tabelaAuxiliarExpirada(STORAGE_KEY_NATUREZAS_TS)) {
    await sincronizarTabelaNaturezas(false);
  }
  if (tabelaAuxiliarExpirada(STORAGE_KEY_UNIDADES_TS)) {
    await sincronizarTabelaUnidadesServico(false);
  }
  if (tabelaAuxiliarExpirada(STORAGE_KEY_CATALOGOS_TS)) {
    await sincronizarCatalogosAuxiliares(false);
  }

  // Extrair e persistir base completa de recursos ativos (viaturas + BM + brigadistas) antes das chamadas para cruzamento por idRecurso
  const recursosBrutos = extrairRecursosDeJson(jsonResposta);
  const recursosNormalizados =
    recursosBrutos.length > 0
      ? recursosBrutos.map(normalizarRecursoBase)
      : carregarRecursosArmazenados();
  if (recursosBrutos.length > 0) {
    salvarRecursosArmazenados(recursosNormalizados);
  }

  const mapaRecursosPorId = new Map<string, RecursoCadAtivo>();
  for (const rec of recursosNormalizados) {
    if (rec?.id !== undefined && rec?.id !== null) {
      mapaRecursosPorId.set(String(rec.id), rec);
    }
  }

  // Enriquecer chamadas com tabela oficial de naturezas CAD, COB, BBM, coordenadas, tempos e base de recursos
  const refDadosMs = extrairReferenciaDadosMs(jsonResposta);
  salvarReferenciaDadosMs(refDadosMs);
  const enriquecidas = chamadasBrutas.map((item) =>
    enriquecerChamada(item, refDadosMs, mapaRecursosPorId)
  );
  salvarChamadasArmazenadas(enriquecidas);
  if (novaVersaoServidor) {
    safeLocalStorageSet(STORAGE_KEY_VERSAO_ATIVOS, novaVersaoServidor);
  }

  return {
    sucesso: true,
    mensagem: `Sincronizado via ${fonteUtilizada}: ${enriquecidas.length} chamadas e ${recursosNormalizados.length} recursos.`,
    dados: enriquecidas,
    recursos: recursosNormalizados,
    total: enriquecidas.length,
  };
}

// ==========================================
// EXTRATOR E NORMALIZADOR DE RECURSOS (recursos_ativos)
// ==========================================

export function extrairRecursosDeJson(raw: any): any[] {
  if (!raw || Array.isArray(raw)) return [];

  if (raw.recursos_ativos) {
    const ra = raw.recursos_ativos;
    const resp = ra?.dados?.response || ra?.response || ra?.dados || ra;
    const vigentes = resp?.dadosVigentesRecursos?.dadosVigentesRecursoV1 || resp?.recursos;
    if (Array.isArray(vigentes)) return vigentes;
    if (vigentes && typeof vigentes === 'object') return [vigentes];
    if (Array.isArray(resp)) return resp;
  }

  if (raw.dados?.response?.dadosVigentesRecursos?.dadosVigentesRecursoV1) {
    const lista = raw.dados.response.dadosVigentesRecursos.dadosVigentesRecursoV1;
    return Array.isArray(lista) ? lista : [lista];
  }

  if (raw.response?.dadosVigentesRecursos?.dadosVigentesRecursoV1) {
    const lista = raw.response.dadosVigentesRecursos.dadosVigentesRecursoV1;
    return Array.isArray(lista) ? lista : [lista];
  }

  if (raw.dadosVigentesRecursos?.dadosVigentesRecursoV1) {
    const lista = raw.dadosVigentesRecursos.dadosVigentesRecursoV1;
    return Array.isArray(lista) ? lista : [lista];
  }

  return [];
}

function resolverUnidadeRecursoBase(
  idUnidadeServico?: string | number,
  complementoPrefixo?: string
): {
  cob?: string;
  bbm?: string;
  ciaInd?: string;
  subunidade?: string;
  nomeUnidade?: string;
} {
  const cadUnidade = obterUnidadeCadPorId(idUnidadeServico);
  const compUpper = (complementoPrefixo || '').trim().toUpperCase();
  const uidStr = idUnidadeServico !== undefined && idUnidadeServico !== null ? String(idUnidadeServico) : '';

  if (!cadUnidade) {
    // IDs históricos de unidades desativadas no catálogo CAD vigente
    if (uidStr === '15165' || compUpper === 'PN') {
      return {
        cob: '5º COB',
        bbm: '11º BBM',
        nomeUnidade: '11º BBM - Ponte Nova (Registro Legado)',
      };
    }
    if (uidStr === '15258' || compUpper === 'CIAPV') {
      return {
        cob: '1º COB',
        bbm: '1º BBM',
        nomeUnidade: 'Cia PV / 1º COB (Registro Legado)',
      };
    }
    return {};
  }

  const parsed = interpretarDescricaoUnidadeCad(cadUnidade.descricao);
  let bbm = parsed.bbm || parsed.hintBbm;
  let cob = parsed.cob || (bbm ? BBM_PARA_COB[bbm] : undefined);

  if (!cob) {
    const up = normalizarTexto(cadUnidade.descricao);
    if (up.startsWith('ABM')) {
      cob = 'ADM / APOIO';
      bbm = 'ABM';
    } else if (up.startsWith('CAT')) {
      cob = 'ADM / APOIO';
      bbm = 'CAT';
    } else if (up.startsWith('DAT')) {
      cob = 'ADM / APOIO';
      bbm = 'DAT';
    } else if (/^(COBOM|CSM|DRH|EMBM)\b/.test(up)) {
      cob = 'ADM / APOIO';
      bbm = 'Apoio / Direção';
    }
  }

  return {
    cob,
    bbm,
    ciaInd: parsed.ciaInd,
    subunidade: parsed.subunidade,
    nomeUnidade: parsed.nomeUnidade || cadUnidade.descricao,
  };
}

export function normalizarRecursoBase(raw: any): RecursoCadAtivo {
  const r = raw || {};
  const pref = String(r.prefixo || '').trim().toUpperCase();
  const compRaw = r.dadosVigentesComponentesRecurso?.dadosVigentesComponenteRecursoV1;
  const comps = Array.isArray(compRaw) ? compRaw : compRaw ? [compRaw] : [];
  const hasBmComp = comps.some((c: any) =>
    String(c?.codigoPessoa || '').trim().toUpperCase().startsWith('BM')
  );

  const temMeioMaterial = Boolean(
    r.idMeioMaterial || r.placaMeioMaterial || r.prefixoMeioMaterial
  );
  const isCpfBrig = /^\d{9,11}$/.test(pref);
  const temSubclasseViatura = Boolean(obterDescricaoSubclasseViatura(pref));

  // Regra verificada na base CAD: algumas viaturas (ex: UR04341, ASL02161) possuem idTipoRecurso 1080,
  // portanto a presença de meio material ou subclasse oficial de viatura prevalece;
  // idTipoRecurso !== 1080 com dígitos no prefixo captura VTRs sem idMeioMaterial (ex: UR297, ASL2163),
  // excluindo prefixos vazios/sintéticos e CPFs numéricos de brigadistas.
  const isVtr =
    temMeioMaterial ||
    (!pref.startsWith('BM') &&
      !isCpfBrig &&
      Boolean(pref) &&
      (temSubclasseViatura
        ? !hasBmComp || String(r.idTipoRecurso || '') !== '1080'
        : String(r.idTipoRecurso || '') !== '1080' && (!hasBmComp || /\d/.test(pref))));

  const categoriaRecurso: CategoriaRecursoBase = isVtr
    ? 'VTR'
    : pref.startsWith('BM') || hasBmComp
    ? 'BM'
    : 'BRIG';

  const sitRaw = String(r.codigoSituacaoRecurso || 'D').trim().toUpperCase();
  const codigoSituacaoRecurso: SituacaoRecursoBase =
    sitRaw === 'E' || sitRaw === 'I' ? sitRaw : 'D';

  const empRaw = r.dadosVigentesEmpenhosNaoEncerrados?.dadosVigentesEmpenhoRecursoChamadaV1;
  const empLista = Array.isArray(empRaw) ? empRaw : empRaw ? [empRaw] : [];
  const empenhosNaoEncerrados: RecursoEmpenhoBase[] = empLista
    .filter((e: any) => e && (e.idChamada || e.codigoSituacaoEmpenhoRecurso))
    .map((e: any) => ({
      idChamada: e.idChamada ? String(e.idChamada) : '',
      codigoSituacaoEmpenhoRecurso: e.codigoSituacaoEmpenhoRecurso
        ? String(e.codigoSituacaoEmpenhoRecurso).toUpperCase()
        : undefined,
      dataHoraInicio: parseDataCadParaIso(e.dataHoraInicio),
      dataHoraInicioSituacaoEmpenhoRecurso: parseDataCadParaIso(
        e.dataHoraInicioSituacaoEmpenhoRecurso
      ),
      descricaoLocalDestinoRecurso: e.descricaoLocalDestinoRecurso
        ? String(e.descricaoLocalDestinoRecurso).trim()
        : undefined,
    }));
  const primeiroEmp = empenhosNaoEncerrados[0];

  const componentes: RecursoComponenteBase[] = comps
    .filter(Boolean)
    .map((c: any) => ({
      idPessoa: c.idPessoa ? String(c.idPessoa) : undefined,
      codigoPessoa: c.codigoPessoa ? String(c.codigoPessoa).trim() : undefined,
      nomePessoa: c.nomePessoa ? String(c.nomePessoa).trim() : undefined,
      idFuncaoComponenteRecurso: c.idFuncaoComponenteRecurso
        ? String(c.idFuncaoComponenteRecurso)
        : undefined,
    }));

  const complementoPrefixo = r.complementoPrefixo ? String(r.complementoPrefixo).trim() : undefined;
  const un = resolverUnidadeRecursoBase(r.idUnidadeServico, complementoPrefixo);
  const codIndisponibilidade = normalizarCodigoMotivoIndisponibilidade(
    r.idMotivoIndisponibilidadeRecurso
  );
  const motivoIndisponibilidadeDescricao =
    obterDescricaoMotivoIndisponibilidade(codIndisponibilidade);
  const codRestricao = normalizarCodigoMotivoRestricao(r.idMotivoRestricaoEmpenho);
  const motivoRestricaoDescricao = obterDescricaoMotivoRestricao(codRestricao);

  const prefixoLimpoBase = String(r.prefixo || '').trim();
  const prefixoBaseFinal =
    prefixoLimpoBase ||
    montarPrefixoRecursoSemReferencia({
      idUnidadeServico: r.idUnidadeServico,
      unidadeNome: un.nomeUnidade,
      subunidade: un.subunidade,
      ciaInd: un.ciaInd,
      bbm: un.bbm,
      cob: un.cob,
      idRecurso: r.id,
    });

  return {
    id: String(r.id || r.prefixo || Math.random()),
    prefixo: prefixoBaseFinal,
    complementoPrefixo,
    idTipoRecurso: r.idTipoRecurso ? String(r.idTipoRecurso) : undefined,
    idMeioMaterial: r.idMeioMaterial ? String(r.idMeioMaterial) : undefined,
    placaMeioMaterial: r.placaMeioMaterial ? String(r.placaMeioMaterial).trim() : undefined,
    prefixoMeioMaterial: r.prefixoMeioMaterial ? String(r.prefixoMeioMaterial).trim() : undefined,
    idUnidadeServico: r.idUnidadeServico ? String(r.idUnidadeServico) : undefined,
    nomeUnidade: un.nomeUnidade,
    cob: un.cob,
    bbm: un.bbm,
    ciaInd: un.ciaInd,
    subunidade: un.subunidade,
    categoriaRecurso,
    codigoSituacaoRecurso,
    idMotivoIndisponibilidadeRecurso: codIndisponibilidade,
    motivoIndisponibilidadeDescricao,
    idMotivoRestricaoEmpenho: codRestricao,
    motivoRestricaoDescricao,
    dataHoraAtivacao: parseDataCadParaIso(r.dataHoraAtivacao),
    dataHoraExpiracao: parseDataCadParaIso(r.dataHoraExpiracao),
    versaoLogica: parseDataCadParaIso(r.versaoLogica),
    empenhoSituacao: primeiroEmp?.codigoSituacaoEmpenhoRecurso,
    idChamadaEmpenho: primeiroEmp?.idChamada || undefined,
    componentesQtd: comps.length,
    nomesComponentes: componentes.map((c) => c.nomePessoa).filter(Boolean) as string[],
    componentes: componentes.length > 0 ? componentes : undefined,
    empenhosNaoEncerrados: empenhosNaoEncerrados.length > 0 ? empenhosNaoEncerrados : undefined,
  };
}

export function reconciliarUnidadesRecursos(recursos: RecursoCadAtivo[]): RecursoCadAtivo[] {
  if (!Array.isArray(recursos) || recursos.length === 0) return [];
  return recursos.map((rec) => {
    const un = resolverUnidadeRecursoBase(rec.idUnidadeServico, rec.complementoPrefixo);
    const codIndisp = normalizarCodigoMotivoIndisponibilidade(rec.idMotivoIndisponibilidadeRecurso);
    const descIndisp =
      obterDescricaoMotivoIndisponibilidade(codIndisp) || rec.motivoIndisponibilidadeDescricao;
    const codRestr = normalizarCodigoMotivoRestricao(rec.idMotivoRestricaoEmpenho);
    const descRestr = obterDescricaoMotivoRestricao(codRestr) || rec.motivoRestricaoDescricao;

    if (!un.nomeUnidade && !un.cob && !un.bbm) {
      if (
        codIndisp === rec.idMotivoIndisponibilidadeRecurso &&
        descIndisp === rec.motivoIndisponibilidadeDescricao &&
        codRestr === rec.idMotivoRestricaoEmpenho &&
        descRestr === rec.motivoRestricaoDescricao
      ) {
        return rec;
      }
      return {
        ...rec,
        idMotivoIndisponibilidadeRecurso: codIndisp,
        motivoIndisponibilidadeDescricao: descIndisp,
        idMotivoRestricaoEmpenho: codRestr,
        motivoRestricaoDescricao: descRestr,
      };
    }

    return {
      ...rec,
      cob: un.cob,
      bbm: un.bbm,
      ciaInd: un.ciaInd,
      subunidade: un.subunidade,
      nomeUnidade: un.nomeUnidade || rec.nomeUnidade,
      idMotivoIndisponibilidadeRecurso: codIndisp,
      motivoIndisponibilidadeDescricao: descIndisp,
      idMotivoRestricaoEmpenho: codRestr,
      motivoRestricaoDescricao: descRestr,
    };
  });
}

export function filtrarRecursosBase(
  recursos: RecursoCadAtivo[],
  filtros: FiltrosOperacionais
): RecursoCadAtivo[] {
  const cobsAtivos =
    filtros.cobs && filtros.cobs.length > 0
      ? filtros.cobs.filter((c) => c !== 'TODOS')
      : filtros.cob && filtros.cob !== 'TODOS'
      ? [filtros.cob]
      : [];
  const bbmsAtivos =
    filtros.bbms && filtros.bbms.length > 0
      ? filtros.bbms.filter((b) => b !== 'TODOS')
      : filtros.bbm && filtros.bbm !== 'TODOS'
      ? [filtros.bbm]
      : [];
  const ciasAtivas =
    filtros.ciasInd && filtros.ciasInd.length > 0
      ? filtros.ciasInd.filter((c) => c !== 'TODOS')
      : filtros.ciaInd && filtros.ciaInd !== 'TODOS'
      ? [filtros.ciaInd]
      : [];

  if (cobsAtivos.length === 0 && bbmsAtivos.length === 0 && ciasAtivas.length === 0) {
    return recursos;
  }

  return recursos.filter((r) => {
    if (cobsAtivos.length > 0 && (!r.cob || !cobsAtivos.includes(r.cob))) {
      return false;
    }
    if (bbmsAtivos.length > 0 && (!r.bbm || !bbmsAtivos.includes(r.bbm))) {
      return false;
    }
    if (ciasAtivas.length > 0) {
      const bateCia = Boolean(r.ciaInd && ciasAtivas.includes(r.ciaInd));
      const bateSub = Boolean(r.subunidade && ciasAtivas.includes(r.subunidade));
      if (!bateCia && !bateSub) return false;
    }
    return true;
  });
}

export function filtrarRecursosParaExportacao(
  recursosBase: RecursoCadAtivo[],
  chamadasTodas: ChamadaAtiva[],
  chamadasFiltradas: ChamadaAtiva[],
  filtros: FiltrosOperacionais,
  apenasDasChamadasFiltradas = false
): RecursoCadAtivo[] {
  let lista = filtrarRecursosBase(recursosBase, filtros);

  if (apenasDasChamadasFiltradas) {
    const idsChamadasFiltradas = new Set(chamadasFiltradas.map((c) => String(c.idChamada)));
    const idsRecursosEmpenhados = new Set<string>();
    const prefixosRecursosEmpenhados = new Set<string>();

    for (const c of chamadasFiltradas) {
      for (const recEmp of c.recursos || []) {
        const sit = (recEmp.codigoSituacaoEmpenhoRecurso || recEmp.codigoSituacaoRecurso || '').toUpperCase();
        if (sit === 'TR') continue;
        if (recEmp.idRecurso !== undefined && recEmp.idRecurso !== null) {
          idsRecursosEmpenhados.add(String(recEmp.idRecurso));
        }
        if (recEmp.prefixo && !recEmp.indeterminado && !recEmp.prefixo.trim().toUpperCase().startsWith('REC-')) {
          prefixosRecursosEmpenhados.add(recEmp.prefixo.trim().toUpperCase());
        }
      }
    }

    lista = lista.filter((r) => {
      const emps = (r.empenhosNaoEncerrados || []).filter(
        (e) => (e.codigoSituacaoEmpenhoRecurso || '').toUpperCase() !== 'TR'
      );
      if (emps.some((e) => e.idChamada && idsChamadasFiltradas.has(String(e.idChamada)))) {
        return true;
      }
      if (r.idChamadaEmpenho && idsChamadasFiltradas.has(String(r.idChamadaEmpenho))) {
        return true;
      }
      if (idsRecursosEmpenhados.has(String(r.id))) return true;
      const prefUp = r.prefixo.trim().toUpperCase();
      if (!prefUp.startsWith('REC-') && prefixosRecursosEmpenhados.has(prefUp)) return true;
      return false;
    });
  }

  const termo = filtros.termoBusca?.trim();
  if (!termo) return lista;

  const q = normalizarParaBusca(termo);
  const mapaChamadas = new Map<string, ChamadaAtiva>();
  for (const c of chamadasTodas) {
    mapaChamadas.set(String(c.idChamada), c);
  }

  return lista.filter((r) => {
    const sitLabel =
      r.codigoSituacaoRecurso === 'E'
        ? 'empenhado em campo'
        : r.codigoSituacaoRecurso === 'I'
        ? 'indisponivel baixado'
        : 'disponivel';
    const catLabel =
      r.categoriaRecurso === 'VTR'
        ? 'viatura vtr'
        : r.categoriaRecurso === 'BM'
        ? 'bombeiro bm'
        : 'brigadista brig';

    const campos = [
      r.id,
      r.prefixo,
      r.complementoPrefixo,
      r.placaMeioMaterial,
      r.prefixoMeioMaterial,
      r.idMeioMaterial,
      r.idTipoRecurso,
      r.nomeUnidade,
      r.cob,
      r.bbm,
      r.ciaInd,
      r.subunidade,
      r.codigoSituacaoRecurso,
      sitLabel,
      catLabel,
      r.idMotivoIndisponibilidadeRecurso,
      r.motivoIndisponibilidadeDescricao,
      r.idMotivoRestricaoEmpenho,
      r.motivoRestricaoDescricao,
      r.empenhoSituacao,
      r.idChamadaEmpenho,
      ...(r.nomesComponentes || []),
      ...(r.componentes || []).flatMap((comp) => [comp.codigoPessoa, comp.nomePessoa]),
      ...(r.empenhosNaoEncerrados || []).flatMap((e) => [
        e.idChamada,
        e.codigoSituacaoEmpenhoRecurso,
        e.descricaoLocalDestinoRecurso,
      ]),
    ];

    const idsChamadas = new Set<string>();
    if (r.idChamadaEmpenho) idsChamadas.add(String(r.idChamadaEmpenho));
    for (const emp of r.empenhosNaoEncerrados || []) {
      if (emp.idChamada) idsChamadas.add(String(emp.idChamada));
    }
    for (const idCh of idsChamadas) {
      const ch = mapaChamadas.get(idCh);
      if (ch) {
        campos.push(
          ch.numeroChamadaFormatado,
          ch.numeroOcorrencia,
          ch.codigoNatureza,
          ch.descricaoNatureza,
          ch.endereco?.municipio,
          ch.endereco?.logradouro,
          ...(ch.recursosExternos || []).flatMap((ext) => [
            ext.prefixo,
            ext.orgaoSigla,
            ext.unidadeNome,
          ])
        );
      }
    }

    return campos.some((val) => val && normalizarParaBusca(String(val)).includes(q));
  });
}

export function calcularResumoRecursosBase(recursos: RecursoCadAtivo[]): ResumoRecursosBase {
  let viaturasEmCampo = 0;
  let viaturasDisponiveis = 0;
  let viaturasIndisponiveis = 0;
  let viaturasRestricaoFaltaEfetivo = 0;
  let bmEmCampo = 0;
  let bmDisponiveis = 0;
  let bmIndisponiveis = 0;
  let brigadistasEmCampo = 0;
  let brigadistasDisponiveis = 0;
  let brigadistasIndisponiveis = 0;

  let disponiveisComRestricao = 0;
  let indisponiveisComRestricao = 0;
  let empenhadosComRestricao = 0;
  let viaturasComRestricao = 0;
  let viaturasAtivasComRestricao = 0;
  let efetivoComRestricao = 0;
  let efetivoAtivoComRestricao = 0;
  let comExpiracaoTotal = 0;
  let viaturasComExpiracao = 0;
  let efetivoComExpiracao = 0;

  const motivosIndispMap = new Map<string, MotivoRecursoResumo>();
  const motivosRestrMap = new Map<string, MotivoRestricaoResumo>();
  const militaresServicoMap = new Map<string, { sit: 'D' | 'E'; origem: 'BM' | 'VTR' }>();
  const militaresIndispMap = new Map<string, 'BM' | 'VTR'>();
  const equipesMultiMilitares: EquipeMultiMilitarAudit[] = [];
  const bmIndispPorMotivo: {
    chaveMotivo: string;
    membros: { chavePessoa: string; codigoPessoa: string }[];
  }[] = [];

  let bmDuplicadosServico = 0;
  let bmDuplicadosIndisp = 0;
  let bmSobreposicaoServicoIndisp = 0;

  const extrairMembrosMilitaresBm = (
    r: RecursoCadAtivo
  ): { chavePessoa: string; codigoPessoa: string }[] => {
    const comps = r.componentes || [];
    const compsMilitares = comps.filter((comp) => {
      const codUp = String(comp.codigoPessoa || '').trim().toUpperCase();
      return codUp ? codUp.startsWith('BM') : true;
    });

    if (compsMilitares.length > 0) {
      return compsMilitares.map((comp, idx) => {
        const codUp = String(comp.codigoPessoa || '').trim().toUpperCase();
        const chavePessoa = comp.idPessoa
          ? `id:${comp.idPessoa}`
          : codUp
          ? `cod:${codUp}`
          : `rec:${r.id}:${idx}`;
        return { chavePessoa, codigoPessoa: codUp || r.prefixo };
      });
    }

    const qtdFallback = Math.max(1, r.componentesQtd || 0);
    const out: { chavePessoa: string; codigoPessoa: string }[] = [];
    for (let i = 0; i < qtdFallback; i++) {
      out.push({
        chavePessoa: `rec:${r.id}:${i}`,
        codigoPessoa: r.prefixo,
      });
    }
    return out;
  };

  const registrarMilitarServico = (
    chavePessoa: string,
    sit: 'D' | 'E',
    origem: 'BM' | 'VTR'
  ) => {
    const atual = militaresServicoMap.get(chavePessoa);
    if (!atual) {
      militaresServicoMap.set(chavePessoa, { sit, origem });
      return;
    }
    if (origem === 'BM') {
      bmDuplicadosServico++;
    }
    militaresServicoMap.set(chavePessoa, {
      sit: atual.sit === 'E' || sit === 'E' ? 'E' : 'D',
      origem: atual.origem === 'VTR' || origem === 'VTR' ? 'VTR' : 'BM',
    });
  };

  const registrarMilitarIndisp = (chavePessoa: string, origem: 'BM' | 'VTR') => {
    const atual = militaresIndispMap.get(chavePessoa);
    if (!atual) {
      militaresIndispMap.set(chavePessoa, origem);
    } else if (atual === 'VTR' && origem === 'BM') {
      militaresIndispMap.set(chavePessoa, 'BM');
    } else if (atual === 'BM' && origem === 'BM') {
      bmDuplicadosIndisp++;
    }
  };

  for (const r of recursos) {
    const sit = r.codigoSituacaoRecurso;
    const cat = r.categoriaRecurso;

    if (cat === 'VTR') {
      if (sit === 'E') viaturasEmCampo++;
      else if (sit === 'I') {
        viaturasIndisponiveis++;
        if (isViaturaFaltaDeEfetivo(r)) {
          viaturasRestricaoFaltaEfetivo++;
        }
      } else viaturasDisponiveis++;
    } else if (cat === 'BM') {
      if (sit === 'E') bmEmCampo++;
      else if (sit === 'I') bmIndisponiveis++;
      else bmDisponiveis++;
    } else {
      if (sit === 'E') brigadistasEmCampo++;
      else if (sit === 'I') brigadistasIndisponiveis++;
      else brigadistasDisponiveis++;
    }

    let membrosBmRecurso: { chavePessoa: string; codigoPessoa: string }[] = [];
    if (cat === 'BM') {
      membrosBmRecurso = extrairMembrosMilitaresBm(r);
      if (membrosBmRecurso.length !== 1) {
        const descMotivoAudit =
          sit === 'I'
            ? r.motivoIndisponibilidadeDescricao ||
              obterDescricaoMotivoIndisponibilidade(
                normalizarCodigoMotivoIndisponibilidade(r.idMotivoIndisponibilidadeRecurso) ||
                  r.idMotivoIndisponibilidadeRecurso ||
                  ''
              ) ||
              undefined
            : undefined;
        equipesMultiMilitares.push({
          id: r.id,
          prefixo: r.prefixo,
          unidade:
            r.nomeUnidade || r.subunidade || r.bbm || r.ciaInd || r.cob || 'Sem unidade',
          situacao: sit === 'E' ? 'E' : sit === 'I' ? 'I' : 'D',
          qtdMilitares: membrosBmRecurso.length,
          diferencaRegistros: membrosBmRecurso.length - 1,
          motivoIndisponibilidade: descMotivoAudit,
          codigosMilitares: membrosBmRecurso.map((m) => m.codigoPessoa).filter(Boolean),
        });
      }
    }

    // Militares de serviço (D/E) e indisponíveis (I): recursos BM e integrantes BM de viaturas
    if (sit === 'D' || sit === 'E') {
      if (cat === 'VTR') {
        for (const comp of r.componentes || []) {
          const codUp = String(comp.codigoPessoa || '').trim().toUpperCase();
          if (!codUp.startsWith('BM')) continue;
          const chavePessoa = comp.idPessoa
            ? `id:${comp.idPessoa}`
            : `cod:${codUp}`;
          registrarMilitarServico(chavePessoa, sit, 'VTR');
        }
      } else if (cat === 'BM') {
        for (const m of membrosBmRecurso) {
          registrarMilitarServico(m.chavePessoa, sit, 'BM');
        }
      }
    } else if (sit === 'I') {
      if (cat === 'VTR') {
        for (const comp of r.componentes || []) {
          const codUp = String(comp.codigoPessoa || '').trim().toUpperCase();
          if (!codUp.startsWith('BM')) continue;
          const chavePessoa = comp.idPessoa
            ? `id:${comp.idPessoa}`
            : `cod:${codUp}`;
          registrarMilitarIndisp(chavePessoa, 'VTR');
        }
      } else if (cat === 'BM') {
        for (const m of membrosBmRecurso) {
          registrarMilitarIndisp(m.chavePessoa, 'BM');
        }
      }
    }

    if (r.idMotivoRestricaoEmpenho) {
      if (sit === 'D') disponiveisComRestricao++;
      else if (sit === 'I') indisponiveisComRestricao++;
      else empenhadosComRestricao++;

      const isAtivo = sit === 'D' || sit === 'E';
      if (cat === 'VTR') {
        viaturasComRestricao++;
        if (isAtivo) viaturasAtivasComRestricao++;
      } else {
        efetivoComRestricao++;
        if (isAtivo) efetivoAtivoComRestricao++;
      }

      const codRestr =
        normalizarCodigoMotivoRestricao(r.idMotivoRestricaoEmpenho) ||
        String(r.idMotivoRestricaoEmpenho).trim();
      const descRestr =
        r.motivoRestricaoDescricao ||
        obterDescricaoMotivoRestricao(codRestr) ||
        `Restrição #${codRestr}`;
      const atualRestr = motivosRestrMap.get(codRestr) || {
        codigo: codRestr,
        descricao: descRestr,
        total: 0,
        viaturas: 0,
        viaturasAtivas: 0,
        efetivo: 0,
        efetivoAtivo: 0,
        bm: 0,
        brigadistas: 0,
        disponiveis: 0,
        empenhados: 0,
        indisponiveis: 0,
      };
      atualRestr.total++;
      if (cat === 'VTR') {
        atualRestr.viaturas++;
        if (isAtivo) atualRestr.viaturasAtivas++;
      } else {
        atualRestr.efetivo++;
        if (isAtivo) atualRestr.efetivoAtivo++;
        if (cat === 'BM') atualRestr.bm++;
        else atualRestr.brigadistas++;
      }
      if (sit === 'D') atualRestr.disponiveis++;
      else if (sit === 'E') atualRestr.empenhados++;
      else atualRestr.indisponiveis++;
      motivosRestrMap.set(codRestr, atualRestr);
    }

    if (r.dataHoraExpiracao) {
      comExpiracaoTotal++;
      if (cat === 'VTR') viaturasComExpiracao++;
      else efetivoComExpiracao++;
    }

    if (sit === 'I') {
      const cod =
        normalizarCodigoMotivoIndisponibilidade(r.idMotivoIndisponibilidadeRecurso) ||
        r.idMotivoIndisponibilidadeRecurso ||
        'SEM_MOTIVO';
      const desc =
        r.motivoIndisponibilidadeDescricao ||
        obterDescricaoMotivoIndisponibilidade(cod) ||
        (cod === 'SEM_MOTIVO' ? 'MOTIVO NAO INFORMADO' : `Motivo #${cod}`);
      const chave = desc.toUpperCase();
      const motivoFaltaEfetivo = cod === '48' || chave === 'FALTA DE EFETIVO';
      const atual = motivosIndispMap.get(chave) || {
        codigo: cod,
        descricao: desc,
        total: 0,
        viaturas: 0,
        efetivo: 0,
        bm: 0,
        bmMilitares: 0,
        brigadistas: 0,
        isFaltaEfetivo: motivoFaltaEfetivo,
      };
      if (motivoFaltaEfetivo) {
        atual.isFaltaEfetivo = true;
      }
      if (cod !== 'SEM_MOTIVO' && !atual.codigo.split(', ').includes(cod)) {
        atual.codigo = atual.codigo === 'SEM_MOTIVO' ? cod : `${atual.codigo}, ${cod}`;
      }
      atual.total++;
      if (cat === 'VTR') {
        atual.viaturas++;
      } else {
        atual.efetivo++;
        if (cat === 'BM') {
          atual.bm++;
          bmIndispPorMotivo.push({ chaveMotivo: chave, membros: membrosBmRecurso });
        } else {
          atual.brigadistas++;
        }
      }
      motivosIndispMap.set(chave, atual);
    }
  }

  let militaresEmServicoDisponiveis = 0;
  let militaresEmServicoEmCampo = 0;
  let militaresRecursoBmServico = 0;
  let militaresRecursoBmDisponiveis = 0;
  let militaresRecursoBmEmCampo = 0;
  let militaresEmViaturaServico = 0;
  let militaresEmViaturaDisponiveis = 0;
  let militaresEmViaturaEmCampo = 0;

  for (const item of militaresServicoMap.values()) {
    if (item.sit === 'E') militaresEmServicoEmCampo++;
    else militaresEmServicoDisponiveis++;

    if (item.origem === 'VTR') {
      militaresEmViaturaServico++;
      if (item.sit === 'E') militaresEmViaturaEmCampo++;
      else militaresEmViaturaDisponiveis++;
    } else {
      militaresRecursoBmServico++;
      if (item.sit === 'E') militaresRecursoBmEmCampo++;
      else militaresRecursoBmDisponiveis++;
    }
  }

  let militaresIndisponiveisTotal = 0;
  let militaresIndisponiveisRecursoBm = 0;
  let militaresIndisponiveisEmViatura = 0;

  for (const [chavePessoa, origem] of militaresIndispMap.entries()) {
    // Caso o militar já esteja escalado como D ou E em outro registro, não conta como indisponível
    if (militaresServicoMap.has(chavePessoa)) {
      if (origem === 'BM') bmSobreposicaoServicoIndisp++;
      continue;
    }
    militaresIndisponiveisTotal++;
    if (origem === 'VTR') militaresIndisponiveisEmViatura++;
    else militaresIndisponiveisRecursoBm++;
  }

  // Atribui cada militar indisponível BM (já deduplicado e sem sobreposição D/E) ao motivo correspondente
  const bmIndispMotivoAtribuidoSet = new Set<string>();
  for (const item of bmIndispPorMotivo) {
    const motivoEntry = motivosIndispMap.get(item.chaveMotivo);
    if (!motivoEntry) continue;
    for (const m of item.membros) {
      if (militaresServicoMap.has(m.chavePessoa)) continue;
      if (bmIndispMotivoAtribuidoSet.has(m.chavePessoa)) continue;
      bmIndispMotivoAtribuidoSet.add(m.chavePessoa);
      motivoEntry.bmMilitares++;
    }
  }

  const ordemSituacaoAudit: Record<'I' | 'E' | 'D', number> = { I: 0, E: 1, D: 2 };
  equipesMultiMilitares.sort((a, b) => {
    const ordDiff = ordemSituacaoAudit[a.situacao] - ordemSituacaoAudit[b.situacao];
    if (ordDiff !== 0) return ordDiff;
    return b.qtdMilitares - a.qtdMilitares;
  });

  const militaresEmServicoTotal = militaresServicoMap.size;
  const viaturasTotal = viaturasEmCampo + viaturasDisponiveis + viaturasIndisponiveis;
  const viaturasIndisponiveisSemEfetivo = Math.max(
    0,
    viaturasIndisponiveis - viaturasRestricaoFaltaEfetivo
  );
  const bmTotal = bmEmCampo + bmDisponiveis + bmIndisponiveis;
  const brigadistasTotal = brigadistasEmCampo + brigadistasDisponiveis + brigadistasIndisponiveis;
  const efetivoTotal = bmTotal + brigadistasTotal;
  const efetivoEmCampo = bmEmCampo + brigadistasEmCampo;
  const efetivoDisponivel = bmDisponiveis + brigadistasDisponiveis;
  const efetivoIndisponivel = bmIndisponiveis + brigadistasIndisponiveis;

  return {
    totalBase: recursos.length,
    viaturasTotal,
    viaturasEmCampo,
    viaturasDisponiveis,
    viaturasIndisponiveis,
    viaturasRestricaoFaltaEfetivo,
    viaturasIndisponiveisSemEfetivo,
    bmTotal,
    bmEmCampo,
    bmDisponiveis,
    bmIndisponiveis,
    brigadistasTotal,
    brigadistasEmCampo,
    brigadistasDisponiveis,
    brigadistasIndisponiveis,
    efetivoTotal,
    efetivoEmCampo,
    efetivoDisponivel,
    efetivoIndisponivel,
    militaresEmServicoTotal,
    militaresEmServicoDisponiveis,
    militaresEmServicoEmCampo,
    militaresRecursoBmServico,
    militaresRecursoBmDisponiveis,
    militaresRecursoBmEmCampo,
    militaresEmViaturaServico,
    militaresEmViaturaDisponiveis,
    militaresEmViaturaEmCampo,
    militaresIndisponiveisTotal,
    militaresIndisponiveisRecursoBm,
    militaresIndisponiveisEmViatura,
    equipesMultiMilitares,
    bmSobreposicaoServicoIndisp,
    bmDuplicadosIndisp,
    bmDuplicadosServico,
    disponiveisTotal: viaturasDisponiveis + efetivoDisponivel,
    empenhadosTotal: viaturasEmCampo + efetivoEmCampo,
    indisponiveisTotal: viaturasIndisponiveis + efetivoIndisponivel,
    comRestricaoTotal:
      disponiveisComRestricao + indisponiveisComRestricao + empenhadosComRestricao,
    viaturasComRestricao,
    viaturasAtivasComRestricao,
    efetivoComRestricao,
    efetivoAtivoComRestricao,
    disponiveisComRestricao,
    indisponiveisComRestricao,
    empenhadosComRestricao,
    comExpiracaoTotal,
    viaturasComExpiracao,
    efetivoComExpiracao,
    motivosIndisponibilidade: Array.from(motivosIndispMap.values()).sort(
      (a, b) => b.total - a.total
    ),
    motivosRestricao: Array.from(motivosRestrMap.values()).sort((a, b) => b.total - a.total),
  };
}

// ==========================================
// EXTRATOR RESILIENTE DE CHAMADAS DO ENVELOPE CAD
// ==========================================

export function extrairChamadasDeJson(raw: any): any[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;

  // 1. Envelope oficial CBMMG retornado pelo Proxy Nginx:
  // raw.chamadas_ativas.dados.response.dadosVigentesChamadas.dadosVigentesChamadaV1
  if (raw.chamadas_ativas) {
    const ca = raw.chamadas_ativas;
    const resp = ca?.dados?.response || ca?.response || ca?.dados || ca;
    const vigentes = resp?.dadosVigentesChamadas?.dadosVigentesChamadaV1 || resp?.chamadas;
    if (Array.isArray(vigentes)) return vigentes;
    if (vigentes && typeof vigentes === 'object') return [vigentes];
    if (Array.isArray(resp)) return resp;
  }

  // 2. Variante direta dados.response.dadosVigentesChamadas.dadosVigentesChamadaV1
  if (raw.dados?.response?.dadosVigentesChamadas?.dadosVigentesChamadaV1) {
    const lista = raw.dados.response.dadosVigentesChamadas.dadosVigentesChamadaV1;
    return Array.isArray(lista) ? lista : [lista];
  }

  // 3. Variante response.dadosVigentesChamadas.dadosVigentesChamadaV1
  if (raw.response?.dadosVigentesChamadas?.dadosVigentesChamadaV1) {
    const lista = raw.response.dadosVigentesChamadas.dadosVigentesChamadaV1;
    return Array.isArray(lista) ? lista : [lista];
  }

  // 4. Variante dadosVigentesChamadas.dadosVigentesChamadaV1 na raiz
  if (raw.dadosVigentesChamadas?.dadosVigentesChamadaV1) {
    const lista = raw.dadosVigentesChamadas.dadosVigentesChamadaV1;
    return Array.isArray(lista) ? lista : [lista];
  }

  // 5. GeoJSON FeatureCollection
  if (Array.isArray(raw.features)) {
    return raw.features.map((feat: any) => {
      const props = feat.properties || {};
      if (feat.geometry && feat.geometry.type === 'Point' && Array.isArray(feat.geometry.coordinates)) {
        props.longitude = feat.geometry.coordinates[0];
        props.latitude = feat.geometry.coordinates[1];
      }
      return props;
    });
  }

  // 6. Chaves comuns
  if (Array.isArray(raw.chamadas)) return raw.chamadas;
  if (raw.chamadas && typeof raw.chamadas === 'object' && Array.isArray(raw.chamadas.dados)) {
    return raw.chamadas.dados;
  }
  if (Array.isArray(raw.dados)) return raw.dados;
  if (Array.isArray(raw.ativas)) return raw.ativas;
  if (Array.isArray(raw.ocorrencias)) return raw.ocorrencias;

  // 7. Varredura profunda
  for (const k of Object.keys(raw)) {
    const val = raw[k];
    if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object') {
      const primeiro = val[0];
      if (
        primeiro.id ||
        primeiro.numeroChamada ||
        primeiro.idChamada ||
        primeiro.numeroOcorrencia ||
        primeiro.municipio ||
        primeiro.codigoSituacaoChamada
      ) {
        return val;
      }
    }
  }

  return [];
}

// ==========================================
// MAPEAMENTO COMPLETO DE MUNICÍPIOS PARA COB E BBM
// ==========================================

const MUNICIPIOS_MG_COB_BBM: Record<string, { cob: string; bbm: string; ciaInd?: string }> = {
  // 1º COB - RMBH e Região Central / Centro-Oeste
  'BELO HORIZONTE': { cob: '1º COB', bbm: '1º BBM' },
  'NOVA LIMA': { cob: '1º COB', bbm: '1º BBM' },
  'RAPOSOS': { cob: '1º COB', bbm: '1º BBM' },
  'RIO ACIMA': { cob: '1º COB', bbm: '1º BBM' },
  'OURO PRETO': { cob: '1º COB', bbm: '1º BBM' },
  'MARIANA': { cob: '1º COB', bbm: '1º BBM' },
  'ITABIRITO': { cob: '1º COB', bbm: '1º BBM' },
  'MOEDA': { cob: '1º COB', bbm: '1º BBM' },
  'CONTAGEM': { cob: '1º COB', bbm: '2º BBM' },
  'BETIM': { cob: '1º COB', bbm: '2º BBM' },
  'IBIRITE': { cob: '1º COB', bbm: '2º BBM' },
  'BRUMADINHO': { cob: '1º COB', bbm: '2º BBM' },
  'SARZEDO': { cob: '1º COB', bbm: '2º BBM' },
  'MARIO CAMPOS': { cob: '1º COB', bbm: '2º BBM' },
  'SAO JOAQUIM DE BICAS': { cob: '1º COB', bbm: '2º BBM' },
  'IGARAPE': { cob: '1º COB', bbm: '2º BBM' },
  'JUATUBA': { cob: '1º COB', bbm: '2º BBM' },
  'MATEUS LEME': { cob: '1º COB', bbm: '2º BBM' },
  'ESMERALDAS': { cob: '1º COB', bbm: '2º BBM' },
  'RIBEIRAO DAS NEVES': { cob: '1º COB', bbm: '2º BBM' },
  'BONFIM': { cob: '1º COB', bbm: '2º BBM' },
  'SANTA LUZIA': { cob: '1º COB', bbm: '3º BBM' },
  'VESPASIANO': { cob: '1º COB', bbm: '3º BBM' },
  'LAGOA SANTA': { cob: '1º COB', bbm: '3º BBM' },
  'PEDRO LEOPOLDO': { cob: '1º COB', bbm: '3º BBM' },
  'CONFINS': { cob: '1º COB', bbm: '3º BBM' },
  'SAO JOSE DA LAPA': { cob: '1º COB', bbm: '3º BBM' },
  'SABARA': { cob: '1º COB', bbm: '3º BBM' },
  'CAETE': { cob: '1º COB', bbm: '3º BBM' },
  'NOVA UNIAO': { cob: '1º COB', bbm: '3º BBM' },
  'JABOTICATUBAS': { cob: '1º COB', bbm: '3º BBM' },
  'SETE LAGOAS': { cob: '1º COB', bbm: '3º BBM', ciaInd: '5ª Cia Ind' },
  'CURVELO': { cob: '1º COB', bbm: '3º BBM', ciaInd: '5ª Cia Ind' },
  'BALDIM': { cob: '1º COB', bbm: '3º BBM', ciaInd: '5ª Cia Ind' },
  'CACHOEIRA DA PRATA': { cob: '1º COB', bbm: '3º BBM', ciaInd: '5ª Cia Ind' },
  'PRUDENTE DE MORAIS': { cob: '1º COB', bbm: '3º BBM', ciaInd: '5ª Cia Ind' },
  'CORINTO': { cob: '1º COB', bbm: '3º BBM', ciaInd: '5ª Cia Ind' },
  'INIMUTABA': { cob: '1º COB', bbm: '3º BBM', ciaInd: '5ª Cia Ind' },
  'DIVINOPOLIS': { cob: '1º COB', bbm: '10º BBM' },
  'ITAUNA': { cob: '1º COB', bbm: '10º BBM' },
  'PARA DE MINAS': { cob: '1º COB', bbm: '10º BBM' },
  'NOVA SERRANA': { cob: '1º COB', bbm: '10º BBM' },
  'BOM DESPACHO': { cob: '1º COB', bbm: '10º BBM' },
  'FORMIGA': { cob: '1º COB', bbm: '10º BBM' },
  'ARCOS': { cob: '1º COB', bbm: '10º BBM' },
  'CAMPO BELO': { cob: '1º COB', bbm: '10º BBM' },
  'OLIVEIRA': { cob: '1º COB', bbm: '10º BBM' },
  'SANTO ANTONIO DO MONTE': { cob: '1º COB', bbm: '10º BBM' },
  'SANTO ANT DO AMPARO': { cob: '1º COB', bbm: '10º BBM' },
  'SANTO ANTONIO DO AMPARO': { cob: '1º COB', bbm: '10º BBM' },
  'CARMO DO CAJURU': { cob: '1º COB', bbm: '10º BBM' },
  'CARMO DA MATA': { cob: '1º COB', bbm: '10º BBM' },
  'CARMOPOLIS DE MINAS': { cob: '1º COB', bbm: '10º BBM' },
  'CLAUDIO': { cob: '1º COB', bbm: '10º BBM' },
  'LAGOA DA PRATA': { cob: '1º COB', bbm: '10º BBM' },
  'DORES DO INDAIA': { cob: '1º COB', bbm: '10º BBM' },
  'PITANGUI': { cob: '1º COB', bbm: '10º BBM' },
  'POMPEU': { cob: '1º COB', bbm: '10º BBM' },
  'CANA VERDE': { cob: '1º COB', bbm: '10º BBM' },
  'CANDEIAS': { cob: '1º COB', bbm: '10º BBM' },
  'MARTINHO CAMPOS': { cob: '1º COB', bbm: '10º BBM' },
  'PASSA TEMPO': { cob: '1º COB', bbm: '10º BBM' },
  'CORREGO DANTA': { cob: '1º COB', bbm: '10º BBM' },

  // 2º COB - Triângulo Mineiro, Alto Paranaíba e Noroeste
  'UBERLANDIA': { cob: '2º COB', bbm: '5º BBM' },
  'ARAGUARI': { cob: '2º COB', bbm: '5º BBM' },
  'ITUIUTABA': { cob: '2º COB', bbm: '5º BBM' },
  'TUPACIGUARA': { cob: '2º COB', bbm: '5º BBM' },
  'CAMPINA VERDE': { cob: '2º COB', bbm: '5º BBM' },
  'PRATA': { cob: '2º COB', bbm: '5º BBM' },
  'SANTA VITORIA': { cob: '2º COB', bbm: '5º BBM' },
  'UBERABA': { cob: '2º COB', bbm: '8º BBM' },
  'ARAXA': { cob: '2º COB', bbm: '8º BBM' },
  'FRUTAL': { cob: '2º COB', bbm: '8º BBM' },
  'SACRAMENTO': { cob: '2º COB', bbm: '8º BBM' },
  'CONCEICAO DAS ALAGOAS': { cob: '2º COB', bbm: '8º BBM' },
  'ITURAMA': { cob: '2º COB', bbm: '8º BBM' },
  'CAMPOS ALTOS': { cob: '2º COB', bbm: '8º BBM' },
  'PRATINHA': { cob: '2º COB', bbm: '8º BBM' },
  'PATOS DE MINAS': { cob: '2º COB', bbm: '12º BBM' },
  'PATROCINIO': { cob: '2º COB', bbm: '12º BBM' },
  'MONTE CARMELO': { cob: '2º COB', bbm: '12º BBM' },
  'COROMANDEL': { cob: '2º COB', bbm: '12º BBM' },
  'SAO GOTARDO': { cob: '2º COB', bbm: '12º BBM' },
  'CARMO DO PARANAIBA': { cob: '2º COB', bbm: '12º BBM' },
  'RIO PARANAIBA': { cob: '2º COB', bbm: '12º BBM' },
  'UNAI': { cob: '2º COB', bbm: '12º BBM' },
  'PARACATU': { cob: '2º COB', bbm: '12º BBM' },
  'JOAO PINHEIRO': { cob: '2º COB', bbm: '12º BBM' },
  'VAZANTE': { cob: '2º COB', bbm: '12º BBM' },
  'BURITIS': { cob: '2º COB', bbm: '12º BBM' },
  'PRESIDENTE OLEGARIO': { cob: '2º COB', bbm: '12º BBM' },

  // 3º COB - Zona da Mata e Campo das Vertentes
  'JUIZ DE FORA': { cob: '3º COB', bbm: '4º BBM' },
  'UBA': { cob: '3º COB', bbm: '4º BBM' },
  'MURIAE': { cob: '3º COB', bbm: '4º BBM' },
  'VICOSA': { cob: '3º COB', bbm: '4º BBM' },
  'LEOPOLDINA': { cob: '3º COB', bbm: '4º BBM' },
  'CATAGUASES': { cob: '3º COB', bbm: '4º BBM' },
  'ALEM PARAIBA': { cob: '3º COB', bbm: '4º BBM' },
  'SANTOS DUMONT': { cob: '3º COB', bbm: '4º BBM' },
  'ASTOLFO DUTRA': { cob: '3º COB', bbm: '4º BBM' },
  'BARBACENA': { cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind' },
  'SAO JOAO DEL-REI': { cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind' },
  'SAO JOAO DEL REI': { cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind' },
  'CONSELHEIRO LAFAIETE': { cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind' },
  'CONGONHAS': { cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind' },
  'OURO BRANCO': { cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind' },
  'CARANDAI': { cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind' },
  'TIRADENTES': { cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind' },
  'BARROSO': { cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind' },
  'SANTA CRUZ DE MINAS': { cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind' },
  'SAO TIAGO': { cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind' },
  'NAZARENO': { cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind' },

  // 4º COB - Norte de Minas e Jequitinhonha Superior
  'MONTES CLAROS': { cob: '4º COB', bbm: '7º BBM' },
  'JANUARIA': { cob: '4º COB', bbm: '7º BBM' },
  'JANAUBA': { cob: '4º COB', bbm: '7º BBM' },
  'SALINAS': { cob: '4º COB', bbm: '7º BBM' },
  'BOCAIUVA': { cob: '4º COB', bbm: '7º BBM' },
  'FRANCISCO SA': { cob: '4º COB', bbm: '7º BBM' },
  'SAO FRANCISCO': { cob: '4º COB', bbm: '7º BBM' },
  'BRASILIA DE MINAS': { cob: '4º COB', bbm: '7º BBM' },
  'BOTUMIRIM': { cob: '4º COB', bbm: '7º BBM' },
  'BONITO DE MINAS': { cob: '4º COB', bbm: '7º BBM' },
  'RIO PARDO DE MINAS': { cob: '4º COB', bbm: '7º BBM' },
  'SANTA CRUZ DE SALINAS': { cob: '4º COB', bbm: '7º BBM' },
  'MATO VERDE': { cob: '4º COB', bbm: '7º BBM' },
  'CLARO DOS POCOES': { cob: '4º COB', bbm: '7º BBM' },
  'DIAMANTINA': { cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind' },
  'PIRAPORA': { cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind' },
  'BURITIZEIRO': { cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind' },
  'VARZEA DA PALMA': { cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind' },
  'LASSANCE': { cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind' },
  'TRES MARIAS': { cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind' },
  'BUENOPOLIS': { cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind' },
  'CAPELINHA': { cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind' },
  'CARBONITA': { cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind' },
  'CONCEICAO DO MATO DENTRO': { cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind' },
  'SERRO': { cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind' },
  'FELICIO DOS SANTOS': { cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind' },

  // 5º COB - Leste de Minas e Vale do Aço
  'GOVERNADOR VALADARES': { cob: '5º COB', bbm: '6º BBM' },
  'TEOFILO OTONI': { cob: '5º COB', bbm: '6º BBM' },
  'GUANHAES': { cob: '5º COB', bbm: '6º BBM' },
  'ALMENARA': { cob: '5º COB', bbm: '6º BBM' },
  'NANUQUE': { cob: '5º COB', bbm: '6º BBM' },
  'AIMORES': { cob: '5º COB', bbm: '6º BBM' },
  'RESPLENDOR': { cob: '5º COB', bbm: '6º BBM' },
  'MANTENA': { cob: '5º COB', bbm: '6º BBM' },
  'ARACUAI': { cob: '5º COB', bbm: '6º BBM' },
  'ITAOBIM': { cob: '5º COB', bbm: '6º BBM' },
  'SAO JOAO EVANGELISTA': { cob: '5º COB', bbm: '6º BBM' },
  'CONSELHEIRO PENA': { cob: '5º COB', bbm: '6º BBM' },
  'COROACI': { cob: '5º COB', bbm: '6º BBM' },
  'ITUETA': { cob: '5º COB', bbm: '6º BBM' },
  'LADAINHA': { cob: '5º COB', bbm: '6º BBM' },
  'IPATINGA': { cob: '5º COB', bbm: '11º BBM' },
  'CORONEL FABRICIANO': { cob: '5º COB', bbm: '11º BBM' },
  'TIMOTEO': { cob: '5º COB', bbm: '11º BBM' },
  'ITABIRA': { cob: '5º COB', bbm: '11º BBM' },
  'JOAO MONLEVADE': { cob: '5º COB', bbm: '11º BBM' },
  'BOM JESUS DO AMPARO': { cob: '5º COB', bbm: '11º BBM' },
  'SAO GONCALO DO RIO ABAIXO': { cob: '5º COB', bbm: '11º BBM' },
  'SAO G DO RIO ABAIXO': { cob: '5º COB', bbm: '11º BBM' },
  'CARATINGA': { cob: '5º COB', bbm: '11º BBM' },
  'MANHUACU': { cob: '5º COB', bbm: '11º BBM' },
  'PONTE NOVA': { cob: '5º COB', bbm: '11º BBM' },
  'SANTANA DO PARAISO': { cob: '5º COB', bbm: '11º BBM' },
  'MARLIERIA': { cob: '5º COB', bbm: '11º BBM' },
  'DIONISIO': { cob: '5º COB', bbm: '11º BBM' },
  'RIO CASCA': { cob: '5º COB', bbm: '11º BBM' },
  'ITAMBE DO MATO DENTRO': { cob: '5º COB', bbm: '11º BBM' },
  'CATAS ALTAS': { cob: '5º COB', bbm: '11º BBM' },

  // 6º COB - Sul de Minas
  'VARGINHA': { cob: '6º COB', bbm: '9º BBM' },
  'LAVRAS': { cob: '6º COB', bbm: '9º BBM' },
  'TRES CORACOES': { cob: '6º COB', bbm: '9º BBM' },
  'SAO LOURENCO': { cob: '6º COB', bbm: '9º BBM' },
  'BOA ESPERANCA': { cob: '6º COB', bbm: '9º BBM' },
  'TRES PONTAS': { cob: '6º COB', bbm: '9º BBM' },
  'POCOS DE CALDAS': { cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind' },
  'ANDRADAS': { cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind' },
  'PASSOS': { cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind' },
  'ALFENAS': { cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind' },
  'GUAXUPE': { cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind' },
  'SAO SEBASTIAO DO PARAISO': { cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind' },
  'SAO SEBASTIAO PARAISO': { cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind' },
  'PIUMHI': { cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind' },
  'MACHADO': { cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind' },
  'CASSIA': { cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind' },
  'ITAU DE MINAS': { cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind' },
  'GUAPE': { cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind' },
  'POUSO ALEGRE': { cob: '6º COB', bbm: '9º BBM', ciaInd: '7ª Cia Ind' },
  'ITAJUBA': { cob: '6º COB', bbm: '9º BBM', ciaInd: '7ª Cia Ind' },
  'EXTREMA': { cob: '6º COB', bbm: '9º BBM', ciaInd: '7ª Cia Ind' },
  'CAMBUI': { cob: '6º COB', bbm: '9º BBM', ciaInd: '7ª Cia Ind' },
  'SANTA RITA DO SAPUCAI': { cob: '6º COB', bbm: '9º BBM', ciaInd: '7ª Cia Ind' },
  'MARIA DA FE': { cob: '6º COB', bbm: '9º BBM', ciaInd: '7ª Cia Ind' },
  'OURO FINO': { cob: '6º COB', bbm: '9º BBM', ciaInd: '7ª Cia Ind' },
  'PARAISOPOLIS': { cob: '6º COB', bbm: '9º BBM', ciaInd: '7ª Cia Ind' },
};

const BBM_PARA_COB: Record<string, string> = {
  '1º BBM': '1º COB',
  '2º BBM': '1º COB',
  '3º BBM': '1º COB',
  '10º BBM': '1º COB',
  'BEMAD': 'CEB',
  'BOA': 'CEB',
  'CEB': 'CEB',
  '5º BBM': '2º COB',
  '8º BBM': '2º COB',
  '12º BBM': '2º COB',
  '4º BBM': '3º COB',
  '7º BBM': '4º COB',
  '6º BBM': '5º COB',
  '11º BBM': '5º COB',
  '9º BBM': '6º COB',
};

const CIA_IND_INFO: Record<string, { cob: string; bbm: string; ciaInd: string }> = {
  '1': { cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind' },
  '2': { cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind' },
  '5': { cob: '1º COB', bbm: '3º BBM', ciaInd: '5ª Cia Ind' },
  '6': { cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind' },
  '7': { cob: '6º COB', bbm: '9º BBM', ciaInd: '7ª Cia Ind' },
};

function interpretarDescricaoUnidadeCad(descricao: string): {
  cob?: string;
  bbm?: string;
  ciaInd?: string;
  subunidade?: string;
  semAreaDefinida?: boolean;
  hintBbm?: string;
  nomeUnidade: string;
} {
  const desc = (descricao || '').trim();
  const up = normalizarTexto(desc);

  // 1. Comando Operacional regional explícito (deve vir antes de BOA para não confundir "SERRA BOA ESPERANCA")
  const cobMatch = up.match(/^(\d)\s*COB\b/);
  if (cobMatch) {
    return { cob: `${cobMatch[1]}º COB`, nomeUnidade: desc };
  }

  // 2. Batalhões territoriais (1BBM..12BBM)
  const bbmMatch = up.match(/^(\d{1,2})\s*(?:º\s*)?BBM\b/);
  if (bbmMatch) {
    const num = bbmMatch[1];
    const bbm = `${num}º BBM`;
    const cob = BBM_PARA_COB[bbm];
    return { cob, bbm, nomeUnidade: desc };
  }

  // 3. Companhias Independentes territoriais (1CIA IND..7CIA IND)
  const ciaMatch = up.match(/^(\d{1,2})\s*(?:ª\s*)?CIA\s*IND\b/);
  if (ciaMatch && CIA_IND_INFO[ciaMatch[1]]) {
    const info = CIA_IND_INFO[ciaMatch[1]];
    return { cob: info.cob, bbm: info.bbm, ciaInd: info.ciaInd, nomeUnidade: desc };
  }

  // 4. CEB - Comando Especializado de Bombeiros e suas Unidades/Subunidades (sem área territorial fixa)
  if (up.startsWith('BEMAD')) {
    return { cob: 'CEB', bbm: 'BEMAD', semAreaDefinida: true, nomeUnidade: desc };
  }

  if (up.startsWith('BOA')) {
    // Identifica subunidades CEOA do BOA (ex: BOA/1CIA OPERACOES AEREAS, BOA/6CIA ESP OPE AE, BOA/2CIA E O A, BOA/3CEOA)
    const ceoaSubMatch = up.match(/^BOA\/\s*(\d)\s*(?:ª\s*)?(?:CIA|CEOA|E\s*O\s*A)\b/);
    const subunidade = ceoaSubMatch ? `${ceoaSubMatch[1]}ª CEOA` : undefined;
    return { cob: 'CEB', bbm: 'BOA', subunidade, semAreaDefinida: true, nomeUnidade: desc };
  }

  const ceoaDiretoMatch = up.match(/^(\d)\s*(?:ª\s*)?CEOA\b/);
  if (ceoaDiretoMatch) {
    return {
      cob: 'CEB',
      bbm: 'BOA',
      subunidade: `${ceoaDiretoMatch[1]}ª CEOA`,
      semAreaDefinida: true,
      nomeUnidade: desc,
    };
  }
  if (up.startsWith('CEOA')) {
    return { cob: 'CEB', bbm: 'BOA', subunidade: 'CEOA', semAreaDefinida: true, nomeUnidade: desc };
  }

  if (up.startsWith('CEB')) {
    return { cob: 'CEB', bbm: 'CEB', semAreaDefinida: true, nomeUnidade: desc };
  }

  const catSubsec = up.match(/^CAT\/.*SUBSEC VISTORIA\s*(\d)\b/);
  if (catSubsec && ['1', '2', '3'].includes(catSubsec[1])) {
    return { cob: '1º COB', hintBbm: `${catSubsec[1]}º BBM`, nomeUnidade: desc };
  }

  return { nomeUnidade: desc };
}

function resolverAreaTerritorial(params: {
  municipio?: string;
  latitude?: number | null;
  longitude?: number | null;
  cobRestrito?: string;
}): { areaCob?: string; areaBbm?: string; areaCiaInd?: string } {
  const munNorm = normalizarTexto(params.municipio || '');
  const unidadesTerritoriais = UNIDADES_SERVICO_CBMMG.filter((u) => !u.semAreaDefinida && u.cob !== 'CEB');

  const munMatch =
    MUNICIPIOS_MG_COB_BBM[munNorm] ||
    (() => {
      const u = unidadesTerritoriais.find((item) => normalizarTexto(item.municipioSede) === munNorm);
      return u ? { cob: u.cob, bbm: u.bbm, ciaInd: u.ciaInd } : undefined;
    })();

  if (munMatch && (!params.cobRestrito || params.cobRestrito === munMatch.cob)) {
    return {
      areaCob: munMatch.cob,
      areaBbm: munMatch.bbm,
      areaCiaInd: munMatch.ciaInd,
    };
  }

  if (params.latitude != null && params.longitude != null) {
    const candidatas = params.cobRestrito
      ? unidadesTerritoriais.filter(
          (u) => u.cob === params.cobRestrito && u.latitudeSede != null && u.longitudeSede != null
        )
      : unidadesTerritoriais.filter((u) => u.latitudeSede != null && u.longitudeSede != null);
    const pool = candidatas.length > 0 ? candidatas : unidadesTerritoriais;
    let melhor = pool[0];
    let menorDist = Infinity;
    for (const u of pool) {
      if (u.latitudeSede == null || u.longitudeSede == null) continue;
      const dLat = params.latitude - u.latitudeSede;
      const dLng = params.longitude - u.longitudeSede;
      const d2 = dLat * dLat + dLng * dLng;
      if (d2 < menorDist) {
        menorDist = d2;
        melhor = u;
      }
    }
    if (melhor) {
      return {
        areaCob: params.cobRestrito || melhor.cob,
        areaBbm: melhor.bbm,
        areaCiaInd: melhor.ciaInd,
      };
    }
  }

  if (munMatch) {
    return {
      areaCob: munMatch.cob,
      areaBbm: munMatch.bbm,
      areaCiaInd: munMatch.ciaInd,
    };
  }

  return {};
}

function resolverUnidadeCbmmg(params: {
  idUnidadeServico?: string | number;
  recursos?: RecursoEmpenhado[];
  municipio?: string;
  latitude?: number | null;
  longitude?: number | null;
  cobAtual?: string;
  bbmAtual?: string;
  ciaIndAtual?: string;
  subunidadeAtual?: string;
  nomeUnidadeAtual?: string;
}): {
  cob: string;
  bbm: string;
  ciaInd?: string;
  subunidade?: string;
  semAreaDefinida?: boolean;
  areaCob?: string;
  areaBbm?: string;
  areaCiaInd?: string;
  unidadesApoio?: { cob: string; bbm: string; ciaInd?: string; subunidade?: string }[];
  nomeUnidade: string;
} {
  let cob = '';
  let bbm = '';
  let ciaInd: string | undefined = undefined;
  let subunidade: string | undefined = undefined;
  let semAreaDefinida = false;
  let nomeUnidade = '';
  let hintBbm = '';

  // Área territorial real onde o fato aconteceu (exclusiva dos COBs/BBMs/Cias Ind regionais)
  const areaTerritorial = resolverAreaTerritorial({
    municipio: params.municipio,
    latitude: params.latitude,
    longitude: params.longitude,
  });

  // Camada 1: Tabela oficial CAD /dados-auxiliares/unidades-servico via idUnidadeServico
  const cadUnidade = obterUnidadeCadPorId(params.idUnidadeServico);
  if (cadUnidade) {
    const parsed = interpretarDescricaoUnidadeCad(cadUnidade.descricao);
    nomeUnidade = parsed.nomeUnidade;
    if (parsed.cob) cob = parsed.cob;
    if (parsed.bbm) bbm = parsed.bbm;
    if (parsed.ciaInd) ciaInd = parsed.ciaInd;
    if (parsed.subunidade) subunidade = parsed.subunidade;
    if (parsed.semAreaDefinida) semAreaDefinida = true;
    if (parsed.hintBbm) hintBbm = parsed.hintBbm;
  } else if (
    params.cobAtual === 'CEB' ||
    ['BEMAD', 'BOA', 'CEB'].includes((params.bbmAtual || '').toUpperCase())
  ) {
    // Preserva classificação especializada (ex: dados mockados ou já identificados como CEB/BEMAD/BOA)
    const parsedAtual = interpretarDescricaoUnidadeCad(params.nomeUnidadeAtual || params.bbmAtual || '');
    cob = 'CEB';
    bbm = parsedAtual.bbm || params.bbmAtual || 'CEB';
    subunidade = parsedAtual.subunidade || params.subunidadeAtual;
    semAreaDefinida = true;
    nomeUnidade = params.nomeUnidadeAtual || '';
  }

  // Se veio unidade genérica do CEB (ex: CEB/GABINETE), refina para BEMAD ou BOA/CEOA se houver recurso deles
  if (bbm === 'CEB' && Array.isArray(params.recursos)) {
    for (const rec of params.recursos) {
      const uRec = obterUnidadeCadPorId(rec.idUnidadeServico);
      const parsedRec = uRec
        ? interpretarDescricaoUnidadeCad(uRec.descricao)
        : rec.unidadeNome
        ? interpretarDescricaoUnidadeCad(rec.unidadeNome)
        : null;
      if (parsedRec && (parsedRec.bbm === 'BEMAD' || parsedRec.bbm === 'BOA')) {
        bbm = parsedRec.bbm;
        subunidade = parsedRec.subunidade || subunidade;
        if (!nomeUnidade) nomeUnidade = parsedRec.nomeUnidade;
        break;
      }
    }
  }

  // Camada 1b: Se a unidade responsável for genérica (xCOB, CAT, ABM, COBOM), tenta o idUnidadeServico dos recursos empenhados
  if (!bbm && Array.isArray(params.recursos)) {
    let apoioEspecializadoFallback: ReturnType<typeof interpretarDescricaoUnidadeCad> | null = null;
    for (const rec of params.recursos) {
      const uRec = obterUnidadeCadPorId(rec.idUnidadeServico);
      const parsedRec = uRec
        ? interpretarDescricaoUnidadeCad(uRec.descricao)
        : rec.unidadeNome
        ? interpretarDescricaoUnidadeCad(rec.unidadeNome)
        : null;
      if (!parsedRec?.bbm) continue;

      if (!parsedRec.semAreaDefinida) {
        bbm = parsedRec.bbm;
        cob = cob || parsedRec.cob || BBM_PARA_COB[bbm] || '';
        ciaInd = ciaInd || parsedRec.ciaInd;
        if (!nomeUnidade) nomeUnidade = parsedRec.nomeUnidade;
        break;
      } else if (!apoioEspecializadoFallback) {
        apoioEspecializadoFallback = parsedRec;
      }
    }

    if (!bbm && apoioEspecializadoFallback?.bbm) {
      bbm = apoioEspecializadoFallback.bbm;
      cob = 'CEB';
      subunidade = apoioEspecializadoFallback.subunidade;
      semAreaDefinida = true;
      if (!nomeUnidade) nomeUnidade = apoioEspecializadoFallback.nomeUnidade;
    }
  }

  // Camada 2 & 3: Área territorial por município e coordenadas (para unidades genéricas/não resolvidas)
  if (!bbm) {
    const terr = cob && cob !== 'CEB'
      ? resolverAreaTerritorial({
          municipio: params.municipio,
          latitude: params.latitude,
          longitude: params.longitude,
          cobRestrito: cob,
        })
      : areaTerritorial;

    if (terr.areaBbm) {
      cob = cob || terr.areaCob || '';
      bbm = terr.areaBbm;
      ciaInd = ciaInd || terr.areaCiaInd;
    }
  }

  // Se ainda não resolveu BBM mas existe dica de Subseção de Vistoria CAT (1/2/3 BBM)
  if (!bbm && hintBbm) {
    bbm = hintBbm;
    cob = cob || BBM_PARA_COB[hintBbm] || '1º COB';
  }

  // Fallback final (apenas se nada existir, preservando eventual unidade pré-existente válida)
  if (!bbm && params.bbmAtual) {
    bbm = params.bbmAtual;
    cob = cob || params.cobAtual || BBM_PARA_COB[bbm] || '1º COB';
    ciaInd = ciaInd || params.ciaIndAtual;
    subunidade = subunidade || params.subunidadeAtual;
    if (cob === 'CEB') semAreaDefinida = true;
  }

  if (!bbm) {
    cob = cob || '1º COB';
    bbm = '1º BBM';
  }
  if (!cob) {
    cob = BBM_PARA_COB[bbm] || '1º COB';
  }
  if (cob === 'CEB') {
    semAreaDefinida = true;
    ciaInd = undefined;
  }

  // Identifica unidades distintas atuando em apoio via recursos empenhados (ex: BEMAD/BOA apoiando BBM local)
  const unidadesApoioMap = new Map<string, { cob: string; bbm: string; ciaInd?: string; subunidade?: string }>();
  if (Array.isArray(params.recursos)) {
    for (const rec of params.recursos) {
      const uRec = obterUnidadeCadPorId(rec.idUnidadeServico);
      const parsedRec = uRec
        ? interpretarDescricaoUnidadeCad(uRec.descricao)
        : rec.unidadeNome
        ? interpretarDescricaoUnidadeCad(rec.unidadeNome)
        : null;
      if (!parsedRec?.bbm) continue;
      const recCob = parsedRec.cob || BBM_PARA_COB[parsedRec.bbm] || '';
      const recBbm = parsedRec.bbm;
      const recCia = parsedRec.ciaInd;
      const recSub = parsedRec.subunidade;
      if (!recCob || !recBbm) continue;

      const mesmaUnidade =
        recCob === cob &&
        recBbm === bbm &&
        (recSub || '') === (subunidade || '') &&
        (recCia || '') === (ciaInd || '');

      if (!mesmaUnidade) {
        const chave = `${recCob}|${recBbm}|${recCia || ''}|${recSub || ''}`;
        if (!unidadesApoioMap.has(chave)) {
          unidadesApoioMap.set(chave, {
            cob: recCob,
            bbm: recBbm,
            ciaInd: recCia,
            subunidade: recSub,
          });
        }
      }
    }
  }
  const unidadesApoio = unidadesApoioMap.size > 0 ? Array.from(unidadesApoioMap.values()) : undefined;

  return {
    cob,
    bbm,
    ciaInd,
    subunidade,
    semAreaDefinida: semAreaDefinida || undefined,
    areaCob: areaTerritorial.areaCob || (!semAreaDefinida ? cob : undefined),
    areaBbm: areaTerritorial.areaBbm || (!semAreaDefinida ? bbm : undefined),
    areaCiaInd: areaTerritorial.areaCiaInd || (!semAreaDefinida ? ciaInd : undefined),
    unidadesApoio,
    nomeUnidade:
      nomeUnidade ||
      params.nomeUnidadeAtual ||
      `${[cob, bbm, subunidade || ciaInd].filter(Boolean).join(' • ')} - CBMMG`,
  };
}

function normalizarTexto(txt: string): string {
  return (txt || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

// ==========================================
// ENRIQUECIMENTO INTELIGENTE DE OCORRÊNCIAS
// ==========================================

export function enriquecerChamada(
  chamadaRaw: any,
  referenciaMs?: number,
  mapaRecursosPorId?: Map<string, RecursoCadAtivo>
): ChamadaAtiva {
  const r = chamadaRaw || {};

  // 1. Número e Identificador
  const idChamada = String(r.idChamada || r.id || r.numeroChamada || `CAD-${Math.floor(100000 + Math.random() * 900000)}`);
  const numeroOcorrencia = String(r.numeroChamada || r.numeroOcorrencia || r.numero || idChamada);

  // 2. Data e Tempo Decorrido (suporte a epoch em ms/segundos, BR dd/mm/yyyy e ISO)
  const refAgoraMs = referenciaMs && !isNaN(referenciaMs) && referenciaMs > 0 ? referenciaMs : Date.now();
  const rawData = r.dataHoraInclusao || r.dataHoraAbertura || r.dataAbertura || r.dataHora;
  const dataAberturaIso = parseDataCadParaIso(rawData) || new Date(refAgoraMs).toISOString();

  const timestampMs = new Date(dataAberturaIso).getTime();
  const tempoDecorridoMinutos = Math.max(1, Math.round((refAgoraMs - timestampMs) / 60000));

  // 3. Município e Endereço
  let municipio = (r.municipio || r.cidade || r.endereco?.municipio || 'BELO HORIZONTE').trim().toUpperCase();
  const logradouroCompleto = typeof r.endereco === 'string' ? r.endereco : (r.endereco?.logradouro || r.logradouro || 'Logradouro não informado');
  const referencia = r.referenciaLocalFato || r.endereco?.referencia || r.pontoReferencia || '';

  // 4. Coordenadas Geográficas (Parsing preciso de string para float com bounds de MG)
  let latitude: number | null = null;
  let longitude: number | null = null;

  const latRaw = r.latitude ?? r.lat;
  const lngRaw = r.longitude ?? r.lng ?? r.lon;

  if (latRaw !== undefined && latRaw !== null && latRaw !== '') {
    const latNum = typeof latRaw === 'number' ? latRaw : parseFloat(String(latRaw));
    if (!isNaN(latNum) && latNum >= -24.0 && latNum <= -13.0) {
      latitude = latNum;
    }
  }

  if (lngRaw !== undefined && lngRaw !== null && lngRaw !== '') {
    const lngNum = typeof lngRaw === 'number' ? lngRaw : parseFloat(String(lngRaw));
    if (!isNaN(lngNum) && lngNum >= -53.0 && lngNum <= -38.0) {
      longitude = lngNum;
    }
  }

  const temCoordenada = r.temCoordenada === 'true' || r.temCoordenada === true;
  const latitudeOriginal = latitude;
  const longitudeOriginal = longitude;

  // 5. Histórico de Observações
  const historicoRaw =
    r.dadosVigentesHistoricosChamada?.dadosVigentesHistoricoChamadaV1 ||
    r.historicoObservacoes ||
    r.observacoes ||
    [];
  const listaHistoricos = Array.isArray(historicoRaw) ? historicoRaw : [historicoRaw];
  const historicosDesc = listaHistoricos
    .map((h: any) => (typeof h === 'string' ? h : h?.descricao))
    .filter(Boolean);
  const textoHistoricoUnificado = historicosDesc.join(' ').toUpperCase();

  // 6. Resolução Inteligente da Natureza e Grupo (Padrão Oficial CBMMG SIDS)
  let idNatureza = r.idNatureza;
  let codigoNatureza = r.codigoNatureza || '';
  let codigoNaturezaRaw = '';
  let descricaoNatureza = r.descricaoNatureza || '';
  let grupoNatureza = r.grupoNatureza || '';
  let prioridade = r.prioridade || 'Média';
  let codigoPrioridadeCad: string | undefined = undefined;
  let tentado = false;
  let naturezaAtividade: boolean | undefined = undefined;
  let letraGrupoNatureza = '';
  let categoriaNatureza = '';

  // Extrair do bloco dadosVigentesNaturezasChamada da API CAD
  const natsBloco = r.dadosVigentesNaturezasChamada?.dadosVigentesNaturezaChamadaV1;
  const listaNats = Array.isArray(natsBloco) ? natsBloco : natsBloco ? [natsBloco] : [];

  if (listaNats.length > 0) {
    const primeiraNat = listaNats[0];
    if (primeiraNat.idNatureza) idNatureza = primeiraNat.idNatureza;
    if (primeiraNat.codigoNatureza) codigoNatureza = primeiraNat.codigoNatureza;
    if (primeiraNat.codigo) codigoNatureza = codigoNatureza || primeiraNat.codigo;
    if (primeiraNat.descricaoNatureza) descricaoNatureza = primeiraNat.descricaoNatureza;
    if (primeiraNat.descricao) descricaoNatureza = descricaoNatureza || primeiraNat.descricao;
    if (primeiraNat.tentado !== undefined) {
      tentado = primeiraNat.tentado === 'true' || primeiraNat.tentado === true;
    }
    if (primeiraNat.codigoPrioridade) {
      codigoPrioridadeCad = String(primeiraNat.codigoPrioridade);
    }
    if (primeiraNat.codigoPrioridade === '1') prioridade = 'Alta';
    else if (primeiraNat.codigoPrioridade === '2') prioridade = 'Alta';
    else if (primeiraNat.codigoPrioridade === '3') prioridade = 'Média';
    else if (primeiraNat.codigoPrioridade === '4') prioridade = 'Baixa';
  }

  // 1º: Consultar na tabela oficial de naturezas CAD (GET /dados-auxiliares/naturezas com 2.245 itens)
  const cadOficial = (idNatureza ? obterNaturezaCadPorId(idNatureza) : undefined) ||
                     (codigoNatureza ? obterNaturezaCadPorCodigo(codigoNatureza) : undefined);

  if (cadOficial) {
    codigoNaturezaRaw = cadOficial.codigo.toUpperCase();
    codigoNatureza = formatarCodigoNatureza(cadOficial.codigo);
    descricaoNatureza = cadOficial.descricao;
    if (!codigoPrioridadeCad && cadOficial.codigoPrioridade) {
      codigoPrioridadeCad = String(cadOficial.codigoPrioridade);
    }
    if (cadOficial.atividade !== undefined) {
      naturezaAtividade = Boolean(cadOficial.atividade);
    }
    if (cadOficial.codigoPrioridade === '1' || cadOficial.codigoPrioridade === '2') {
      prioridade = 'Alta';
    } else if (cadOficial.codigoPrioridade === '3') {
      prioridade = 'Média';
    } else if (cadOficial.codigoPrioridade === '4') {
      prioridade = 'Baixa';
    }
    letraGrupoNatureza = cadOficial.codigo.charAt(0).toUpperCase();
    const grupoDef = GRUPOS_NATUREZAS_CBMMG[letraGrupoNatureza];
    if (grupoDef) {
      grupoNatureza = grupoDef.rotuloCompleto;
      categoriaNatureza = grupoDef.categoria;
    } else {
      grupoNatureza = `${letraGrupoNatureza} - OUTRAS NATUREZAS SIDS / INTEGRADAS`;
      categoriaNatureza = 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS';
    }
  } else if (codigoNatureza) {
    // 2º: Catálogo auxiliar local CBMMG
    const codNorm = codigoNatureza.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const natCatalogo = CATALOGO_NATUREZAS_CBMMG.find((n) => {
      const nCodNorm = n.codigo.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      return nCodNorm === codNorm || n.codigo.toUpperCase() === codigoNatureza.toUpperCase();
    });
    if (natCatalogo) {
      descricaoNatureza = descricaoNatureza || natCatalogo.descricao;
      grupoNatureza = natCatalogo.grupo;
      letraGrupoNatureza = natCatalogo.letraGrupo || codigoNatureza.charAt(0).toUpperCase();
      categoriaNatureza = natCatalogo.categoria || '';
    }
  } else if (idNatureza) {
    const natCatalogo = CATALOGO_NATUREZAS_CBMMG.find((n) => String(n.id) === String(idNatureza));
    if (natCatalogo) {
      descricaoNatureza = descricaoNatureza || natCatalogo.descricao;
      grupoNatureza = natCatalogo.grupo;
      codigoNatureza = natCatalogo.codigo;
      letraGrupoNatureza = natCatalogo.letraGrupo || codigoNatureza.charAt(0).toUpperCase();
      categoriaNatureza = natCatalogo.categoria || '';
    }
  }

  // Classificação semântica caso a descrição/código ainda não estejam mapeados
  if (!descricaoNatureza || descricaoNatureza === 'Atendimento Geral de Bombeiros' || !codigoNatureza) {
    if (textoHistoricoUnificado.includes('ABELHA') || textoHistoricoUnificado.includes('MARIMBONDO') || textoHistoricoUnificado.includes('VESPA') || textoHistoricoUnificado.includes('ENXAME')) {
      descricaoNatureza = 'Risco ou Ataque de Insetos / Abelhas';
      codigoNatureza = 'S04.002';
      letraGrupoNatureza = 'S';
    } else if (textoHistoricoUnificado.includes('ANIMAL') || textoHistoricoUnificado.includes('AVE') || textoHistoricoUnificado.includes('COBRA') || textoHistoricoUnificado.includes('SERPENTE') || textoHistoricoUnificado.includes('CACHORRO') || textoHistoricoUnificado.includes('GATO') || textoHistoricoUnificado.includes('CAVALO')) {
      descricaoNatureza = 'Captura ou Salvamento de Animal Silvestre / Serpente';
      codigoNatureza = 'S04.001';
      letraGrupoNatureza = 'S';
    } else if (textoHistoricoUnificado.includes('VEGETA') || textoHistoricoUnificado.includes('MATA') || textoHistoricoUnificado.includes('FLOREST') || textoHistoricoUnificado.includes('LOTE VAGO')) {
      descricaoNatureza = 'Incêndio em Vegetação / Florestal / Lote Vago';
      codigoNatureza = 'O01.001';
      letraGrupoNatureza = 'O';
      prioridade = 'Alta';
    } else if (textoHistoricoUnificado.includes('INCENDIO') || textoHistoricoUnificado.includes('FOGO') || textoHistoricoUnificado.includes('FUMACA')) {
      if (textoHistoricoUnificado.includes('VEICULO') || textoHistoricoUnificado.includes('CARRO') || textoHistoricoUnificado.includes('MOTO') || textoHistoricoUnificado.includes('CAMINHAO')) {
        descricaoNatureza = 'Incêndio em Veículo Automotor';
        codigoNatureza = 'O01.004';
      } else {
        descricaoNatureza = 'Incêndio em Edificação Residencial / Comercial';
        codigoNatureza = 'O01.002';
      }
      letraGrupoNatureza = 'O';
      prioridade = 'Alta';
    } else if (textoHistoricoUnificado.includes('COLISAO') || textoHistoricoUnificado.includes('ACIDENTE') || textoHistoricoUnificado.includes('CAPOTAMENTO') || textoHistoricoUnificado.includes('ATROPELAMENTO') || textoHistoricoUnificado.includes('FERRAGENS')) {
      descricaoNatureza = 'Acidente de Trânsito com Vítima Presa às Ferragens';
      codigoNatureza = 'S01.001';
      letraGrupoNatureza = 'S';
      prioridade = 'Alta';
    } else if (textoHistoricoUnificado.includes('ARVORE') || textoHistoricoUnificado.includes('GALHO')) {
      descricaoNatureza = 'Corte ou Risco de Queda de Árvore';
      codigoNatureza = 'R01.003';
      letraGrupoNatureza = 'R';
    } else if (textoHistoricoUnificado.includes('DESABAMENTO') || textoHistoricoUnificado.includes('SOTERRAMENTO') || textoHistoricoUnificado.includes('TRINCA') || textoHistoricoUnificado.includes('COLAPSO')) {
      descricaoNatureza = 'Risco Iminente de Desabamento / Colapso Estrutural';
      codigoNatureza = 'R01.001';
      letraGrupoNatureza = 'R';
      prioridade = 'Alta';
    } else if (textoHistoricoUnificado.includes('ALAGAMENTO') || textoHistoricoUnificado.includes('INUNDA') || textoHistoricoUnificado.includes('ENXURRADA') || textoHistoricoUnificado.includes('ILHADA')) {
      descricaoNatureza = 'Alagamento / Inundação com Pessoas Ilhadas';
      codigoNatureza = 'R01.002';
      letraGrupoNatureza = 'R';
      prioridade = 'Alta';
    } else if (textoHistoricoUnificado.includes('PCR') || textoHistoricoUnificado.includes('PARADA') || textoHistoricoUnificado.includes('TRAUMA') || textoHistoricoUnificado.includes('MAL SUBITO') || textoHistoricoUnificado.includes('CONVULSAO')) {
      descricaoNatureza = 'Atendimento Pré-Hospitalar / PCR / Trauma';
      codigoNatureza = 'V01.001';
      letraGrupoNatureza = 'V';
      prioridade = 'Alta';
    } else if (textoHistoricoUnificado.includes('AFOGAMENTO') || textoHistoricoUnificado.includes('RIO') || textoHistoricoUnificado.includes('LAGOA') || textoHistoricoUnificado.includes('REPRESA')) {
      descricaoNatureza = 'Salvamento Aquático / Afogamento em Andamento';
      codigoNatureza = 'S02.001';
      letraGrupoNatureza = 'S';
      prioridade = 'Alta';
    } else if (textoHistoricoUnificado.includes('GAS') || textoHistoricoUnificado.includes('GLP') || textoHistoricoUnificado.includes('VAZAMENTO') || textoHistoricoUnificado.includes('EXPLOSA')) {
      descricaoNatureza = 'Explosão / Vazamento de GLP ou Combustível';
      codigoNatureza = 'O02.001';
      letraGrupoNatureza = 'O';
      prioridade = 'Alta';
    } else if (textoHistoricoUnificado.includes('PERICIA') || textoHistoricoUnificado.includes('INSPECAO') || textoHistoricoUnificado.includes('VISTORIA') || textoHistoricoUnificado.includes('PREVENCAO')) {
      descricaoNatureza = 'Vistoria Preventiva Operacional em Edificação';
      codigoNatureza = 'P01.001';
      letraGrupoNatureza = 'P';
    } else {
      descricaoNatureza = 'Atendimento Operacional Bombeiro Militar';
      codigoNatureza = 'S03.001';
      letraGrupoNatureza = 'S';
    }
  }

  // Se a letra do grupo ainda não foi identificada, pega da primeira letra do código
  if (!letraGrupoNatureza && codigoNatureza) {
    letraGrupoNatureza = codigoNatureza.charAt(0).toUpperCase();
  }

  // Preenche grupoNatureza e categoriaNatureza oficial a partir da letra
  if (letraGrupoNatureza && GRUPOS_NATUREZAS_CBMMG[letraGrupoNatureza]) {
    const def = GRUPOS_NATUREZAS_CBMMG[letraGrupoNatureza];
    grupoNatureza = def.rotuloCompleto;
    categoriaNatureza = def.categoria;
  } else if (!grupoNatureza) {
    grupoNatureza = 'S - REFERENTE À BUSCA E SALVAMENTO';
    categoriaNatureza = 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR';
    letraGrupoNatureza = 'S';
  }

  // 7. Recursos Empenhados e Bombeiros (CBMMG idOrgao === '2') + Recursos de Outras Instituições (PMMG/PCMG)
  const recursos: RecursoEmpenhado[] = [];
  const recursosExternos: RecursoEmpenhado[] = [];

  // Analisar atendimentos e empenhos da chamada
  const atendimentosRaw =
    r.dadosVigentesAtendimentosChamada?.dadosVigentesAtendimentoChamadaV1 ||
    r.atendimentos ||
    [];
  const listaAtendimentos = Array.isArray(atendimentosRaw) ? atendimentosRaw : [atendimentosRaw];

  let idUnidadeServico = r.idUnidadeServico;
  let codSituacaoAtendimento: CodigoSituacaoAtendimento = (r.codigoSituacaoAtendimentoChamada || 'CL') as CodigoSituacaoAtendimento;

  // Prioriza o atendimento oficial do CBMMG (idOrgao === '2') para unidade responsável e situação
  const listaAtendimentosOrdenada = [...listaAtendimentos].sort((a: any, b: any) => {
    const aCbmmg = String(a?.idOrgao) === '2' ? 0 : 1;
    const bCbmmg = String(b?.idOrgao) === '2' ? 0 : 1;
    return aCbmmg - bCbmmg;
  });

  const atendimentoPrincipal = listaAtendimentosOrdenada.find(Boolean);
  if (atendimentoPrincipal) {
    if (atendimentoPrincipal.idUnidadeServicoResponsavel) {
      idUnidadeServico = atendimentoPrincipal.idUnidadeServicoResponsavel;
    }
    if (atendimentoPrincipal.codigoSituacaoAtendimentoChamada) {
      codSituacaoAtendimento = atendimentoPrincipal.codigoSituacaoAtendimentoChamada as CodigoSituacaoAtendimento;
    }
  }

  for (const at of listaAtendimentosOrdenada) {
    if (!at) continue;
    const org =
      at.idOrgao !== undefined && at.idOrgao !== null ? String(at.idOrgao).trim() : '';

    const empenhosObj = at.dadosVigentesEmpenhosRecursos?.dadosVigentesEmpenhoRecursoChamadaV1;
    const empenhosLista = Array.isArray(empenhosObj) ? empenhosObj : empenhosObj ? [empenhosObj] : [];

    // Empenhos de outras instituições integradas (PMMG idOrgao='0', PCMG idOrgao='1', etc.)
    // são preservados separadamente em recursosExternos para exibição no mapa e boletim da chamada,
    // sem inflar os KPIs de frota/efetivo do CBMMG.
    if (org && org !== '2') {
      const orgaoSigla =
        org === '0' ? 'PMMG' : org === '1' ? 'PCMG' : `ORG-${org}`;
      const orgaoNome =
        org === '0'
          ? 'Polícia Militar de Minas Gerais (PMMG)'
          : org === '1'
          ? 'Polícia Civil de Minas Gerais (PCMG)'
          : `Órgão Integrado CAD (${org})`;
      const prefixoPadrao =
        org === '0' ? 'VTR-PMMG' : org === '1' ? 'VTR-PCMG' : `VTR-${orgaoSigla}`;

      for (const emp of empenhosLista) {
        const prefixoExt = String(
          emp.prefixo || emp.prefixoMeioMaterial || emp.placaMeioMaterial || prefixoPadrao
        ).trim();
        recursosExternos.push({
          idRecurso: String(emp.idRecurso || emp.id || `${prefixoPadrao}-${recursosExternos.length + 1}`),
          prefixo: prefixoExt,
          tipo: `Viatura ${orgaoSigla} (Outra Instituição)`,
          idOrgao: org,
          orgaoSigla,
          codigoSituacaoEmpenhoRecurso: (emp.codigoSituacaoEmpenhoRecurso || emp.codigoSituacaoRecurso || 'ED') as CodigoSituacaoEmpenho,
          codigoSituacaoRecurso: (emp.codigoSituacaoRecurso || 'ED') as CodigoSituacaoEmpenho,
          unidadeNome: orgaoNome,
          dataHoraAtivacao: emp.dataHoraInicio
            ? new Date(parseInt(String(emp.dataHoraInicio), 10)).toISOString()
            : undefined,
        });
      }
      continue;
    }

    for (const emp of empenhosLista) {
      const recBase =
        emp.idRecurso !== undefined && emp.idRecurso !== null
          ? mapaRecursosPorId?.get(String(emp.idRecurso))
          : undefined;

      const prefixoBruto = String(
        emp.prefixo ||
          recBase?.prefixo ||
          emp.prefixoMeioMaterial ||
          recBase?.prefixoMeioMaterial ||
          emp.placaMeioMaterial ||
          recBase?.placaMeioMaterial ||
          ''
      ).trim();

      const idRecursoBruto =
        emp.idRecurso !== undefined && emp.idRecurso !== null && String(emp.idRecurso).trim()
          ? String(emp.idRecurso).trim()
          : emp.id !== undefined && emp.id !== null && String(emp.id).trim()
          ? String(emp.id).trim()
          : '';

      const indeterminado = !prefixoBruto;
      const empUnidadeIdInit = emp.idUnidadeServico || recBase?.idUnidadeServico || idUnidadeServico;
      const cadUnRecInit = obterUnidadeCadPorId(empUnidadeIdInit);
      const prefixo =
        prefixoBruto ||
        montarPrefixoRecursoSemReferencia({
          idUnidadeServico: empUnidadeIdInit,
          unidadeNome: cadUnRecInit?.descricao || recBase?.nomeUnidade || r.bbm,
          idRecurso: idRecursoBruto,
        });

      const componentesObj = emp.dadosVigentesComponenteRecursoV1 || emp.componentes || [];
      const componentesLista = Array.isArray(componentesObj)
        ? componentesObj.filter(Boolean)
        : componentesObj
        ? [componentesObj]
        : [];
      const militares = componentesLista
        .map((c: any) => c?.nomePessoa || c?.nome)
        .filter(Boolean) as string[];
      const hasBmComp = componentesLista.some((c: any) =>
        String(c?.codigoPessoa || '').trim().toUpperCase().startsWith('BM')
      );
      const qtdMilitares = militares.length || recBase?.componentesQtd || 0;

      const empUnidadeId = emp.idUnidadeServico || recBase?.idUnidadeServico || idUnidadeServico;
      const cadUnRec = obterUnidadeCadPorId(empUnidadeId);

      const placaMeioMaterial =
        (emp.placaMeioMaterial ? String(emp.placaMeioMaterial).trim() : undefined) ||
        recBase?.placaMeioMaterial;
      const prefixoMeioMaterial =
        (emp.prefixoMeioMaterial ? String(emp.prefixoMeioMaterial).trim() : undefined) ||
        recBase?.prefixoMeioMaterial;
      const complementoPrefixo =
        (emp.complementoPrefixo ? String(emp.complementoPrefixo).trim() : undefined) ||
        recBase?.complementoPrefixo;
      const idMeioMaterial =
        (emp.idMeioMaterial ? String(emp.idMeioMaterial) : undefined) ||
        recBase?.idMeioMaterial;
      const idTipoRecurso =
        (emp.idTipoRecurso ? String(emp.idTipoRecurso) : undefined) ||
        recBase?.idTipoRecurso;

      const prefixoUp = prefixo.toUpperCase();
      let categoriaRecurso: CategoriaRecursoBase | undefined = undefined;
      if (!indeterminado) {
        if (recBase?.categoriaRecurso) {
          categoriaRecurso = recBase.categoriaRecurso;
        } else if (idMeioMaterial || placaMeioMaterial || prefixoMeioMaterial) {
          categoriaRecurso = 'VTR';
        } else if (prefixoUp.startsWith('BM') || hasBmComp) {
          categoriaRecurso = 'BM';
        } else if (/^\d{9,11}$/.test(prefixoUp)) {
          categoriaRecurso = 'BRIG';
        } else if (obterDescricaoSubclasseViatura(prefixoUp) || /\d/.test(prefixoUp)) {
          categoriaRecurso = 'VTR';
        } else {
          categoriaRecurso = 'BRIG';
        }
      }

      const codEmpRec = String(
        emp.codigoSituacaoEmpenhoRecurso || emp.codigoSituacaoRecurso || 'ED'
      ).toUpperCase();
      const tipo = indeterminado
        ? codEmpRec === 'TR'
          ? 'Registro CAD sem referência (TR)'
          : 'Registro CAD sem referência'
        : categoriaRecurso === 'BM'
        ? 'BM a pé / sem viatura'
        : categoriaRecurso === 'BRIG'
        ? 'Brigadista / Equipe / Posto'
        : obterDescricaoSubclasseViatura(prefixo) || 'Viatura Operacional';

      recursos.push({
        idRecurso: idRecursoBruto || prefixo,
        prefixo,
        tipo,
        categoriaRecurso,
        idTipoRecurso,
        idMeioMaterial,
        placaMeioMaterial,
        prefixoMeioMaterial,
        complementoPrefixo,
        indeterminado: indeterminado || undefined,
        codigoSituacaoEmpenhoRecurso: (emp.codigoSituacaoEmpenhoRecurso || emp.codigoSituacaoRecurso || 'ED') as CodigoSituacaoEmpenho,
        codigoSituacaoRecurso: (emp.codigoSituacaoRecurso || 'ED') as CodigoSituacaoEmpenho,
        idUnidadeServico: empUnidadeId,
        unidadeNome: cadUnRec?.descricao || recBase?.nomeUnidade || r.bbm || 'CBMMG',
        componentes: qtdMilitares,
        nomesMilitares: militares,
        dataHoraAtivacao: emp.dataHoraInicio ? new Date(parseInt(String(emp.dataHoraInicio), 10)).toISOString() : undefined,
      });
    }
  }

  // 8. Resolução Territorial do CBMMG (Unidade Oficial CAD -> Empenhos -> Município -> Coordenadas)
  const {
    cob,
    bbm,
    ciaInd,
    subunidade,
    semAreaDefinida,
    areaCob,
    areaBbm,
    areaCiaInd,
    unidadesApoio,
    nomeUnidade,
  } = resolverUnidadeCbmmg({
    idUnidadeServico,
    recursos,
    municipio,
    latitude,
    longitude,
    cobAtual: r.cob,
    bbmAtual: r.bbm,
    ciaIndAtual: r.ciaInd,
  });

  // Atualiza prefixos REC-<unidade>-<id|SN> para recursos sem referência usando a unidade final resolvida da chamada caso o recurso não tenha unidade própria específica
  for (const rec of recursos) {
    if (!rec.indeterminado) continue;
    rec.prefixo = montarPrefixoRecursoSemReferencia({
      idUnidadeServico: rec.idUnidadeServico,
      unidadeNome: rec.unidadeNome !== 'CBMMG' ? rec.unidadeNome : nomeUnidade,
      subunidade,
      ciaInd,
      bbm,
      cob,
      idRecurso: rec.idRecurso,
      prefixoAtual: rec.prefixo,
    });
    if (!rec.unidadeNome || rec.unidadeNome === 'CBMMG') {
      rec.unidadeNome = nomeUnidade;
    }
  }

  // Fallback de coordenadas para sede do município (usa areaBbm territorial caso seja unidade do CEB sem área fixa)
  if (latitude === null || longitude === null) {
    const bbmCoordRef = areaBbm || bbm;
    const unSede = UNIDADES_SERVICO_CBMMG.find(
      (u) => !u.semAreaDefinida && u.bbm === bbmCoordRef && u.latitudeSede
    );
    if (unSede && unSede.latitudeSede && unSede.longitudeSede) {
      latitude = unSede.latitudeSede + (Math.random() - 0.5) * 0.03;
      longitude = unSede.longitudeSede + (Math.random() - 0.5) * 0.03;
    } else {
      latitude = -19.92 + (Math.random() - 0.5) * 0.05;
      longitude = -43.94 + (Math.random() - 0.5) * 0.05;
    }
  }

  // 1. Chamadas "Aguardando" são aquelas com situação AO
  const isAguardando = (codSituacaoAtendimento || '').toUpperCase() === 'AO';
  const codSituacaoChamada: CodigoSituacaoChamada = isAguardando ? 'A' : 'E';

  // 2.1. Substituir cálculo inferido de bombeiros por recursos empenhados (sem a situação TR)
  const recursosSemTr = recursos.filter(
    (rec) => (rec.codigoSituacaoEmpenhoRecurso || '').toUpperCase() !== 'TR'
  );
  const totalRecursosSemTr = recursosSemTr.length;

  const historicosFinais =
    historicosDesc.length > 0
      ? historicosDesc
      : ['Registro sincronizado via Proxy Reverso Nginx CBMMG.'];

  const { relacaoChuva, motivoChuva } = classificarRelacaoChuva(
    codigoNatureza,
    descricaoNatureza,
    historicosFinais,
    referencia
  );

  const numeroChamadaFormatado = formatarNumeroChamadaCad(numeroOcorrencia);
  const unidadeResponsavelCad =
    obterUnidadeCadPorId(idUnidadeServico)?.descricao ||
    (nomeUnidade && !nomeUnidade.endsWith('- CBMMG') ? nomeUnidade : undefined) ||
    nomeUnidade;

  // Campos oficiais CAD do atendimento principal (CBMMG) e REDS
  const alerta = atendimentoPrincipal?.alerta === 'true' || atendimentoPrincipal?.alerta === true;
  const destaque = atendimentoPrincipal?.destaque === 'true' || atendimentoPrincipal?.destaque === true;
  const envolveAutoridade =
    atendimentoPrincipal?.envolveAutoridade === 'true' || atendimentoPrincipal?.envolveAutoridade === true;
  const dataHoraSituacaoAtual = parseDataCadParaIso(
    atendimentoPrincipal?.dataHoraInicioSituacaoAtendimentoChamada
  );
  const eventoAssociado = atendimentoPrincipal?.nomeEvento
    ? String(atendimentoPrincipal.nomeEvento).trim()
    : undefined;

  const redsFormatadosSet = new Set<string>();
  for (const at of listaAtendimentosOrdenada) {
    if (!at) continue;
    const redsObj = at.dadosVigentesTentativasIntegracaoChamadaREDS?.dadosVigentesTentativaIntegracaoChamadaREDSV1;
    const redsLista = Array.isArray(redsObj) ? redsObj : redsObj ? [redsObj] : [];
    for (const redItem of redsLista) {
      if (redItem?.numeroREDS) {
        const fmt = formatarNumeroRedsCad(redItem.numeroREDS, at.idOrgao);
        if (fmt) redsFormatadosSet.add(fmt);
      }
    }
  }
  const numeroRedsPrincipal =
    redsFormatadosSet.size > 0 ? Array.from(redsFormatadosSet).join(', ') : undefined;

  if (!codigoNaturezaRaw && codigoNatureza) {
    codigoNaturezaRaw = codigoNatureza.replace(/\./g, '').toUpperCase();
  }

  return {
    idChamada,
    numeroOcorrencia,
    numeroChamadaFormatado,
    numeroRedsPrincipal,
    dataHoraAbertura: dataAberturaIso,
    codigoSituacaoChamada: codSituacaoChamada,
    codigoSituacaoAtendimentoChamada: codSituacaoAtendimento,
    codigoOrigemChamada: (r.codigoOrigemChamada || 'L') as CodigoOrigemChamada,
    prioridade,
    codigoPrioridadeCad,
    tentado,
    naturezaAtividade,
    idNatureza,
    codigoNatureza,
    codigoNaturezaRaw,
    descricaoNatureza,
    grupoNatureza,
    letraGrupoNatureza,
    categoriaNatureza,
    relacaoChuva,
    motivoChuva,
    endereco: {
      logradouro: logradouroCompleto,
      numero: r.endereco?.numero || '',
      bairro: r.endereco?.bairro || '',
      municipio,
      uf: 'MG',
      referencia,
    },
    latitude,
    longitude,
    temCoordenada,
    latitudeOriginal,
    longitudeOriginal,
    cob,
    bbm,
    ciaInd,
    subunidade,
    semAreaDefinida,
    areaCob,
    areaBbm,
    areaCiaInd,
    unidadesApoio,
    idUnidadeServico,
    nomeUnidade,
    unidadeResponsavelCad,
    alerta,
    destaque,
    envolveAutoridade,
    dataHoraSituacaoAtual,
    eventoAssociado,
    recursos,
    recursosExternos: recursosExternos.length > 0 ? recursosExternos : undefined,
    totalBombeiros: totalRecursosSemTr,
    tempoDecorridoMinutos,
    historicoObservacoes: historicosFinais,
    orgaoApoio: r.orgaoApoio,
  };
}

// ==========================================
// FILTROS OPERACIONAIS
// ==========================================

export function filtrarChamadas(chamadas: ChamadaAtiva[], filtros: FiltrosOperacionais): ChamadaAtiva[] {
  const janelaTemporalMs =
    filtros.periodoTempo === '2h'
      ? 2 * 3600 * 1000
      : filtros.periodoTempo === '8h'
      ? 8 * 3600 * 1000
      : filtros.periodoTempo === '24h'
      ? 24 * 3600 * 1000
      : null;
  const referenciaTemporalMs =
    janelaTemporalMs !== null ? obterReferenciaTemporalChamadas(chamadas) : Date.now();

  return chamadas.filter((c) => {
    // 1-3. Filtro de Unidades (COB / BBM / CIA IND ou CEOA):
    // Considera: (a) unidade orgânica responsável, (b) área territorial quando unidade sem área fixa (CEB/BEMAD/BOA/CEOA)
    // atua na área de outro COB/BBM/Cia Ind, ou (c) viatura/recurso empenhado em apoio (ex: BEMAD/BOA apoiando BBM local)
    const cobsAtivos = filtros.cobs && filtros.cobs.length > 0
      ? filtros.cobs.filter((cob) => cob !== 'TODOS')
      : (filtros.cob && filtros.cob !== 'TODOS' ? [filtros.cob] : []);
    const bbmsAtivos = filtros.bbms && filtros.bbms.length > 0
      ? filtros.bbms.filter((bbm) => bbm !== 'TODOS')
      : (filtros.bbm && filtros.bbm !== 'TODOS' ? [filtros.bbm] : []);
    const ciasAtivas = filtros.ciasInd && filtros.ciasInd.length > 0
      ? filtros.ciasInd.filter((cia) => cia !== 'TODOS')
      : (filtros.ciaInd && filtros.ciaInd !== 'TODOS' ? [filtros.ciaInd] : []);

    if (cobsAtivos.length > 0 || bbmsAtivos.length > 0 || ciasAtivas.length > 0) {
      const matchUnidade = (
        cobAlvo?: string,
        bbmAlvo?: string,
        ciaAlvo?: string,
        subAlvo?: string
      ) => {
        if (cobsAtivos.length > 0 && (!cobAlvo || !cobsAtivos.includes(cobAlvo))) {
          return false;
        }
        if (bbmsAtivos.length > 0 && (!bbmAlvo || !bbmsAtivos.includes(bbmAlvo))) {
          return false;
        }
        if (ciasAtivas.length > 0) {
          const bateCia = Boolean(ciaAlvo && ciasAtivas.includes(ciaAlvo));
          const bateSub = Boolean(subAlvo && ciasAtivas.includes(subAlvo));
          if (!bateCia && !bateSub) return false;
        }
        return true;
      };

      const matchOrganica = matchUnidade(c.cob, c.bbm, c.ciaInd, c.subunidade);
      const matchAreaTerritorial =
        Boolean(c.semAreaDefinida || c.cob === 'CEB') &&
        matchUnidade(c.areaCob, c.areaBbm, c.areaCiaInd, undefined);
      const matchApoio =
        Array.isArray(c.unidadesApoio) &&
        c.unidadesApoio.some((ap) => matchUnidade(ap.cob, ap.bbm, ap.ciaInd, ap.subunidade));

      if (!matchOrganica && !matchAreaTerritorial && !matchApoio) {
        return false;
      }
    }

    // 4. Filtro Multi-seleção de Naturezas Oficiais e Grupos SIDS
    const naturezasFiltro = (filtros.naturezas || []).filter((n) => n && n !== 'TODOS');
    if (naturezasFiltro.length > 0) {
      const letraChamada = (
        c.letraGrupoNatureza ||
        c.codigoNatureza?.charAt(0) ||
        ''
      ).toUpperCase();
      const codChamadaNorm = (c.codigoNatureza || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      const idChamadaStr = c.idNatureza ? String(c.idNatureza) : '';

      const matchAlgumaNatureza = naturezasFiltro.some((val) => {
        const valUpper = val.toUpperCase();
        const valNorm = val.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

        // 1. Categoria macro
        if (valUpper === 'CAT_II') return ['O', 'P', 'R', 'S', 'V'].includes(letraChamada);
        if (valUpper === 'CAT_III') return ['A', 'Q', 'W', 'Y', 'X', 'U'].includes(letraChamada);

        // 2. Grupo por letra única (O, P, R, S, V, A, Q, W, Y, X, U)
        if (valUpper.length === 1 && valUpper === letraChamada) return true;
        if (valUpper.startsWith('GRP_') && valUpper.endsWith(letraChamada)) return true;

        // 3. Código alfanumérico exato ou normalizado (ex: S06001 ou S06.001)
        if (c.codigoNatureza && c.codigoNatureza.toUpperCase() === valUpper) return true;
        if (codChamadaNorm && codChamadaNorm === valNorm) return true;

        // 4. ID CAD numérico
        if (idChamadaStr && (idChamadaStr === val || idChamadaStr === valUpper)) return true;

        // 5. Comparação por grupo completo
        if (c.grupoNatureza && c.grupoNatureza.toUpperCase() === valUpper) return true;

        return false;
      });

      if (!matchAlgumaNatureza) return false;
    } else if (filtros.naturezaGrupo && filtros.naturezaGrupo !== 'TODOS') {
      const letraChamada = (
        c.letraGrupoNatureza ||
        c.codigoNatureza?.charAt(0) ||
        ''
      ).toUpperCase();

      if (filtros.naturezaGrupo === 'CAT_II') {
        if (!['O', 'P', 'R', 'S', 'V'].includes(letraChamada)) return false;
      } else if (filtros.naturezaGrupo === 'CAT_III') {
        if (!['A', 'Q', 'W', 'Y', 'X', 'U'].includes(letraChamada)) return false;
      } else {
        const letraFiltro = filtros.naturezaGrupo.charAt(0).toUpperCase();
        const matchLetra = letraChamada === letraFiltro;
        const matchGrupo = c.grupoNatureza === filtros.naturezaGrupo;
        if (!matchLetra && !matchGrupo) return false;
      }
    }

    // 4.5. Filtro Híbrido de Ocorrências Relacionadas com Chuva (2 Níveis)
    if (filtros.filtroChuva && filtros.filtroChuva !== 'TODOS') {
      const relacao =
        c.relacaoChuva ||
        classificarRelacaoChuva(
          c.codigoNatureza,
          c.descricaoNatureza,
          c.historicoObservacoes,
          c.endereco?.referencia
        ).relacaoChuva;

      if (filtros.filtroChuva === 'ESTRITO') {
        if (relacao !== 'direta') return false;
      } else if (filtros.filtroChuva === 'AMPLO') {
        if (relacao !== 'direta' && relacao !== 'consequencia') return false;
      }
    }

    // 5. Filtro Situação Chamada (E / A)
    if (filtros.situacaoChamada !== 'TODOS' && c.codigoSituacaoChamada !== filtros.situacaoChamada) {
      return false;
    }

    // 6. Filtro Situação Atendimento (NL, ED, DP, CL, etc.)
    if (filtros.situacaoAtendimento !== 'TODOS' && c.codigoSituacaoAtendimentoChamada !== filtros.situacaoAtendimento) {
      return false;
    }

    // 7. Filtro Origem
    if (filtros.origem !== 'TODOS' && c.codigoOrigemChamada !== filtros.origem) {
      return false;
    }

    // 8. Filtro Prioridade
    if (filtros.prioridade !== 'TODOS' && c.prioridade !== filtros.prioridade) {
      return false;
    }

    // 9. Filtro Apenas com Geolocalização (exige coordenada real do CAD, ignorando fallbacks/aproximações)
    if (filtros.apenasComGeolocalizacao && !possuiCoordenadaReal(c)) {
      return false;
    }

    // 10. Filtro Temporal de Chamadas Ativas (2h, 8h, 24h)
    if (janelaTemporalMs !== null) {
      const isoAbertura = parseDataCadParaIso(c.dataHoraAbertura);
      const timestampChamada = isoAbertura ? new Date(isoAbertura).getTime() : NaN;
      if (isNaN(timestampChamada)) return false;
      if (referenciaTemporalMs - timestampChamada > janelaTemporalMs) return false;
    }

    // 11. Busca por termo (Normalizada sem acentos: Ocorrência, Natureza, Histórico/Observações, Referência, Endereço, Unidade e Viaturas)
    if (filtros.termoBusca && filtros.termoBusca.trim() !== '') {
      const q = normalizarParaBusca(filtros.termoBusca);
      const qAlnum = q.replace(/[^a-z0-9]/g, '');
      const descAtend = DICIONARIO_SIGLAS.chamada_atendimento_situacao[c.codigoSituacaoAtendimentoChamada] || '';
      const codNatNorm = (c.codigoNatureza || '').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
      const historicoTexto = normalizarParaBusca((c.historicoObservacoes || []).join(' '));

      const match =
        normalizarParaBusca(c.numeroOcorrencia).includes(q) ||
        normalizarParaBusca(c.codigoSituacaoAtendimentoChamada).includes(q) ||
        normalizarParaBusca(descAtend).includes(q) ||
        (c.idNatureza && String(c.idNatureza).includes(q)) ||
        (c.codigoNatureza && normalizarParaBusca(c.codigoNatureza).includes(q)) ||
        (qAlnum.length >= 2 && codNatNorm.includes(qAlnum)) ||
        (c.descricaoNatureza && normalizarParaBusca(c.descricaoNatureza).includes(q)) ||
        (c.grupoNatureza && normalizarParaBusca(c.grupoNatureza).includes(q)) ||
        (c.categoriaNatureza && normalizarParaBusca(c.categoriaNatureza).includes(q)) ||
        (c.motivoChuva && normalizarParaBusca(c.motivoChuva).includes(q)) ||
        normalizarParaBusca(c.endereco.municipio).includes(q) ||
        (c.endereco.logradouro && normalizarParaBusca(c.endereco.logradouro).includes(q)) ||
        (c.endereco.bairro && normalizarParaBusca(c.endereco.bairro).includes(q)) ||
        (c.endereco.referencia && normalizarParaBusca(c.endereco.referencia).includes(q)) ||
        historicoTexto.includes(q) ||
        normalizarParaBusca(c.bbm).includes(q) ||
        normalizarParaBusca(c.cob).includes(q) ||
        (c.ciaInd && normalizarParaBusca(c.ciaInd).includes(q)) ||
        (c.subunidade && normalizarParaBusca(c.subunidade).includes(q)) ||
        (c.nomeUnidade && normalizarParaBusca(c.nomeUnidade).includes(q)) ||
        (c.areaCob && normalizarParaBusca(c.areaCob).includes(q)) ||
        (c.areaBbm && normalizarParaBusca(c.areaBbm).includes(q)) ||
        (c.areaCiaInd && normalizarParaBusca(c.areaCiaInd).includes(q)) ||
        c.recursos.some((rec) => {
          const sitEmp = rec.codigoSituacaoEmpenhoRecurso || 'ED';
          const descEmp = DICIONARIO_SIGLAS.empenho_situacao[sitEmp] || '';
          return (
            normalizarParaBusca(rec.prefixo).includes(q) ||
            (rec.unidadeNome && normalizarParaBusca(rec.unidadeNome).includes(q)) ||
            normalizarParaBusca(sitEmp).includes(q) ||
            normalizarParaBusca(descEmp).includes(q)
          );
        }) ||
        (c.recursosExternos || []).some((rec) => {
          const sitEmp = rec.codigoSituacaoEmpenhoRecurso || 'ED';
          const descEmp = DICIONARIO_SIGLAS.empenho_situacao[sitEmp] || '';
          return (
            normalizarParaBusca(rec.prefixo).includes(q) ||
            (rec.orgaoSigla && normalizarParaBusca(rec.orgaoSigla).includes(q)) ||
            (rec.unidadeNome && normalizarParaBusca(rec.unidadeNome).includes(q)) ||
            normalizarParaBusca(sitEmp).includes(q) ||
            normalizarParaBusca(descEmp).includes(q)
          );
        });
      if (!match) return false;
    }

    return true;
  });
}

export function possuiCoordenadaReal(c: ChamadaAtiva): boolean {
  if (c.temCoordenada === false) return false;
  if (c.latitudeOriginal === null || c.longitudeOriginal === null) return false;
  return c.latitude !== null && c.longitude !== null && !isNaN(c.latitude) && !isNaN(c.longitude);
}

// ==========================================
// CÁLCULO DE KPIS OPERACIONAIS
// ==========================================

export function calcularKPIs(chamadas: ChamadaAtiva[]): KpiOperacional {
  const totalAtivas = chamadas.length;
  let emAndamento = 0;
  let aguardando = 0;
  let viaturasAtivas = 0;
  let recursosEmpenhados = 0;
  let bombeirosSemViatura = 0;
  let comCoordenadas = 0;
  let semCoordenadas = 0;
  let prioridadeAltaQtd = 0;
  let chuvasQtd = 0;
  let chuvasDiretasQtd = 0;
  let incendiosQtd = 0;
  let salvamentosQtd = 0;
  let aphQtd = 0;
  let somaTempoEsperaMin = 0;
  let chamadasAguardandoComTempo = 0;

  for (const c of chamadas) {
    // 1. Chamadas "Aguardando" são aquelas com situação AO (atribuída ao órgão)
    const sitAtend = (c.codigoSituacaoAtendimentoChamada || '').toUpperCase();
    const isAguardando = sitAtend === 'AO';

    if (isAguardando) {
      aguardando++;
      somaTempoEsperaMin += c.tempoDecorridoMinutos || 10;
      chamadasAguardandoComTempo++;
    } else {
      emAndamento++;
    }

    // 2. Viaturas Ativas e Recursos Empenhados (sem situação TR)
    for (const r of c.recursos) {
      const sitEmp = (r.codigoSituacaoEmpenhoRecurso || r.codigoSituacaoRecurso || '').toUpperCase();
      if (sitEmp === 'TR') {
        continue;
      }

      recursosEmpenhados++;

      const cat = classificarCategoriaRecursoEmpenho(r);
      if (cat === 'BM') {
        bombeirosSemViatura++;
      } else if (cat === 'VTR') {
        viaturasAtivas++;
      }
    }

    if (possuiCoordenadaReal(c)) {
      comCoordenadas++;
    } else {
      semCoordenadas++;
    }

    if (c.prioridade === 'Alta') {
      prioridadeAltaQtd++;
    }

    // 3. Relação com chuva / temporal
    const relacaoChuva =
      c.relacaoChuva ||
      classificarRelacaoChuva(
        c.codigoNatureza,
        c.descricaoNatureza,
        c.historicoObservacoes,
        c.endereco?.referencia
      ).relacaoChuva;

    if (relacaoChuva === 'direta') {
      chuvasQtd++;
      chuvasDiretasQtd++;
    } else if (relacaoChuva === 'consequencia') {
      chuvasQtd++;
    }

    // 4. Principais Grupos SIDS Bombeiro (Incêndio O, Salvamento S, APH V)
    const letraGrupo = (
      c.letraGrupoNatureza ||
      c.codigoNatureza?.charAt(0) ||
      ''
    ).toUpperCase();
    if (letraGrupo === 'O') {
      incendiosQtd++;
    } else if (letraGrupo === 'S') {
      salvamentosQtd++;
    } else if (letraGrupo === 'V') {
      aphQtd++;
    }
  }

  const tempoMedioEsperaMin =
    chamadasAguardandoComTempo > 0
      ? Math.round(somaTempoEsperaMin / chamadasAguardandoComTempo)
      : 0;

  const taxaAtendimentoPct =
    totalAtivas > 0 ? Math.round((emAndamento / totalAtivas) * 100) : 0;

  return {
    totalAtivas,
    emAndamento,
    aguardando,
    viaturasAtivas,
    recursosEmpenhados,
    bombeirosSemViatura,
    totalBombeiros: recursosEmpenhados,
    comCoordenadas,
    semCoordenadas,
    tempoMedioEsperaMin,
    taxaAtendimentoPct,
    prioridadeAltaQtd,
    chuvasQtd,
    chuvasDiretasQtd,
    incendiosQtd,
    salvamentosQtd,
    aphQtd,
  };
}

// ==========================================
// ESTATÍSTICAS PARA GRÁFICOS
// ==========================================

export function calcularDistribuicaoPorNatureza(chamadas: ChamadaAtiva[]) {
  const counts: Record<string, number> = {};
  for (const c of chamadas) {
    const key = c.descricaoNatureza || 'Outros';
    counts[key] = (counts[key] || 0) + 1;
  }
  return Object.entries(counts)
    .map(([nome, total]) => ({ nome, total }))
    .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'))
    .slice(0, 7);
}

export function calcularDistribuicaoPorGrupoNatureza(chamadas: ChamadaAtiva[]) {
  const counts: Record<string, number> = {};
  for (const c of chamadas) {
    const key = c.grupoNatureza || 'Outros';
    counts[key] = (counts[key] || 0) + 1;
  }
  return Object.entries(counts)
    .map(([grupo, total]) => ({ grupo, total }))
    .sort((a, b) => b.total - a.total);
}

export function calcularDistribuicaoPorSituacao(chamadas: ChamadaAtiva[]) {
  const counts: Record<string, { sigla: string; situacao: string; total: number }> = {};
  for (const c of chamadas) {
    const sigla = c.codigoSituacaoAtendimentoChamada;
    const desc = DICIONARIO_SIGLAS.chamada_atendimento_situacao[sigla] || sigla;
    const rotulo = `${sigla} (${desc})`;
    if (!counts[sigla]) {
      counts[sigla] = { sigla, situacao: rotulo, total: 0 };
    }
    counts[sigla].total++;
  }
  return Object.values(counts).sort((a, b) => b.total - a.total);
}

export function calcularDistribuicaoPorEmpenho(chamadas: ChamadaAtiva[]) {
  const counts: Record<string, { sigla: string; descricao: string; total: number }> = {};
  for (const c of chamadas) {
    for (const r of c.recursos) {
      const sigla = r.codigoSituacaoEmpenhoRecurso || 'ED';
      const desc = DICIONARIO_SIGLAS.empenho_situacao[sigla] || sigla;
      if (!counts[sigla]) {
        counts[sigla] = { sigla, descricao: desc, total: 0 };
      }
      counts[sigla].total++;
    }
  }
  return Object.values(counts).sort((a, b) => b.total - a.total);
}

export function calcularDistribuicaoPorOrigem(chamadas: ChamadaAtiva[]) {
  const counts: Record<string, number> = {};
  for (const c of chamadas) {
    const sigla = c.codigoOrigemChamada;
    const desc = DICIONARIO_SIGLAS.origem_acionamento[sigla] || sigla;
    counts[desc] = (counts[desc] || 0) + 1;
  }
  return Object.entries(counts).map(([origem, total]) => ({ origem, total }));
}

export function calcularDistribuicaoPorPrioridade(chamadas: ChamadaAtiva[]) {
  const counts: Record<string, number> = { Alta: 0, Média: 0, Baixa: 0 };
  for (const c of chamadas) {
    const p = c.prioridade || 'Média';
    counts[p] = (counts[p] || 0) + 1;
  }
  return Object.entries(counts).map(([prioridade, total]) => ({ prioridade, total }));
}

export function calcularEvolucaoHoras(
  chamadas: ChamadaAtiva[],
  formato: '24h' | '12h' = '24h'
) {
  if (formato === '24h') {
    // 24 horas fixas organizadas cronologicamente de 00:00 a 23:00
    const horasMap: Record<number, number> = {};
    for (let h = 0; h < 24; h++) {
      horasMap[h] = 0;
    }

    for (const c of chamadas) {
      if (!c.dataHoraAbertura) continue;
      const d = new Date(c.dataHoraAbertura);
      if (!isNaN(d.getTime())) {
        const h = d.getHours();
        horasMap[h] = (horasMap[h] || 0) + 1;
      }
    }

    return Object.entries(horasMap).map(([hStr, total]) => ({
      hora: `${hStr.padStart(2, '0')}h`,
      total,
      horaNumero: parseInt(hStr, 10),
    }));
  }

  // Janela das últimas 12 horas
  const buckets: { hora: string; total: number; horaNumero?: number }[] = [];
  const agora = new Date(obterReferenciaTemporalChamadas(chamadas));
  for (let i = 11; i >= 0; i--) {
    const h = new Date(agora.getTime() - i * 3600 * 1000);
    const label = `${String(h.getHours()).padStart(2, '0')}h`;
    buckets.push({ hora: label, total: 0, horaNumero: h.getHours() });
  }

  for (const c of chamadas) {
    if (!c.dataHoraAbertura) continue;
    const d = new Date(c.dataHoraAbertura);
    if (!isNaN(d.getTime())) {
      const label = `${String(d.getHours()).padStart(2, '0')}h`;
      const item = buckets.find((b) => b.hora === label);
      if (item) {
        item.total++;
      }
    }
  }

  return buckets;
}

// ==========================================
// FUNÇÕES DE COMPATIBILIDADE E CONTINGÊNCIA
// ==========================================

export function restaurarDadosPadrao(): ChamadaAtiva[] {
  salvarReferenciaDadosMs(undefined);
  salvarChamadasArmazenadas(MOCK_CHAMADAS_INICIAIS);
  return MOCK_CHAMADAS_INICIAIS;
}
