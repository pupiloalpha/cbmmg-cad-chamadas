import {
  CodigoOrigemChamada,
  CodigoSituacaoAtendimento,
  CodigoSituacaoChamada,
  CodigoSituacaoEmpenho,
  NaturezaAuxiliar,
  OrgaoAuxiliar,
  UnidadeServicoAuxiliar,
} from '../types/cbm';

export const DICIONARIO_SIGLAS = {
  origem_acionamento: {
    L: 'Ligação / Telefone (193)',
    I: 'Integração de Sistemas',
    B: 'Bombeiro / Registro Interno',
    A: 'Acionamento Automático / Sensor',
  } as Record<CodigoOrigemChamada, string>,

  SituacaoChamada: {
    E: 'Em Andamento',
    A: 'Aguardando Atendimento',
  } as Record<CodigoSituacaoChamada, string>,

  // Chave oficial do CAD: empenho_situacao
  // Campo correspondente na API CAD: codigoSituacaoEmpenhoRecurso
  empenho_situacao: {
    TR: 'terminado',
    ED: 'em direção',
    EN: 'encerramento',
    DP: 'despachado',
    AC: 'a caminho',
    ER: 'em retorno',
    NL: 'no local',
    LI: 'no local intermediário',
    EC: 'em controle',
    SU: 'suspenso',
  } as Record<string, string>,

  // Chave oficial do CAD: chamada_atendimento_situacao
  // Campo correspondente na API CAD: codigoSituacaoAtendimentoChamada
  chamada_atendimento_situacao: {
    ER: 'em retorno',
    NL: 'no local',
    CL: 'classificada',
    DP: 'despachada',
    EC: 'em controle',
    EN: 'encerrada',
    LI: 'local intermediário',
    ED: 'em direção',
    TR: 'terminada',
    AO: 'atribuída ao órgão',
    AC: 'a caminho',
    SU: 'suspenso',
  } as Record<string, string>,

  // Chave oficial do CAD: situacao_recurso
  // Campo correspondente na API CAD: codigoSituacaoRecurso
  situacao_recurso: {
    D: 'disponível',
    E: 'empenhado',
    I: 'indisponível',
  } as Record<string, string>,
};

// Subclasses oficiais de viaturas CBMMG (Carta de Situação da Frota) + siglas operacionais vigentes no CAD
export const SUBCLASSES_VIATURA_CBMMG: Record<string, string> = {
  ABT: 'Auto Bomba Tanque',
  ABTS: 'Auto Bomba Tanque Salvamento',
  ABTF: 'Auto Bomba Tanque Florestal',
  ABS: 'Auto Bomba Salvamento',
  ABSR: 'Auto Bomba Salvamento e Resgate',
  ACA: 'Auto Comando de Área',
  ACE: 'Auto Caçamba Elevatória',
  ACIF: 'Auto Combate Incêndio Florestal',
  AE: 'Auto Escola',
  AEM: 'Auto Escada Mecânica',
  AJ: 'Auto Jamanta',
  AMA: 'Ambulância Administrativa',
  AMB: 'Ambulância',
  APE: 'Auto Plataforma Escada',
  APF: 'Auto Patrulha Florestal (CAD)',
  APP: 'Auto Produtos Perigosos',
  APV: 'Auto Prevenção e Vistoria',
  AR: 'Auto Reboque',
  ARC: 'Aeronave Arcanjo (BOA)',
  ASF: 'Auto Salvamento Florestal',
  ASL: 'Auto Salvamento Leve',
  ASM: 'Auto Salvamento Médio',
  ASP: 'Auto Salvamento Pesado',
  AT: 'Auto Tanque',
  ATB: 'Auto Tanque Bomba',
  ATF: 'Auto Transporte Florestal',
  MB: 'Motocicleta de Bombeiro',
  MO: 'Motocicleta Operacional',
  MR: 'Moto Resgate (CAD)',
  SIB: 'Sistema de Inteligência de Bombeiro',
  TAN: 'Transporte de Animais',
  TC: 'Transporte de Carga',
  TCA: 'Transporte de Combustível de Aviação',
  TE: 'Transporte Especializado',
  TLP: 'Transporte Leve de Pessoal',
  TP: 'Transporte de Pessoal',
  TPA: 'Transporte de Pessoal e Apoio (CAD)',
  TPO: 'Transporte de Pessoal Operacional (CAD)',
  TPP: 'Transporte Pesado de Pessoal',
  UR: 'Unidade de Resgate',
  USA: 'Unidade de Suporte Avançado',
  VOB: 'Viatura Operacional de Bombeiro (CAD)',
  VPR: 'Veículo de Pronta Resposta',
  VRM: 'Veículo de Rota de Manutenção',
  VSP: 'Viatura de Salvamento e Prevenção',
};

const SIGLAS_VIATURA_ORDENADAS = Object.keys(SUBCLASSES_VIATURA_CBMMG).sort(
  (a, b) => b.length - a.length
);

export function obterDescricaoSubclasseViatura(prefixo?: string): string | undefined {
  const limpo = (prefixo || '').trim().toUpperCase();
  if (!limpo) return undefined;
  const semPrefixoBg = limpo.replace(/^BG[-\s]+/, '');
  for (const sigla of SIGLAS_VIATURA_ORDENADAS) {
    if (
      semPrefixoBg === sigla ||
      new RegExp(`^${sigla}(?:[-\\s0-9]|$)`).test(semPrefixoBg)
    ) {
      return SUBCLASSES_VIATURA_CBMMG[sigla];
    }
  }
  return undefined;
}

