import { RecursoCadAtivo } from '../types/cbm';
import {
  normalizarCodigoMotivoIndisponibilidade,
  obterDescricaoMotivoIndisponibilidade,
} from '../data/catalogoAuxiliares';

import {
  idbGet,
  idbSet,
  safeLocalStorageRemove,
} from './idbCache';

export const GOOGLE_SHEET_FROTA_CSV_URL =
  'https://docs.google.com/spreadsheets/d/1aq7zHdLFaikxtxP-eWEqZ96jxeTU3P6nRCLtALCJY3g/export?format=csv';

const STORAGE_KEY_FROTA_SHEET_CACHE = 'cbmmg_frota_drive_sheet_v1';
const FROTA_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutos

export interface RegistroFrotaPlanilha {
  placa: string;
  prefixoViatura: string;
  subclasse: string;
  comando: string;
  unidadePrincipal: string;
  nomeUnidadeVeiculo: string;
  situacao: string;
  motivoBaixa: string;
  previsaoLiberacao: string;
  anoFabricacao: string;
  hodometro: string;
  dataUltimaSituacao: string;
  dataUltimaMovSiad: string;
  tempoParada: string;
  indiceDisponibilidade: string;
  indiceEmpregabilidade: string;
  marcaModelo: string;
  situacaoSiad: string;
  proprietario: string;
}

export interface IndicePlanilhaFrota {
  atualizadoEmIso: string;
  totalRegistros: number;
  porPlaca: Map<string, RegistroFrotaPlanilha>;
  porPrefixoExato: Map<string, RegistroFrotaPlanilha>;
  porNumeroPrefixo: Map<string, RegistroFrotaPlanilha>;
  origem: 'rede' | 'cache';
}

export interface ResultadoCruzamentoFrota {
  encontrado: boolean;
  vinculoVia: 'Placa' | 'Prefixo' | 'Não encontrado';
  registro?: RegistroFrotaPlanilha;
  auditoriaStatus: string;
}

interface CacheFrotaPersistido {
  timestampMs: number;
  registros: RegistroFrotaPlanilha[];
}