// Catálogo oficial de motivos de indisponibilidade de recursos (Indisponibilidade_68656573.csv)
export const MOTIVOS_INDISPONIBILIDADE_RECURSO: Record<string, string> = {
  '1': 'VIATURA DUPLICADA',
  '2': 'EMPENHADO EM ATIVIDADE',
  '3': 'DUPLICADO E SUSPENSO',
  '4': 'SIRENE',
  '5': 'TROCA DE OLEO',
  '6': 'ACIDENTE',
  '7': 'FALTA DE MOTORISTA',
  '8': 'RADIO',
  '9': 'TROCA DE PNEU',
  '10': 'TROCA DE VTR',
  '11': 'PANE ELETRICA',
  '12': 'FALTA DE EFETIVO',
  '13': 'PANE MECANICA',
  '14': 'TROCA DE EQUIPE',
  '15': 'LIMPEZA DE VTR',
  '16': 'OUTROS',
  '17': 'DESATIVADO E SUSPENSO',
  '18': 'QCL',
  '19': 'VIATURA DUPLICADA',
  '20': 'EMPENHADO EM ATIVIDADE',
  '34': 'OUTROS',
  '35': 'DESATIVADO E SUSPENSO',
  '37': 'VIATURA DUPLICADA',
  '38': 'EMPENHADO EM ATIVIDADE',
  '39': 'DUPLICADO E SUSPENSO',
  '40': 'SIRENE',
  '41': 'TROCA DE OLEO',
  '42': 'ACIDENTE',
  '43': 'FALTA DE MOTORISTA',
  '44': 'RADIO',
  '45': 'TROCA DE PNEU',
  '46': 'TROCA DE VTR',
  '47': 'PANE ELETRICA',
  '48': 'FALTA DE EFETIVO',
  '49': 'PANE MECANICA',
  '50': 'TROCA DE EQUIPE',
  '51': 'LIMPEZA DE VTR',
  '52': 'OUTROS',
  '53': 'DESATIVADO E SUSPENSO',
  '54': 'QCL',
  '56': 'EMPENHADO EM ATIVIDADE',
  '59': 'TROCA DE OLEO',
  '60': 'ACIDENTE',
  '63': 'TROCA DE PNEU',
  '64': 'TROCA DE VTR',
  '65': 'PANE ELETRICA',
  '67': 'PANE MECANICA',
  '70': 'OUTROS',
  '71': 'DESATIVADO E SUSPENSO',
  '89': 'DESATIVADO E SUSPENSO',
  '111': 'ABASTECIMENTO',
  '112': 'NÃO ATENDIMENTO AO RÁDIO',
  '113': 'AUDIÊNCIA / FÓRUM',
  '131': 'FORUM',
  '151': 'ASSEPSIA',
  '171': 'FALTA DE MACA',
};

// Catálogo oficial de motivos de restrição de empenho de recursos (restri__o_5b014b93.csv)
export const MOTIVOS_RESTRICAO_EMPENHO: Record<string, string> = {
  '481': 'FALTA DE EFETIVO',
  '482': 'FALTA DE MOTORISTA',
  '483': 'PANE ELETRICA',
  '484': 'PANE MECANICA',
  '485': 'ORDEM DA COORDENACAO',
  '486': 'ORDEM DO CBU',
  '487': 'RESTRICAO DE TRAFEGO NOTURNO',
  '488': 'RESTRICAO DE EMPREGO SOB CHUVA',
  '489': 'OUTRAS RESTRICOES',
};

export function normalizarCodigoMotivoIndisponibilidade(
  codigo?: string | number | null
): string | undefined {
  if (codigo === undefined || codigo === null) return undefined;
  const limpo = String(codigo).trim().replace(/\.0+$/, '');
  return limpo || undefined;
}

export function obterDescricaoMotivoIndisponibilidade(
  codigo?: string | number | null
): string | undefined {
  const cod = normalizarCodigoMotivoIndisponibilidade(codigo);
  if (!cod) return undefined;
  return MOTIVOS_INDISPONIBILIDADE_RECURSO[cod];
}

export function normalizarCodigoMotivoRestricao(
  codigo?: string | number | null
): string | undefined {
  return normalizarCodigoMotivoIndisponibilidade(codigo);
}

export function obterDescricaoMotivoRestricao(
  codigo?: string | number | null
): string | undefined {
  const cod = normalizarCodigoMotivoRestricao(codigo);
  if (!cod) return undefined;
  return MOTIVOS_RESTRICAO_EMPENHO[cod];
}

const SIGLAS_MOTIVOS = new Set(['VTR', 'QCL', 'CBU']);
const PREPOSICOES_MOTIVOS = new Set(['DE', 'DO', 'DA', 'EM', 'AO', 'E', 'SOB']);

function formatarTextoCatalogoMotivo(desc: string): string {
  return desc
    .trim()
    .split(/\s+/)
    .map((palavra, idx) => {
      const up = palavra.toUpperCase();
      if (up === '/') return '/';
      if (SIGLAS_MOTIVOS.has(up)) return up;
      if (idx > 0 && PREPOSICOES_MOTIVOS.has(up)) return up.toLowerCase();
      return up.charAt(0) + up.slice(1).toLowerCase();
    })
    .join(' ');
}

export function formatarDescricaoMotivoIndisponibilidade(
  codigo?: string | number | null,
  descricaoDireta?: string
): string {
  const desc = descricaoDireta || obterDescricaoMotivoIndisponibilidade(codigo);
  if (!desc) {
    const cod = normalizarCodigoMotivoIndisponibilidade(codigo);
    return cod ? `Motivo #${cod}` : 'Indisponível';
  }

  return formatarTextoCatalogoMotivo(desc);
}

export function formatarDescricaoMotivoRestricao(
  codigo?: string | number | null,
  descricaoDireta?: string
): string {
  const desc = descricaoDireta || obterDescricaoMotivoRestricao(codigo);
  if (!desc) {
    const cod = normalizarCodigoMotivoRestricao(codigo);
    return cod ? `Restrição #${cod}` : '';
  }

  return formatarTextoCatalogoMotivo(desc);
}

export const CORES_SITUACAO_ATENDIMENTO: Record<string, { bg: string; text: string; hex: string }> = {
  NL: { bg: 'bg-red-50 border-red-300 text-red-700 dark:bg-red-500/20 dark:border-red-500/40 dark:text-red-300', text: 'text-red-600 dark:text-red-400', hex: '#ef4444' }, // no local (crítico)
  ED: { bg: 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-500/20 dark:border-amber-500/40 dark:text-amber-300', text: 'text-amber-600 dark:text-amber-400', hex: '#f59e0b' }, // em direção
  DP: { bg: 'bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-500/20 dark:border-blue-500/40 dark:text-blue-300', text: 'text-blue-600 dark:text-blue-400', hex: '#3b82f6' }, // despachada
  EC: { bg: 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-500/20 dark:border-emerald-500/40 dark:text-emerald-300', text: 'text-emerald-600 dark:text-emerald-400', hex: '#10b981' }, // em controle
  CL: { bg: 'bg-purple-50 border-purple-300 text-purple-700 dark:bg-purple-500/20 dark:border-purple-500/40 dark:text-purple-300', text: 'text-purple-600 dark:text-purple-400', hex: '#a855f7' }, // classificada
  AO: { bg: 'bg-cyan-50 border-cyan-300 text-cyan-800 dark:bg-cyan-500/20 dark:border-cyan-500/40 dark:text-cyan-300', text: 'text-cyan-600 dark:text-cyan-400', hex: '#06b6d4' }, // atribuída ao órgão
  LI: { bg: 'bg-orange-50 border-orange-300 text-orange-800 dark:bg-orange-500/20 dark:border-orange-500/40 dark:text-orange-300', text: 'text-orange-600 dark:text-orange-400', hex: '#ea580c' }, // local intermediário
  ER: { bg: 'bg-slate-100 border-slate-300 text-slate-700 dark:bg-slate-500/20 dark:border-slate-500/40 dark:text-slate-300', text: 'text-slate-600 dark:text-slate-400', hex: '#64748b' }, // em retorno
  EN: { bg: 'bg-indigo-50 border-indigo-300 text-indigo-700 dark:bg-indigo-500/20 dark:border-indigo-500/40 dark:text-indigo-300', text: 'text-indigo-600 dark:text-indigo-400', hex: '#6366f1' }, // encerrada
  TR: { bg: 'bg-zinc-100 border-zinc-300 text-zinc-700 dark:bg-zinc-600/20 dark:border-zinc-600/40 dark:text-zinc-300', text: 'text-zinc-600 dark:text-zinc-400', hex: '#71717a' }, // terminada
  AC: { bg: 'bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-500/20 dark:border-blue-500/40 dark:text-blue-300', text: 'text-blue-600 dark:text-blue-400', hex: '#3b82f6' }, // a caminho
  SU: { bg: 'bg-purple-50 border-purple-300 text-purple-700 dark:bg-purple-500/20 dark:border-purple-500/40 dark:text-purple-300', text: 'text-purple-600 dark:text-purple-400', hex: '#a855f7' }, // suspenso
};

export const CORES_SITUACAO_EMPENHO: Record<string, { bg: string; text: string; hex: string; dot?: string }> = {
  NL: { bg: 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-500/20 dark:border-emerald-500/40 dark:text-emerald-300', text: 'text-emerald-600 dark:text-emerald-400', hex: '#10b981', dot: 'bg-emerald-500 dark:bg-emerald-400' }, // no local
  ED: { bg: 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-500/20 dark:border-amber-500/40 dark:text-amber-300', text: 'text-amber-600 dark:text-amber-400', hex: '#f59e0b', dot: 'bg-amber-500 dark:bg-amber-400' }, // em direção
  AC: { bg: 'bg-blue-50 border-blue-300 text-blue-700 dark:bg-blue-500/20 dark:border-blue-500/40 dark:text-blue-300', text: 'text-blue-600 dark:text-blue-400', hex: '#3b82f6', dot: 'bg-blue-500 dark:bg-blue-400' }, // a caminho
  DP: { bg: 'bg-cyan-50 border-cyan-300 text-cyan-800 dark:bg-cyan-500/20 dark:border-cyan-500/40 dark:text-cyan-300', text: 'text-cyan-600 dark:text-cyan-400', hex: '#06b6d4', dot: 'bg-cyan-500 dark:bg-cyan-400' }, // despachado
  EC: { bg: 'bg-teal-50 border-teal-300 text-teal-800 dark:bg-teal-500/20 dark:border-teal-500/40 dark:text-teal-300', text: 'text-teal-600 dark:text-teal-400', hex: '#14b8a6', dot: 'bg-teal-500 dark:bg-teal-400' }, // em controle
  ER: { bg: 'bg-slate-100 border-slate-300 text-slate-700 dark:bg-slate-500/20 dark:border-slate-500/40 dark:text-slate-300', text: 'text-slate-600 dark:text-slate-400', hex: '#64748b', dot: 'bg-slate-500 dark:bg-slate-400' }, // em retorno
  LI: { bg: 'bg-orange-50 border-orange-300 text-orange-800 dark:bg-orange-500/20 dark:border-orange-500/40 dark:text-orange-300', text: 'text-orange-600 dark:text-orange-400', hex: '#ea580c', dot: 'bg-orange-500 dark:bg-orange-400' }, // no local intermediário
  EN: { bg: 'bg-indigo-50 border-indigo-300 text-indigo-700 dark:bg-indigo-500/20 dark:border-indigo-500/40 dark:text-indigo-300', text: 'text-indigo-600 dark:text-indigo-400', hex: '#6366f1', dot: 'bg-indigo-500 dark:bg-indigo-400' }, // encerramento
  TR: { bg: 'bg-zinc-100 border-zinc-300 text-zinc-700 dark:bg-zinc-600/20 dark:border-zinc-600/40 dark:text-zinc-300', text: 'text-zinc-600 dark:text-zinc-400', hex: '#71717a', dot: 'bg-zinc-500 dark:bg-zinc-400' }, // terminado
  SU: { bg: 'bg-purple-50 border-purple-300 text-purple-700 dark:bg-purple-500/20 dark:border-purple-500/40 dark:text-purple-300', text: 'text-purple-600 dark:text-purple-400', hex: '#a855f7', dot: 'bg-purple-500 dark:bg-purple-400' }, // suspenso
};

export function formatarTextoSigla(texto: string): string {
  if (!texto) return '';
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function obterDescricaoSituacaoAtendimento(sigla: string): string {
  const s = sigla?.toUpperCase() as CodigoSituacaoAtendimento;
  const desc = DICIONARIO_SIGLAS.chamada_atendimento_situacao[s];
  return desc ? formatarTextoSigla(desc) : sigla;
}

export function obterDescricaoSituacaoEmpenho(sigla: string): string {
  const s = sigla?.toUpperCase() as CodigoSituacaoEmpenho;
  const desc = DICIONARIO_SIGLAS.empenho_situacao[s];
  return desc ? formatarTextoSigla(desc) : sigla;
}

export const UNIDADES_SERVICO_CBMMG: UnidadeServicoAuxiliar[] = [
  // 1º COB - RMBH e Região Central / Centro-Oeste
  { id: 101, nome: '1º BBM - Belo Horizonte Sul', sigla: '1º BBM', cob: '1º COB', bbm: '1º BBM', municipioSede: 'Belo Horizonte', latitudeSede: -19.9238, longitudeSede: -43.9405 },
  { id: 102, nome: '2º BBM - Contagem e Betim', sigla: '2º BBM', cob: '1º COB', bbm: '2º BBM', municipioSede: 'Contagem', latitudeSede: -19.9320, longitudeSede: -44.0539 },
  { id: 103, nome: '3º BBM - Belo Horizonte Norte / Pampulha', sigla: '3º BBM', cob: '1º COB', bbm: '3º BBM', municipioSede: 'Belo Horizonte', latitudeSede: -19.8519, longitudeSede: -43.9559 },
  { id: 110, nome: '10º BBM - Divinópolis', sigla: '10º BBM', cob: '1º COB', bbm: '10º BBM', municipioSede: 'Divinópolis', latitudeSede: -20.1444, longitudeSede: -44.8912 },
  { id: 105, nome: '5ª Cia Ind - Sete Lagoas', sigla: '5ª Cia Ind', cob: '1º COB', bbm: '3º BBM', ciaInd: '5ª Cia Ind', municipioSede: 'Sete Lagoas', latitudeSede: -19.4608, longitudeSede: -44.2469 },

  // 2º COB - Triângulo Mineiro e Alto Paranaíba
  { id: 205, nome: '5º BBM - Uberlândia', sigla: '5º BBM', cob: '2º COB', bbm: '5º BBM', municipioSede: 'Uberlândia', latitudeSede: -18.9186, longitudeSede: -48.2772 },
  { id: 208, nome: '8º BBM - Uberaba', sigla: '8º BBM', cob: '2º COB', bbm: '8º BBM', municipioSede: 'Uberaba', latitudeSede: -19.7472, longitudeSede: -47.9392 },
  { id: 212, nome: '12º BBM - Patos de Minas', sigla: '12º BBM', cob: '2º COB', bbm: '12º BBM', municipioSede: 'Patos de Minas', latitudeSede: -18.5789, longitudeSede: -46.5181 },

  // 3º COB - Zona da Mata e Campo das Vertentes
  { id: 304, nome: '4º BBM - Juiz de Fora', sigla: '4º BBM', cob: '3º COB', bbm: '4º BBM', municipioSede: 'Juiz de Fora', latitudeSede: -21.7642, longitudeSede: -43.3496 },
  { id: 302, nome: '2ª Cia Ind - Barbacena', sigla: '2ª Cia Ind', cob: '3º COB', bbm: '4º BBM', ciaInd: '2ª Cia Ind', municipioSede: 'Barbacena', latitudeSede: -21.2258, longitudeSede: -43.7744 },

  // 4º COB - Norte de Minas e Noroeste
  { id: 407, nome: '7º BBM - Montes Claros', sigla: '7º BBM', cob: '4º COB', bbm: '7º BBM', municipioSede: 'Montes Claros', latitudeSede: -16.7282, longitudeSede: -43.8616 },
  { id: 406, nome: '6ª Cia Ind - Diamantina', sigla: '6ª Cia Ind', cob: '4º COB', bbm: '7º BBM', ciaInd: '6ª Cia Ind', municipioSede: 'Diamantina', latitudeSede: -18.2436, longitudeSede: -43.6033 },

  // 5º COB - Leste de Minas e Vale do Aço
  { id: 506, nome: '6º BBM - Governador Valadares', sigla: '6º BBM', cob: '5º COB', bbm: '6º BBM', municipioSede: 'Governador Valadares', latitudeSede: -18.8547, longitudeSede: -41.9547 },
  { id: 511, nome: '11º BBM - Ipatinga / Vale do Aço', sigla: '11º BBM', cob: '5º COB', bbm: '11º BBM', municipioSede: 'Ipatinga', latitudeSede: -19.4683, longitudeSede: -42.5367 },

  // 6º COB - Sul de Minas
  { id: 609, nome: '9º BBM - Varginha', sigla: '9º BBM', cob: '6º COB', bbm: '9º BBM', municipioSede: 'Varginha', latitudeSede: -21.5558, longitudeSede: -45.4308 },
  { id: 601, nome: '1ª Cia Ind - Poços de Caldas', sigla: '1ª Cia Ind', cob: '6º COB', bbm: '9º BBM', ciaInd: '1ª Cia Ind', municipioSede: 'Poços de Caldas', latitudeSede: -21.7895, longitudeSede: -46.5642 },
  { id: 607, nome: '7ª Cia Ind - Pouso Alegre', sigla: '7ª Cia Ind', cob: '6º COB', bbm: '9º BBM', ciaInd: '7ª Cia Ind', municipioSede: 'Pouso Alegre', latitudeSede: -22.2300, longitudeSede: -45.9367 },

  // CEB - Comando Especializado de Bombeiros (Sem área territorial definida — atuação em todo o Estado)
  { id: 199, nome: 'BEMAD - Batalhão de Emergências Ambientais e Desastres', sigla: 'BEMAD', cob: 'CEB', bbm: 'BEMAD', semAreaDefinida: true, municipioSede: 'Atuação Estadual (Sede BH)' },
  { id: 198, nome: 'BOA - Batalhão de Operações Aéreas (Arcanjo)', sigla: 'BOA', cob: 'CEB', bbm: 'BOA', semAreaDefinida: true, municipioSede: 'Atuação Estadual (Sede BH)' },
  { id: 1981, nome: '1ª CEOA / BOA - Base Pampulha (Belo Horizonte)', sigla: '1ª CEOA', cob: 'CEB', bbm: 'BOA', subunidade: '1ª CEOA', semAreaDefinida: true, municipioSede: 'Base Belo Horizonte (Atuação Estadual)' },
  { id: 1982, nome: '2ª CEOA / BOA - Base Varginha', sigla: '2ª CEOA', cob: 'CEB', bbm: 'BOA', subunidade: '2ª CEOA', semAreaDefinida: true, municipioSede: 'Base Varginha (Atuação Estadual)' },
  { id: 1983, nome: '3ª CEOA / BOA - Base Montes Claros', sigla: '3ª CEOA', cob: 'CEB', bbm: 'BOA', subunidade: '3ª CEOA', semAreaDefinida: true, municipioSede: 'Base Montes Claros (Atuação Estadual)' },
  { id: 1984, nome: '4ª CEOA / BOA - Base Uberaba', sigla: '4ª CEOA', cob: 'CEB', bbm: 'BOA', subunidade: '4ª CEOA', semAreaDefinida: true, municipioSede: 'Base Uberaba (Atuação Estadual)' },
  { id: 1985, nome: '5ª CEOA / BOA - Base Governador Valadares', sigla: '5ª CEOA', cob: 'CEB', bbm: 'BOA', subunidade: '5ª CEOA', semAreaDefinida: true, municipioSede: 'Base Gov. Valadares (Atuação Estadual)' },
  { id: 1986, nome: '6ª CEOA / BOA - Base Juiz de Fora', sigla: '6ª CEOA', cob: 'CEB', bbm: 'BOA', subunidade: '6ª CEOA', semAreaDefinida: true, municipioSede: 'Base Juiz de Fora (Atuação Estadual)' },

  // ADM / APOIO - Órgãos de Direção, Apoio Técnico, Ensino e Despacho
  { id: 901, nome: 'ABM - Academia de Bombeiros Militar', sigla: 'ABM', cob: 'ADM / APOIO', bbm: 'ABM', semAreaDefinida: true, municipioSede: 'Belo Horizonte (Ensino)' },
  { id: 902, nome: 'CAT - Centro de Atividades Técnicas', sigla: 'CAT', cob: 'ADM / APOIO', bbm: 'CAT', semAreaDefinida: true, municipioSede: 'Belo Horizonte (Técnico)' },
  { id: 903, nome: 'DAT - Diretoria de Assuntos Técnicos', sigla: 'DAT', cob: 'ADM / APOIO', bbm: 'DAT', semAreaDefinida: true, municipioSede: 'Belo Horizonte (Direção)' },
  { id: 904, nome: 'Apoio / Direção (COBOM, CSM, EMBM, DRH)', sigla: 'Apoio / Direção', cob: 'ADM / APOIO', bbm: 'Apoio / Direção', semAreaDefinida: true, municipioSede: 'Belo Horizonte (Apoio)' },
];

export interface GrupoNaturezaDef {
  letra: string;
  nome: string;
  rotuloCompleto: string;
  categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR' | 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS';
  categoriaCurta: 'Categoria II - Típicas BM' | 'Categoria III - SIDS';
  cor: string;
}

export const GRUPOS_NATUREZAS_CBMMG: Record<string, GrupoNaturezaDef> = {
  // CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR
  O: {
    letra: 'O',
    nome: 'REFERENTE À EXPLOSÃO E INCÊNDIO',
    rotuloCompleto: 'O - REFERENTE À EXPLOSÃO E INCÊNDIO',
    categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR',
    categoriaCurta: 'Categoria II - Típicas BM',
    cor: '#ef4444',
  },
  P: {
    letra: 'P',
    nome: 'REFERENTE À PREVENÇÃO E VISTORIA',
    rotuloCompleto: 'P - REFERENTE À PREVENÇÃO E VISTORIA',
    categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR',
    categoriaCurta: 'Categoria II - Típicas BM',
    cor: '#f59e0b',
  },
  R: {
    letra: 'R',
    nome: 'REFERENTE ÀS ATIVIDADES DE DEFESA CIVIL',
    rotuloCompleto: 'R - REFERENTE ÀS ATIVIDADES DE DEFESA CIVIL',
    categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR',
    categoriaCurta: 'Categoria II - Típicas BM',
    cor: '#eab308',
  },
  S: {
    letra: 'S',
    nome: 'REFERENTE À BUSCA E SALVAMENTO',
    rotuloCompleto: 'S - REFERENTE À BUSCA E SALVAMENTO',
    categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR',
    categoriaCurta: 'Categoria II - Típicas BM',
    cor: '#f97316',
  },
  V: {
    letra: 'V',
    nome: 'REFERENTE AO ATENDIMENTO PRÉ-HOSPITALAR (APH)',
    rotuloCompleto: 'V - REFERENTE AO ATENDIMENTO PRÉ-HOSPITALAR (APH)',
    categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR',
    categoriaCurta: 'Categoria II - Típicas BM',
    cor: '#ec4899',
  },

  // CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS
  A: {
    letra: 'A',
    nome: 'AÇÕES DE DEFESA SOCIAL',
    rotuloCompleto: 'A - AÇÕES DE DEFESA SOCIAL',
    categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS',
    categoriaCurta: 'Categoria III - SIDS',
    cor: '#3b82f6',
  },
  Q: {
    letra: 'Q',
    nome: 'DEMONSTRAÇÕES, PALESTRAS E TREINAMENTOS',
    rotuloCompleto: 'Q - DEMONSTRAÇÕES, PALESTRAS E TREINAMENTOS',
    categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS',
    categoriaCurta: 'Categoria III - SIDS',
    cor: '#8b5cf6',
  },
  W: {
    letra: 'W',
    nome: 'PROCEDIMENTOS ADMINISTRATIVOS CIAD',
    rotuloCompleto: 'W - PROCEDIMENTOS ADMINISTRATIVOS CIAD',
    categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS',
    categoriaCurta: 'Categoria III - SIDS',
    cor: '#6366f1',
  },
  Y: {
    letra: 'Y',
    nome: 'OPERAÇÕES DE DEFESA SOCIAL',
    rotuloCompleto: 'Y - OPERAÇÕES DE DEFESA SOCIAL',
    categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS',
    categoriaCurta: 'Categoria III - SIDS',
    cor: '#06b6d4',
  },
  X: {
    letra: 'X',
    nome: 'COORDENAÇÃO E CONTROLE OPERACIONAL E ADMINISTRATIVO',
    rotuloCompleto: 'X - COORDENAÇÃO E CONTROLE OPERACIONAL E ADMINISTRATIVO',
    categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS',
    categoriaCurta: 'Categoria III - SIDS',
    cor: '#14b8a6',
  },
  U: {
    letra: 'U',
    nome: 'COMUNICAÇÕES, DENÚNCIAS, RECLAMAÇÕES E SOLICITAÇÕES DIVERSAS',
    rotuloCompleto: 'U - COMUNICAÇÕES, DENÚNCIAS, RECLAMAÇÕES E SOLICITAÇÕES DIVERSAS',
    categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS',
    categoriaCurta: 'Categoria III - SIDS',
    cor: '#64748b',
  },
};

export const ESTRUTURA_CATEGORIAS_SIDS = [
  {
    categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR',
    sigla: 'CAT_II',
    grupos: [
      GRUPOS_NATUREZAS_CBMMG.O,
      GRUPOS_NATUREZAS_CBMMG.P,
      GRUPOS_NATUREZAS_CBMMG.R,
      GRUPOS_NATUREZAS_CBMMG.S,
      GRUPOS_NATUREZAS_CBMMG.V,
    ],
  },
  {
    categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS',
    sigla: 'CAT_III',
    grupos: [
      GRUPOS_NATUREZAS_CBMMG.A,
      GRUPOS_NATUREZAS_CBMMG.Q,
      GRUPOS_NATUREZAS_CBMMG.W,
      GRUPOS_NATUREZAS_CBMMG.Y,
      GRUPOS_NATUREZAS_CBMMG.X,
      GRUPOS_NATUREZAS_CBMMG.U,
    ],
  },
];

export const CATALOGO_NATUREZAS_CBMMG: NaturezaAuxiliar[] = [
  // CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR
  // O - REFERENTE À EXPLOSÃO E INCÊNDIO
  { id: 101, codigo: 'O01.001', descricao: 'Incêndio em Vegetação / Florestal', grupo: 'O - REFERENTE À EXPLOSÃO E INCÊNDIO', letraGrupo: 'O', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#ef4444' },
  { id: 102, codigo: 'O01.002', descricao: 'Incêndio em Edificação Residencial', grupo: 'O - REFERENTE À EXPLOSÃO E INCÊNDIO', letraGrupo: 'O', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#ef4444' },
  { id: 103, codigo: 'O01.003', descricao: 'Incêndio em Edificação Comercial / Industrial', grupo: 'O - REFERENTE À EXPLOSÃO E INCÊNDIO', letraGrupo: 'O', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#ef4444' },
  { id: 104, codigo: 'O01.004', descricao: 'Incêndio em Veículo Automotor', grupo: 'O - REFERENTE À EXPLOSÃO E INCÊNDIO', letraGrupo: 'O', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Média', corGrupo: '#ef4444' },
  { id: 105, codigo: 'O01.005', descricao: 'Incêndio em Lote Vago / Entulho', grupo: 'O - REFERENTE À EXPLOSÃO E INCÊNDIO', letraGrupo: 'O', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Baixa', corGrupo: '#ef4444' },
  { id: 106, codigo: 'O02.001', descricao: 'Explosão / Risco de Explosão por GLP ou Combustível', grupo: 'O - REFERENTE À EXPLOSÃO E INCÊNDIO', letraGrupo: 'O', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#ef4444' },

  // P - REFERENTE À PREVENÇÃO E VISTORIA
  { id: 201, codigo: 'P01.001', descricao: 'Vistoria Preventiva Operacional em Edificação', grupo: 'P - REFERENTE À PREVENÇÃO E VISTORIA', letraGrupo: 'P', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Baixa', corGrupo: '#f59e0b' },
  { id: 202, codigo: 'P01.002', descricao: 'Fiscalização de Evento de Grande Público / AVCB', grupo: 'P - REFERENTE À PREVENÇÃO E VISTORIA', letraGrupo: 'P', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Média', corGrupo: '#f59e0b' },
  { id: 203, codigo: 'P02.001', descricao: 'Inspeção Técnica de Risco Pós-Sinistro', grupo: 'P - REFERENTE À PREVENÇÃO E VISTORIA', letraGrupo: 'P', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Baixa', corGrupo: '#f59e0b' },

  // R - REFERENTE ÀS ATIVIDADES DE DEFESA CIVIL
  { id: 301, codigo: 'R01.001', descricao: 'Risco Iminente de Desabamento / Colapso Estrutural', grupo: 'R - REFERENTE ÀS ATIVIDADES DE DEFESA CIVIL', letraGrupo: 'R', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#eab308' },
  { id: 302, codigo: 'R01.002', descricao: 'Alagamento / Inundação com Pessoas Ilhadas', grupo: 'R - REFERENTE ÀS ATIVIDADES DE DEFESA CIVIL', letraGrupo: 'R', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#eab308' },
  { id: 303, codigo: 'R01.003', descricao: 'Queda ou Risco Iminente de Queda de Árvore', grupo: 'R - REFERENTE ÀS ATIVIDADES DE DEFESA CIVIL', letraGrupo: 'R', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Média', corGrupo: '#eab308' },
  { id: 304, codigo: 'R02.001', descricao: 'Deslizamento de Encosta / Talude com Risco', grupo: 'R - REFERENTE ÀS ATIVIDADES DE DEFESA CIVIL', letraGrupo: 'R', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#eab308' },

  // S - REFERENTE À BUSCA E SALVAMENTO
  { id: 401, codigo: 'S01.001', descricao: 'Acidente de Trânsito com Vítima Presa às Ferragens', grupo: 'S - REFERENTE À BUSCA E SALVAMENTO', letraGrupo: 'S', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#f97316' },
  { id: 402, codigo: 'S02.001', descricao: 'Salvamento Aquático / Afogamento em Andamento', grupo: 'S - REFERENTE À BUSCA E SALVAMENTO', letraGrupo: 'S', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#f97316' },
  { id: 403, codigo: 'S02.002', descricao: 'Busca de Pessoa Perdida em Mata ou Local de Difícil Acesso', grupo: 'S - REFERENTE À BUSCA E SALVAMENTO', letraGrupo: 'S', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#f97316' },
  { id: 404, codigo: 'S03.001', descricao: 'Salvamento de Pessoa em Altura / Elevador / Poço', grupo: 'S - REFERENTE À BUSCA E SALVAMENTO', letraGrupo: 'S', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Média', corGrupo: '#f97316' },
  { id: 405, codigo: 'S04.001', descricao: 'Captura de Animal Silvestre / Serpente Peçonhenta', grupo: 'S - REFERENTE À BUSCA E SALVAMENTO', letraGrupo: 'S', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Média', corGrupo: '#f97316' },
  { id: 406, codigo: 'S04.002', descricao: 'Risco ou Ataque de Insetos / Abelhas / Marimbondos', grupo: 'S - REFERENTE À BUSCA E SALVAMENTO', letraGrupo: 'S', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#f97316' },

  // V - REFERENTE AO ATENDIMENTO PRÉ-HOSPITALAR (APH)
  { id: 501, codigo: 'V01.001', descricao: 'Parada Cardiorrespiratória (PCR) / Mal Súbito Grave', grupo: 'V - REFERENTE AO ATENDIMENTO PRÉ-HOSPITALAR (APH)', letraGrupo: 'V', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#ec4899' },
  { id: 502, codigo: 'V01.002', descricao: 'Trauma Grave / Queda de Nível com Lesões Múltiplas', grupo: 'V - REFERENTE AO ATENDIMENTO PRÉ-HOSPITALAR (APH)', letraGrupo: 'V', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#ec4899' },
  { id: 503, codigo: 'V01.003', descricao: 'Crise Convulsiva / Perda de Consciência em Via Pública', grupo: 'V - REFERENTE AO ATENDIMENTO PRÉ-HOSPITALAR (APH)', letraGrupo: 'V', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Média', corGrupo: '#ec4899' },
  { id: 504, codigo: 'V01.004', descricao: 'Queimadura Térmica ou Química Grave', grupo: 'V - REFERENTE AO ATENDIMENTO PRÉ-HOSPITALAR (APH)', letraGrupo: 'V', categoria: 'CATEGORIA II - OCORRÊNCIAS TÍPICAS DE BOMBEIRO MILITAR', prioridadeSugerida: 'Alta', corGrupo: '#ec4899' },

  // CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS
  // A - AÇÕES DE DEFESA SOCIAL
  { id: 601, codigo: 'A01.001', descricao: 'Apoio em Ação de Defesa Social Integrada (PMMG/PCMG)', grupo: 'A - AÇÕES DE DEFESA SOCIAL', letraGrupo: 'A', categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS', prioridadeSugerida: 'Média', corGrupo: '#3b82f6' },
  { id: 602, codigo: 'A02.001', descricao: 'Preservação de Local de Crime / Isolamento Integrado', grupo: 'A - AÇÕES DE DEFESA SOCIAL', letraGrupo: 'A', categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS', prioridadeSugerida: 'Baixa', corGrupo: '#3b82f6' },

  // Q - DEMONSTRAÇÕES, PALESTRAS E TREINAMENTOS
  { id: 701, codigo: 'Q01.001', descricao: 'Instrução / Simulado de Emergência e Evacuação', grupo: 'Q - DEMONSTRAÇÕES, PALESTRAS E TREINAMENTOS', letraGrupo: 'Q', categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS', prioridadeSugerida: 'Baixa', corGrupo: '#8b5cf6' },
  { id: 702, codigo: 'Q02.001', descricao: 'Palestra Educativa de Prevenção a Acidentes e Incêndios', grupo: 'Q - DEMONSTRAÇÕES, PALESTRAS E TREINAMENTOS', letraGrupo: 'Q', categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS', prioridadeSugerida: 'Baixa', corGrupo: '#8b5cf6' },

  // W - PROCEDIMENTOS ADMINISTRATIVOS CIAD
  { id: 801, codigo: 'W01.001', descricao: 'Registro de Atendimento Administrativo CIAD / SIDS', grupo: 'W - PROCEDIMENTOS ADMINISTRATIVOS CIAD', letraGrupo: 'W', categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS', prioridadeSugerida: 'Baixa', corGrupo: '#6366f1' },

  // Y - OPERAÇÕES DE DEFESA SOCIAL
  { id: 901, codigo: 'Y01.001', descricao: 'Operação Férias Mais Seguras / Operação Alferes', grupo: 'Y - OPERAÇÕES DE DEFESA SOCIAL', letraGrupo: 'Y', categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS', prioridadeSugerida: 'Média', corGrupo: '#06b6d4' },
  { id: 902, codigo: 'Y02.001', descricao: 'Operação Integrada de Trânsito Rodoviário / Carnaval', grupo: 'Y - OPERAÇÕES DE DEFESA SOCIAL', letraGrupo: 'Y', categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS', prioridadeSugerida: 'Média', corGrupo: '#06b6d4' },

  // X - COORDENAÇÃO E CONTROLE OPERACIONAL E ADMINISTRATIVO
  { id: 951, codigo: 'X01.001', descricao: 'Coordenação de Sala de Operações / Posto de Comando Avançado', grupo: 'X - COORDENAÇÃO E CONTROLE OPERACIONAL E ADMINISTRATIVO', letraGrupo: 'X', categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS', prioridadeSugerida: 'Alta', corGrupo: '#14b8a6' },

  // U - COMUNICAÇÕES, DENÚNCIAS, RECLAMAÇÕES E SOLICITAÇÕES DIVERSAS
  { id: 981, codigo: 'U01.001', descricao: 'Solicitação de Informação / Triagem e Apoio ao Cidadão 193', grupo: 'U - COMUNICAÇÕES, DENÚNCIAS, RECLAMAÇÕES E SOLICITAÇÕES DIVERSAS', letraGrupo: 'U', categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS', prioridadeSugerida: 'Baixa', corGrupo: '#64748b' },
  { id: 982, codigo: 'U02.001', descricao: 'Denúncia de Irregularidade em Prevenção contra Incêndio', grupo: 'U - COMUNICAÇÕES, DENÚNCIAS, RECLAMAÇÕES E SOLICITAÇÕES DIVERSAS', letraGrupo: 'U', categoria: 'CATEGORIA III - AÇÕES E OPERAÇÕES DECORRENTES DO SIDS', prioridadeSugerida: 'Baixa', corGrupo: '#64748b' },
];

export const ORGAOS_AUXILIARES_CBMMG: OrgaoAuxiliar[] = [
  { id: 1, sigla: 'CBMMG', nome: 'Corpo de Bombeiros Militar de Minas Gerais', tipo: 'Titular' },
  { id: 2, sigla: 'PMMG', nome: 'Polícia Militar de Minas Gerais', tipo: 'Segurança' },
  { id: 3, sigla: 'PCMG', nome: 'Polícia Civil de Minas Gerais', tipo: 'Investigação/Perícia' },
  { id: 4, sigla: 'SAMU 192', nome: 'Serviço de Atendimento Móvel de Urgência', tipo: 'Saúde' },
  { id: 5, sigla: 'DEFESA CIVIL', nome: 'Coordenadoria Estadual de Defesa Civil (CEDEC)', tipo: 'Defesa Civil' },
  { id: 6, sigla: 'CEMIG', nome: 'Companhia Energética de Minas Gerais', tipo: 'Concessionária' },
  { id: 7, sigla: 'COPASA', nome: 'Companhia de Saneamento de Minas Gerais', tipo: 'Concessionária' },
  { id: 8, sigla: 'DER-MG', nome: 'Departamento de Edificações e Estradas de Rodagem de MG', tipo: 'Trânsito Rodoviário' },
  { id: 9, sigla: 'PRF', nome: 'Polícia Rodoviária Federal', tipo: 'Segurança Rodoviária' },
  { id: 10, sigla: 'CONCESSIONÁRIA', nome: 'Concessionária de Rodovias (Arteris / EPR / Eco135)', tipo: 'Apoio Rodoviário' },
];