function normalizarCabecalho(h: string): string {
  return (h || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function normalizarPlacaChave(placa?: string): string {
  return (placa || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function normalizarPrefixoChave(prefixo?: string): string {
  return (prefixo || '').toUpperCase().replace(/\s+/g, ' ').trim();
}

export function extrairNumeroPrefixo(prefixo?: string): string {
  const limpo = (prefixo || '').toUpperCase().trim();
  if (!limpo) return '';
  // Prioriza o bloco numérico principal antes de eventual sufixo após hífen (ex: ABT1071-31 -> 1071)
  const semHifenSufixo = limpo.split('-')[0] || limpo;
  const match = semHifenSufixo.match(/0*(\d{3,6})/);
  return match ? match[1] : '';
}

function parseCsvRfc4180(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      row.push(cell);
      cell = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell !== '' || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim() !== '')) {
      rows.push(row);
    }
  }

  return rows;
}

function mapearRegistrosPlanilha(csvText: string): RegistroFrotaPlanilha[] {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const rows = parseCsvRfc4180(cleanText);
  if (rows.length < 2) return [];

  const headersNorm = rows[0].map(normalizarCabecalho);
  const idxOf = (...candidatos: string[]): number => {
    for (const c of candidatos) {
      const idx = headersNorm.indexOf(c);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const iPlaca = idxOf('PLACA');
  const iPref = idxOf('PREFIXO VIATURA', 'PREFIXO');
  const iSub = idxOf('SUBCLASSE VEICULO', 'SUBCLASSE');
  const iCmd = idxOf('COMANDO');
  const iUnidPrin = idxOf('UNIDADE PRINCIPAL');
  const iNomeUnid = idxOf('NOME UNID. VEICULO', 'UNIDADE VEICULO');
  const iSit = idxOf('SITUACAO');
  const iMotivo = idxOf('MOTIVO DA BAIXA', 'MOTIVO BAIXA');
  const iPrev = idxOf('PREVISAO DE LIBERACAO', 'PREVISAO LIBERACAO');
  const iAno = idxOf('ANO FABR', 'ANO');
  const iKm = idxOf('HODOMETRO');
  const iDtSit = idxOf('DATA ULTIMA SITUACAO');
  const iDtSiad = idxOf('DATA ULT. MOVIM. SIAD');
  const iParada = idxOf('TEMPO PARADA');
  const iDisp = idxOf('INDICE DE DISPON.');
  const iEmp = idxOf('INDICE DE EMPREG.');
  const iMarca = idxOf('MARCA / MODELO', 'MARCA/MODELO');
  const iSitSiad = idxOf('SITUACAO SIAD');
  const iProp = idxOf('PROPRIETARIO');

  const get = (row: string[], idx: number): string =>
    idx >= 0 && idx < row.length ? (row[idx] || '').replace(/\s+/g, ' ').trim() : '';

  const registros: RegistroFrotaPlanilha[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const placa = normalizarPlacaChave(get(r, iPlaca));
    const prefixoViatura = get(r, iPref);
    if (!placa && !prefixoViatura) continue;

    registros.push({
      placa,
      prefixoViatura,
      subclasse: get(r, iSub),
      comando: get(r, iCmd),
      unidadePrincipal: get(r, iUnidPrin),
      nomeUnidadeVeiculo: get(r, iNomeUnid),
      situacao: get(r, iSit),
      motivoBaixa: get(r, iMotivo),
      previsaoLiberacao: get(r, iPrev),
      anoFabricacao: get(r, iAno),
      hodometro: get(r, iKm),
      dataUltimaSituacao: get(r, iDtSit),
      dataUltimaMovSiad: get(r, iDtSiad),
      tempoParada: get(r, iParada),
      indiceDisponibilidade: get(r, iDisp),
      indiceEmpregabilidade: get(r, iEmp),
      marcaModelo: get(r, iMarca),
      situacaoSiad: get(r, iSitSiad),
      proprietario: get(r, iProp),
    });
  }

  return registros;
}

export function construirIndicePlanilhaFrota(
  registros: RegistroFrotaPlanilha[],
  timestampMs: number,
  origem: 'rede' | 'cache'
): IndicePlanilhaFrota {
  const porPlaca = new Map<string, RegistroFrotaPlanilha>();
  const porPrefixoExato = new Map<string, RegistroFrotaPlanilha>();
  const porNumeroPrefixo = new Map<string, RegistroFrotaPlanilha>();

  for (const reg of registros) {
    if (reg.placa && !porPlaca.has(reg.placa)) {
      porPlaca.set(reg.placa, reg);
    }
    const prefNorm = normalizarPrefixoChave(reg.prefixoViatura);
    if (prefNorm && !porPrefixoExato.has(prefNorm)) {
      porPrefixoExato.set(prefNorm, reg);
    }
    const numPref = extrairNumeroPrefixo(reg.prefixoViatura);
    if (numPref && !porNumeroPrefixo.has(numPref)) {
      porNumeroPrefixo.set(numPref, reg);
    }
  }

  return {
    atualizadoEmIso: new Date(timestampMs).toISOString(),
    totalRegistros: registros.length,
    porPlaca,
    porPrefixoExato,
    porNumeroPrefixo,
    origem,
  };
}

let cacheFrotaMemoria: CacheFrotaPersistido | null = null;

async function lerCacheFrotaPersistido(): Promise<CacheFrotaPersistido | null> {
  if (cacheFrotaMemoria) return cacheFrotaMemoria;
  try {
    const salvoIdb = await idbGet<CacheFrotaPersistido>(STORAGE_KEY_FROTA_SHEET_CACHE);
    if (salvoIdb && Array.isArray(salvoIdb.registros) && salvoIdb.timestampMs) {
      cacheFrotaMemoria = salvoIdb;
      safeLocalStorageRemove(STORAGE_KEY_FROTA_SHEET_CACHE);
      return salvoIdb;
    }

    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(STORAGE_KEY_FROTA_SHEET_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheFrotaPersistido;
    if (!parsed || !Array.isArray(parsed.registros) || !parsed.timestampMs) {
      safeLocalStorageRemove(STORAGE_KEY_FROTA_SHEET_CACHE);
      return null;
    }
    cacheFrotaMemoria = parsed;
    void idbSet(STORAGE_KEY_FROTA_SHEET_CACHE, parsed);
    safeLocalStorageRemove(STORAGE_KEY_FROTA_SHEET_CACHE);
    return parsed;
  } catch {
    safeLocalStorageRemove(STORAGE_KEY_FROTA_SHEET_CACHE);
    return null;
  }
}

function salvarCacheFrotaPersistido(registros: RegistroFrotaPlanilha[], timestampMs: number) {
  const payload: CacheFrotaPersistido = { timestampMs, registros };
  cacheFrotaMemoria = payload;
  safeLocalStorageRemove(STORAGE_KEY_FROTA_SHEET_CACHE);
  void idbSet(STORAGE_KEY_FROTA_SHEET_CACHE, payload);
}

let inFlightPromise: Promise<IndicePlanilhaFrota | null> | null = null;

export async function carregarPlanilhaFrotaDrive(
  forcarAtualizacao = false
): Promise<IndicePlanilhaFrota | null> {
  const cached = await lerCacheFrotaPersistido();
  const agora = Date.now();

  if (!forcarAtualizacao && cached && agora - cached.timestampMs < FROTA_CACHE_TTL_MS) {
    return construirIndicePlanilhaFrota(cached.registros, cached.timestampMs, 'cache');
  }

  if (inFlightPromise) {
    return inFlightPromise;
  }

  inFlightPromise = (async () => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(GOOGLE_SHEET_FROTA_CSV_URL, {
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const csvText = await res.text();
      const registros = mapearRegistrosPlanilha(csvText);
      if (registros.length === 0) {
        throw new Error('Planilha sem registros válidos');
      }

      const ts = Date.now();
      salvarCacheFrotaPersistido(registros, ts);
      return construirIndicePlanilhaFrota(registros, ts, 'rede');
    } catch {
      if (cached && cached.registros.length > 0) {
        return construirIndicePlanilhaFrota(cached.registros, cached.timestampMs, 'cache');
      }
      return null;
    } finally {
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
}

export function isViaturaFaltaDeEfetivo(r: RecursoCadAtivo): boolean {
  if (r.categoriaRecurso !== 'VTR' || r.codigoSituacaoRecurso !== 'I') return false;
  const cod = normalizarCodigoMotivoIndisponibilidade(r.idMotivoIndisponibilidadeRecurso);
  const desc = (
    r.motivoIndisponibilidadeDescricao ||
    obterDescricaoMotivoIndisponibilidade(cod) ||
    ''
  )
    .trim()
    .toUpperCase();
  return cod === '48' || desc === 'FALTA DE EFETIVO';
}

export function cruzarViaturaComPlanilhaFrota(
  r: RecursoCadAtivo,
  indice?: IndicePlanilhaFrota | null
): ResultadoCruzamentoFrota {
  if (r.categoriaRecurso !== 'VTR') {
    return {
      encontrado: false,
      vinculoVia: 'Não encontrado',
      auditoriaStatus: 'Não aplicável (recurso de efetivo)',
    };
  }

  if (!indice || indice.totalRegistros === 0) {
    return {
      encontrado: false,
      vinculoVia: 'Não encontrado',
      auditoriaStatus: 'Planilha Drive indisponível no momento',
    };
  }

  const placaCad = normalizarPlacaChave(r.placaMeioMaterial);
  let registro = placaCad ? indice.porPlaca.get(placaCad) : undefined;
  let vinculoVia: ResultadoCruzamentoFrota['vinculoVia'] = registro ? 'Placa' : 'Não encontrado';

  if (!registro) {
    const prefMatNorm = normalizarPrefixoChave(r.prefixoMeioMaterial);
    const prefNorm = normalizarPrefixoChave(r.prefixo);
    registro =
      (prefMatNorm ? indice.porPrefixoExato.get(prefMatNorm) : undefined) ||
      (prefNorm ? indice.porPrefixoExato.get(prefNorm) : undefined);
    if (registro) {
      vinculoVia = 'Prefixo';
    }
  }

  if (!registro) {
    const numMat = extrairNumeroPrefixo(r.prefixoMeioMaterial);
    const numPref = extrairNumeroPrefixo(r.prefixo);
    registro =
      (numMat ? indice.porNumeroPrefixo.get(numMat) : undefined) ||
      (numPref ? indice.porNumeroPrefixo.get(numPref) : undefined);
    if (registro) {
      vinculoVia = 'Prefixo';
    }
  }

  if (!registro) {
    return {
      encontrado: false,
      vinculoVia: 'Não encontrado',
      auditoriaStatus: 'Sem vínculo na Planilha Drive',
    };
  }

  const sheetSitUp = (registro.situacao || '').trim().toUpperCase();
  const sheetDisponivel = sheetSitUp === 'DISPONÍVEL' || sheetSitUp === 'DISPONIVEL';
  const cadAtivo = r.codigoSituacaoRecurso === 'D' || r.codigoSituacaoRecurso === 'E';
  const faltaEfetivo = isViaturaFaltaDeEfetivo(r);

  let auditoriaStatus = '';
  if (cadAtivo && !sheetDisponivel) {
    auditoriaStatus = `DIVERGÊNCIA CRÍTICA: Ativa no CAD (${r.codigoSituacaoRecurso}) / ${registro.situacao} na Planilha`;
  } else if (cadAtivo && sheetDisponivel) {
    auditoriaStatus = 'CONFORME: Disponível/ativa em ambas as bases';
  } else if (faltaEfetivo && sheetDisponivel) {
    auditoriaStatus =
      'CONFORME (Restrição de Empenho): Disponível na Planilha, parada no CAD por Falta de Efetivo';
  } else if (faltaEfetivo && !sheetDisponivel) {
    auditoriaStatus = `DIVERGÊNCIA: Falta de Efetivo no CAD / ${registro.situacao} na Planilha`;
  } else if (sheetDisponivel) {
    const cod = normalizarCodigoMotivoIndisponibilidade(r.idMotivoIndisponibilidadeRecurso);
    const motivoCad =
      r.motivoIndisponibilidadeDescricao ||
      obterDescricaoMotivoIndisponibilidade(cod) ||
      'Indisponível';
    auditoriaStatus = `DIVERGÊNCIA: Indisponível no CAD (${motivoCad}) / Disponível na Planilha`;
  } else {
    auditoriaStatus = `CONFORME: Indisponível no CAD e ${registro.situacao} na Planilha`;
  }

  return {
    encontrado: true,
    vinculoVia,
    registro,
    auditoriaStatus,
  };
}
