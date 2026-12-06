import {
  DICIONARIO_SIGLAS,
  formatarDescricaoMotivoIndisponibilidade,
  formatarDescricaoMotivoRestricao,
  normalizarCodigoMotivoIndisponibilidade,
  normalizarCodigoMotivoRestricao,
  obterDescricaoSituacaoAtendimento,
  obterDescricaoSubclasseViatura,
} from '../data/catalogoAuxiliares';
import { ChamadaAtiva, RecursoCadAtivo, RecursoEmpenhoBase } from '../types/cbm';
import {
  calcularResumoRecursosBase,
  classificarCategoriaRecursoEmpenho,
  formatarNumeroChamadaCad,
  obterReferenciaTemporalChamadas,
  parseDataCadParaIso,
} from './cbmStorage';
import {
  cruzarViaturaComPlanilhaFrota,
  IndicePlanilhaFrota,
  isViaturaFaltaDeEfetivo,
} from './frotaSheetService';

export type FormatoCsvExportacao = 'cad' | 'completo';

function formatarDataHoraCadCSV(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';

  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    partes.find((p) => p.type === type)?.value || '00';

  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}:${get('second')}`;
}

function formatarNaturezaCadCSV(c: ChamadaAtiva): string {
  const codRaw =
    c.codigoNaturezaRaw || (c.codigoNatureza ? c.codigoNatureza.replace(/\./g, '').toUpperCase() : '');
  const desc = (c.descricaoNatureza || '').trim();
  const flagCt = c.tentado ? '(T)' : '(C)';

  const codPrio =
    c.codigoPrioridadeCad ||
    (c.prioridade === 'Alta' ? '1' : c.prioridade === 'Baixa' ? '3' : '2');
  const labelPrio =
    codPrio === '1'
      ? '1 - Alta'
      : codPrio === '2'
      ? '2 - Média'
      : codPrio === '3'
      ? '3 - Baixa'
      : `${codPrio} - ${c.prioridade || 'Média'}`;

  const prefixo = codRaw ? `${codRaw} - ` : '';
  return `${prefixo}${desc} ${flagCt} (Prioridade: ${labelPrio})`;
}

function inferirTipoClassificacaoCad(c: ChamadaAtiva): string {
  if ((c.codigoSituacaoAtendimentoChamada || '').toUpperCase() !== 'CL') {
    return '';
  }
  return c.naturezaAtividade ? 'ATIVIDADE' : 'BOLETIM DE OCORRENCIA';
}

function escapeCSVSemicolon(val: unknown): string {
  if (val === null || val === undefined) return '';
  let str = String(val);

  // Prevenção contra CSV Formula Injection em planilhas (Excel/LibreOffice),
  // preservando números negativos legítimos (ex: latitude/longitude).
  const isNumericValue = typeof val === 'number' || /^-?\d+(\.\d+)?$/.test(str.trim());
  if (!isNumericValue && /^[ \t\r\n]*[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (str.includes(';') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportarChamadasParaCSV(
  chamadas: ChamadaAtiva[],
  nomeArquivo = 'cbmmg_chamadas_ativas.csv',
  formato: FormatoCsvExportacao = 'cad'
): boolean {
  if (!chamadas || chamadas.length === 0) {
    return false;
  }

  // Cabeçalho oficial de 16 colunas idêntico ao exportado pelo Sistema CAD Java
  const cabecalhosCad = [
    'Nº chamada',
    'Nº REDS',
    'Data/hora de criação',
    'Local do fato',
    'Latitude  do local',
    'Longitude do local',
    'Natureza',
    'Unidade Responsável',
    'Recursos empenhados',
    'Alerta',
    'Destaque',
    'Envolve autoridade',
    'Tipo de classificação',
    'Situação',
    'Data/hora da situação atual',
    'Evento associado',
  ];

  const cabecalhosCompletos = [
    ...cabecalhosCad,
    'Município',
    'COB / Comando',
    'BBM / Unidade',
    'Cia Ind / CEOA',
    'Área Territorial',
    'Grupo Natureza',
    'Relação Chuva',
    'Origem Acionamento',
    'Qtd. Recursos',
    'Qtd. Viaturas CBMMG',
    'Qtd. BM sem Viatura',
    'Outras Instituições (SIDS)',
    'Tempo Decorrido (min)',
  ];

  const cabecalhos = formato === 'completo' ? cabecalhosCompletos : cabecalhosCad;

  const linhas = chamadas.map((c) => {
    const numChamada = c.numeroChamadaFormatado || formatarNumeroChamadaCad(c.numeroOcorrencia);
    const reds = c.numeroRedsPrincipal || '';
    const dataCriacao = formatarDataHoraCadCSV(c.dataHoraAbertura);
    const localFato = c.endereco.logradouro || c.endereco.municipio || '';
    const latCsv = c.latitudeOriginal !== undefined ? c.latitudeOriginal : c.latitude;
    const lngCsv = c.longitudeOriginal !== undefined ? c.longitudeOriginal : c.longitude;
    const naturezaCad = formatarNaturezaCadCSV(c);
    const unidadeResp = c.unidadeResponsavelCad || c.nomeUnidade || c.ciaInd || c.bbm || '';
    const prefixos = c.recursos.map((r) => r.prefixo).filter(Boolean).join(', ');
    const alertaStr = c.alerta ? 'Sim' : 'Não';
    const destaqueStr = c.destaque ? 'Sim' : 'Não';
    const autoridadeStr = c.envolveAutoridade ? 'Sim' : 'Não';
    const tipoClassif = inferirTipoClassificacaoCad(c);
    const situacaoCad = obterDescricaoSituacaoAtendimento(c.codigoSituacaoAtendimentoChamada);
    const dataSituacao = c.dataHoraSituacaoAtual ? formatarDataHoraCadCSV(c.dataHoraSituacaoAtual) : '';
    const evento = c.eventoAssociado || 'Não';

    const colunasCad = [
      numChamada,
      reds,
      dataCriacao,
      localFato,
      latCsv ?? '',
      lngCsv ?? '',
      naturezaCad,
      unidadeResp,
      prefixos,
      alertaStr,
      destaqueStr,
      autoridadeStr,
      tipoClassif,
      situacaoCad,
      dataSituacao,
      evento,
    ];

    if (formato === 'completo') {
      const origem =
        DICIONARIO_SIGLAS.origem_acionamento[c.codigoOrigemChamada] || c.codigoOrigemChamada;
      const areaTerritorial = c.areaCob
        ? `${c.areaCob} • ${c.areaBbm || ''}${c.areaCiaInd ? ` • ${c.areaCiaInd}` : ''}`
        : '-';
      const relChuva = c.relacaoChuva
        ? `${c.relacaoChuva === 'direta' ? 'Direta' : 'Correlata'}${c.motivoChuva ? ` (${c.motivoChuva})` : ''}`
        : 'Não';

      const recursosSemTr = c.recursos.filter(
        (r) => (r.codigoSituacaoEmpenhoRecurso || '').toUpperCase() !== 'TR'
      );
      const viaturasQtd = recursosSemTr.filter(
        (r) => classificarCategoriaRecursoEmpenho(r) === 'VTR'
      ).length;
      const bmSemVtrQtd = recursosSemTr.filter(
        (r) => classificarCategoriaRecursoEmpenho(r) === 'BM'
      ).length;
      const externosStr = (c.recursosExternos || [])
        .filter((ext) => (ext.codigoSituacaoEmpenhoRecurso || '').toUpperCase() !== 'TR')
        .map((ext) => `${ext.prefixo} [${ext.codigoSituacaoEmpenhoRecurso || 'ED'}]`)
        .join(', ');

      colunasCad.push(
        c.endereco.municipio,
        c.cob,
        c.bbm,
        c.ciaInd || c.subunidade || '-',
        areaTerritorial,
        c.grupoNatureza,
        relChuva,
        origem,
        String(c.totalBombeiros),
        String(viaturasQtd),
        String(bmSemVtrQtd),
        externosStr || '-',
        String(c.tempoDecorridoMinutos || 0)
      );
    }

    return colunasCad.map(escapeCSVSemicolon).join(';');
  });

  // UTF-8 BOM para compatibilidade imediata de acentuação no Microsoft Excel e LibreOffice
  const csvContent = '\uFEFF' + [cabecalhos.join(';'), ...linhas].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', nomeArquivo);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

function calcularMinutosDecorridos(iso?: string, referenciaMs?: number): string {
  if (!iso || !referenciaMs) return '';
  const parsed = parseDataCadParaIso(iso);
  if (!parsed) return '';
  const ms = new Date(parsed).getTime();
  if (isNaN(ms)) return '';
  return String(Math.max(0, Math.round((referenciaMs - ms) / 60000)));
}

function formatarCategoriaRecurso(cat: RecursoCadAtivo['categoriaRecurso']): string {
  if (cat === 'VTR') return 'Viatura (VTR)';
  if (cat === 'BM') return 'Bombeiro (BM)';
  return 'Brigadista (BRIG)';
}

function formatarSituacaoRecurso(sit: RecursoCadAtivo['codigoSituacaoRecurso']): string {
  if (sit === 'D') return 'Disponível';
  if (sit === 'E') return 'Empenhado';
  return 'Indisponível';
}

export function exportarRecursosParaCSV(
  recursos: RecursoCadAtivo[],
  chamadas: ChamadaAtiva[] = [],
  nomeArquivo = 'cbmmg_cad_recursos.csv',
  indicePlanilhaFrota?: IndicePlanilhaFrota | null
): boolean {
  if (!recursos || recursos.length === 0) {
    return false;
  }

  const referenciaMs = obterReferenciaTemporalChamadas(chamadas);

  const mapaChamadasPorId = new Map<string, ChamadaAtiva>();
  const mapaEmpenhosPorRecursoId = new Map<string, { chamada: ChamadaAtiva; sit?: string; dataInicio?: string }[]>();
  const mapaEmpenhosPorPrefixo = new Map<string, { chamada: ChamadaAtiva; sit?: string; dataInicio?: string }[]>();

  for (const ch of chamadas) {
    mapaChamadasPorId.set(String(ch.idChamada), ch);
    for (const emp of ch.recursos || []) {
      const sit = (emp.codigoSituacaoEmpenhoRecurso || emp.codigoSituacaoRecurso || '').toUpperCase();
      if (sit === 'TR') continue;
      const item = { chamada: ch, sit, dataInicio: emp.dataHoraAtivacao };
      if (emp.idRecurso !== undefined && emp.idRecurso !== null) {
        const key = String(emp.idRecurso);
        if (!mapaEmpenhosPorRecursoId.has(key)) mapaEmpenhosPorRecursoId.set(key, []);
        mapaEmpenhosPorRecursoId.get(key)!.push(item);
      }
      if (emp.prefixo && !emp.indeterminado) {
        const pKey = emp.prefixo.trim().toUpperCase();
        if (!pKey.startsWith('REC-')) {
          if (!mapaEmpenhosPorPrefixo.has(pKey)) mapaEmpenhosPorPrefixo.set(pKey, []);
          mapaEmpenhosPorPrefixo.get(pKey)!.push(item);
        }
      }
    }
  }

  const cabecalhos = [
    'ID Recurso',
    'Prefixo',
    'Complemento',
    'Categoria',
    'Tipo / Subclasse Viatura',
    'Código Tipo Recurso',
    'ID Meio Material',
    'Placa',
    'Prefixo Meio Material',
    'COB / Comando',
    'BBM / Unidade',
    'Cia Ind / Subunidade',
    'Unidade de Serviço',
    'ID Unidade Serviço',
    'Código Situação',
    'Situação Recurso',
    'Situação Operacional Ajustada',
    'Código Indisponibilidade',
    'Motivo Indisponibilidade',
    'Código Restrição Empenho',
    'Motivo Restrição Empenho',
    'Data/hora Ativação',
    'Tempo Ativado (min)',
    'Data/hora Expiração',
    'Última Atualização (Versão Lógica)',
    'Qtd. Componentes',
    'Guarnição / Componentes',
    'Qtd. Empenhos Ativos',
    'Situação Empenho',
    'Data/hora Início Empenho',
    'Tempo de Empenho (min)',
    'Data/hora Situação Empenho',
    'Tempo na Situação Empenho (min)',
    'Destino Empenho',
    'ID(s) Chamada(s)',
    'Nº(s) Chamada(s) CAD',
    'Natureza(s) da(s) Chamada(s)',
    'Município(s) da(s) Chamada(s)',
    'Local(is) da(s) Chamada(s)',
    'Situação(ões) da(s) Chamada(s)',
    'Planilha Drive - Vínculo',
    'Planilha Drive - Prefixo Oficial',
    'Planilha Drive - Subclasse',
    'Planilha Drive - Comando',
    'Planilha Drive - Unidade',
    'Planilha Drive - Situação',
    'Planilha Drive - Motivo Baixa',
    'Planilha Drive - Previsão Liberação',
    'Planilha Drive - Dias Parada',
    'Planilha Drive - Data Última Situação',
    'Planilha Drive - Marca / Modelo',
    'Planilha Drive - Ano Fabr.',
    'Planilha Drive - Hodômetro',
    'Planilha Drive - Situação SIAD',
    'Planilha Drive - Proprietário',
    'Auditoria CAD × Planilha Drive',
  ];

  const linhas = recursos.map((r) => {
    const componentesStr =
      r.componentes && r.componentes.length > 0
        ? r.componentes
            .map((c) => {
              const base = [c.codigoPessoa, c.nomePessoa].filter(Boolean).join(' - ');
              return c.idFuncaoComponenteRecurso ? `${base} (Func:${c.idFuncaoComponenteRecurso})` : base;
            })
            .filter(Boolean)
            .join(' | ')
        : (r.nomesComponentes || []).join(' | ');

    // Consolida empenhos ativos (sem TR) da base do recurso + cruzamento com chamadas ativas
    let empenhos: RecursoEmpenhoBase[] = (r.empenhosNaoEncerrados || []).filter(
      (e) => (e.codigoSituacaoEmpenhoRecurso || '').toUpperCase() !== 'TR'
    );
    if (
      empenhos.length === 0 &&
      (r.idChamadaEmpenho || r.empenhoSituacao) &&
      (r.empenhoSituacao || '').toUpperCase() !== 'TR'
    ) {
      empenhos = [
        {
          idChamada: r.idChamadaEmpenho || '',
          codigoSituacaoEmpenhoRecurso: r.empenhoSituacao,
        },
      ];
    }
    if (empenhos.length === 0) {
      const prefUp = r.prefixo.trim().toUpperCase();
      const prefMatUp = (r.prefixoMeioMaterial || '').trim().toUpperCase();
      const viaChamadas =
        mapaEmpenhosPorRecursoId.get(String(r.id)) ||
        (!prefUp.startsWith('REC-') ? mapaEmpenhosPorPrefixo.get(prefUp) : undefined) ||
        (prefMatUp ? mapaEmpenhosPorPrefixo.get(prefMatUp) : undefined) ||
        [];
      if (viaChamadas.length > 0) {
        empenhos = viaChamadas.map((vc) => ({
          idChamada: String(vc.chamada.idChamada),
          codigoSituacaoEmpenhoRecurso: vc.sit,
          dataHoraInicio: vc.dataInicio,
        }));
      }
    }

    const situacoesEmp = empenhos
      .map((e) => {
        if (!e.codigoSituacaoEmpenhoRecurso) return '';
        const sig = e.codigoSituacaoEmpenhoRecurso.toUpperCase();
        const desc = DICIONARIO_SIGLAS.empenho_situacao[sig as keyof typeof DICIONARIO_SIGLAS.empenho_situacao];
        return desc ? `${sig} - ${desc}` : sig;
      })
      .filter(Boolean)
      .join(' | ');

    const datasInicioEmp = empenhos
      .map((e) => formatarDataHoraCadCSV(e.dataHoraInicio))
      .filter(Boolean)
      .join(' | ');

    const temposEmp = empenhos
      .map((e) => calcularMinutosDecorridos(e.dataHoraInicio, referenciaMs))
      .filter(Boolean)
      .join(' | ');

    const datasSitEmp = empenhos
      .map((e) => formatarDataHoraCadCSV(e.dataHoraInicioSituacaoEmpenhoRecurso))
      .filter(Boolean)
      .join(' | ');

    const temposSitEmp = empenhos
      .map((e) => calcularMinutosDecorridos(e.dataHoraInicioSituacaoEmpenhoRecurso, referenciaMs))
      .filter(Boolean)
      .join(' | ');

    const destinosEmp = empenhos
      .map((e) => e.descricaoLocalDestinoRecurso || '')
      .filter(Boolean)
      .join(' | ');

    const idsChamadasUnicos = Array.from(
      new Set(empenhos.map((e) => e.idChamada).filter(Boolean))
    );

    const numsChamadaCad: string[] = [];
    const naturezasChamada: string[] = [];
    const municipiosChamada: string[] = [];
    const locaisChamada: string[] = [];
    const situacoesChamada: string[] = [];

    for (const idCh of idsChamadasUnicos) {
      const ch = mapaChamadasPorId.get(idCh);
      if (ch) {
        numsChamadaCad.push(ch.numeroChamadaFormatado || formatarNumeroChamadaCad(ch.numeroOcorrencia));
        const codNat = ch.codigoNaturezaRaw || ch.codigoNatureza || '';
        naturezasChamada.push(
          [codNat, ch.descricaoNatureza].filter(Boolean).join(' - ')
        );
        if (ch.endereco?.municipio) municipiosChamada.push(ch.endereco.municipio);
        if (ch.endereco?.logradouro) locaisChamada.push(ch.endereco.logradouro);
        situacoesChamada.push(
          `${ch.codigoSituacaoAtendimentoChamada} - ${obterDescricaoSituacaoAtendimento(ch.codigoSituacaoAtendimentoChamada)}`
        );
      } else {
        numsChamadaCad.push(formatarNumeroChamadaCad(idCh));
      }
    }

    const tipoSubclasse =
      r.categoriaRecurso === 'VTR'
        ? obterDescricaoSubclasseViatura(r.prefixo) ||
          obterDescricaoSubclasseViatura(r.prefixoMeioMaterial) ||
          'Viatura Operacional'
        : r.categoriaRecurso === 'BM'
        ? 'BM a pé / sem viatura'
        : 'Brigadista / Equipe / Posto';

    const codIndisponibilidade =
      r.codigoSituacaoRecurso === 'I'
        ? normalizarCodigoMotivoIndisponibilidade(r.idMotivoIndisponibilidadeRecurso) || ''
        : '';
    const motivoIndisponibilidade =
      r.codigoSituacaoRecurso === 'I'
        ? formatarDescricaoMotivoIndisponibilidade(
            codIndisponibilidade || undefined,
            r.motivoIndisponibilidadeDescricao ||
              (codIndisponibilidade ? undefined : 'MOTIVO NAO INFORMADO')
          )
        : '';

    const faltaEfetivo = isViaturaFaltaDeEfetivo(r);
    const situacaoAjustada = faltaEfetivo
      ? 'Restrição de Empenho (Falta de Efetivo)'
      : formatarSituacaoRecurso(r.codigoSituacaoRecurso);

    const cruzamento = cruzarViaturaComPlanilhaFrota(r, indicePlanilhaFrota);
    const regDrive = cruzamento.registro;

    const codRestricao = normalizarCodigoMotivoRestricao(r.idMotivoRestricaoEmpenho) || '';
    const motivoRestricao = codRestricao
      ? formatarDescricaoMotivoRestricao(codRestricao, r.motivoRestricaoDescricao)
      : '';

    const colunas = [
      r.id,
      r.prefixo,
      r.complementoPrefixo || '',
      formatarCategoriaRecurso(r.categoriaRecurso),
      tipoSubclasse,
      r.idTipoRecurso || '',
      r.idMeioMaterial || '',
      r.placaMeioMaterial || '',
      r.prefixoMeioMaterial || '',
      r.cob || '',
      r.bbm || '',
      r.ciaInd || r.subunidade || '',
      r.nomeUnidade || '',
      r.idUnidadeServico || '',
      r.codigoSituacaoRecurso,
      formatarSituacaoRecurso(r.codigoSituacaoRecurso),
      situacaoAjustada,
      codIndisponibilidade,
      motivoIndisponibilidade,
      codRestricao,
      motivoRestricao,
      formatarDataHoraCadCSV(r.dataHoraAtivacao),
      calcularMinutosDecorridos(r.dataHoraAtivacao, referenciaMs),
      formatarDataHoraCadCSV(r.dataHoraExpiracao),
      formatarDataHoraCadCSV(r.versaoLogica),
      String(r.componentesQtd ?? (r.componentes?.length || r.nomesComponentes?.length || 0)),
      componentesStr,
      String(empenhos.length),
      situacoesEmp,
      datasInicioEmp,
      temposEmp,
      datasSitEmp,
      temposSitEmp,
      destinosEmp,
      idsChamadasUnicos.join(' | '),
      numsChamadaCad.join(' | '),
      naturezasChamada.join(' | '),
      municipiosChamada.join(' | '),
      locaisChamada.join(' | '),
      situacoesChamada.join(' | '),
      cruzamento.vinculoVia,
      regDrive?.prefixoViatura || '',
      regDrive?.subclasse || '',
      regDrive?.comando || '',
      regDrive?.unidadePrincipal || regDrive?.nomeUnidadeVeiculo || '',
      regDrive?.situacao || '',
      regDrive?.motivoBaixa || '',
      regDrive?.previsaoLiberacao || '',
      regDrive?.tempoParada || '',
      regDrive?.dataUltimaSituacao || '',
      regDrive?.marcaModelo || '',
      regDrive?.anoFabricacao || '',
      regDrive?.hodometro || '',
      regDrive?.situacaoSiad || '',
      regDrive?.proprietario || '',
      cruzamento.auditoriaStatus,
    ];

    return colunas.map(escapeCSVSemicolon).join(';');
  });

  const csvContent = '\uFEFF' + [cabecalhos.join(';'), ...linhas].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', nomeArquivo);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

export function exportarEfetivoParaCSV(
  recursos: RecursoCadAtivo[],
  chamadas: ChamadaAtiva[] = [],
  nomeArquivo = 'cbmmg_cad_efetivo.csv'
): boolean {
  if (!recursos || recursos.length === 0) {
    return false;
  }

  const referenciaMs = obterReferenciaTemporalChamadas(chamadas);

  const mapaChamadasPorId = new Map<string, ChamadaAtiva>();
  const mapaEmpenhosPorRecursoId = new Map<
    string,
    { chamada: ChamadaAtiva; sit?: string; dataInicio?: string }[]
  >();
  const mapaEmpenhosPorPrefixo = new Map<
    string,
    { chamada: ChamadaAtiva; sit?: string; dataInicio?: string }[]
  >();

  for (const ch of chamadas) {
    mapaChamadasPorId.set(String(ch.idChamada), ch);
    for (const emp of ch.recursos || []) {
      const sit = (
        emp.codigoSituacaoEmpenhoRecurso ||
        emp.codigoSituacaoRecurso ||
        ''
      ).toUpperCase();
      if (sit === 'TR') continue;
      const item = { chamada: ch, sit, dataInicio: emp.dataHoraAtivacao };
      if (emp.idRecurso !== undefined && emp.idRecurso !== null) {
        const key = String(emp.idRecurso);
        if (!mapaEmpenhosPorRecursoId.has(key)) mapaEmpenhosPorRecursoId.set(key, []);
        mapaEmpenhosPorRecursoId.get(key)!.push(item);
      }
      if (emp.prefixo && !emp.indeterminado) {
        const pKey = emp.prefixo.trim().toUpperCase();
        if (!pKey.startsWith('REC-')) {
          if (!mapaEmpenhosPorPrefixo.has(pKey)) mapaEmpenhosPorPrefixo.set(pKey, []);
          mapaEmpenhosPorPrefixo.get(pKey)!.push(item);
        }
      }
    }
  }

  // Detecta BMs ativos em D/E para conciliação de sobreposição e deduplicação idêntica ao cálculo do painel
  const bmsEmServicoMap = new Map<string, string>();
  for (const r of recursos) {
    if (r.codigoSituacaoRecurso !== 'D' && r.codigoSituacaoRecurso !== 'E') continue;
    if (r.categoriaRecurso !== 'VTR' && r.categoriaRecurso !== 'BM') continue;
    for (const c of r.componentes || []) {
      const codUp = String(c.codigoPessoa || '').trim().toUpperCase();
      if (r.categoriaRecurso === 'VTR' && !codUp.startsWith('BM')) continue;
      if (r.categoriaRecurso === 'BM' && codUp && !codUp.startsWith('BM')) continue;
      const chave = c.idPessoa ? `id:${c.idPessoa}` : codUp ? `cod:${codUp}` : '';
      if (chave && !bmsEmServicoMap.has(chave)) {
        bmsEmServicoMap.set(chave, `${r.prefixo} (${r.codigoSituacaoRecurso})`);
      }
    }
  }

  const contadosServicoMap = new Map<string, string>();
  const contadosIndispMap = new Map<string, string>();

  const cabecalhos = [
    'Grupo Efetivo',
    'Vínculo / Origem',
    'Código Pessoa (BM / CPF)',
    'Nome',
    'ID Pessoa',
    'Função na Guarnição',
    'Código Situação',
    'Situação Recurso',
    'Em Serviço (D+E)',
    'ID Recurso CAD',
    'Prefixo Recurso / Viatura',
    'Complemento',
    'Detalhe Recurso / Subclasse Viatura',
    'Qtd. Integrantes no Recurso',
    'COB / Comando',
    'BBM / Unidade',
    'Cia Ind / Subunidade',
    'Unidade de Serviço',
    'ID Unidade Serviço',
    'Código Indisponibilidade',
    'Motivo Indisponibilidade',
    'Código Restrição Empenho',
    'Motivo Restrição Empenho',
    'Data/hora Ativação',
    'Tempo Ativado (min)',
    'Data/hora Expiração',
    'Situação Empenho',
    'Data/hora Início Empenho',
    'Tempo de Empenho (min)',
    'Destino Empenho',
    'ID(s) Chamada(s)',
    'Nº(s) Chamada(s) CAD',
    'Natureza(s) da(s) Chamada(s)',
    'Município(s) da(s) Chamada(s)',
    'Local(is) da(s) Chamada(s)',
    'Auditoria BM - Tipo / Equipe',
    'Auditoria BM - Dif. Equipe (+BM vs Reg.)',
    'Auditoria BM - Contagem Única BM',
    'Auditoria BM - Status Conciliação',
    'Observação Auditoria',
  ];

  const linhas: string[] = [];

  for (const r of recursos) {
    const cat = r.categoriaRecurso;
    const sit = r.codigoSituacaoRecurso;
    const comps = r.componentes || [];

    interface MembroExport {
      grupoEfetivo: string;
      vinculoOrigem: string;
      codigoPessoa: string;
      nomePessoa: string;
      idPessoa: string;
      funcao: string;
      qtdIntegrantes: number;
      detalheRecurso: string;
      auditTipoEquipe: string;
      auditDifEquipe: string;
      auditContagemUnica: string;
      auditStatusConciliacao: string;
      obsAuditoria: string;
    }

    const avaliarConciliacaoBm = (
      chavePessoa: string,
      isBmContabilizavel: boolean
    ): { contagemUnica: string; status: string; obsExtra?: string } => {
      if (!isBmContabilizavel) {
        return {
          contagemUnica: '0',
          status:
            cat === 'BRIG'
              ? 'Brigadista / Apoio (fora da contagem BM)'
              : 'Integrante não-BM em VTR (não contabilizado como BM)',
        };
      }

      if (sit === 'D' || sit === 'E') {
        const regAnterior = contadosServicoMap.get(chavePessoa);
        if (!regAnterior) {
          contadosServicoMap.set(chavePessoa, `${r.prefixo} (${sit})`);
          return {
            contagemUnica: '1',
            status: 'Contabilizado Em Serviço (D+E)',
          };
        }
        return {
          contagemUnica: '0',
          status: 'Duplicado em Serviço (D+E)',
          obsExtra: `BM já contabilizado em ${regAnterior}`,
        };
      }

      // Situação I (Indisponível)
      const ativoEm = bmsEmServicoMap.get(chavePessoa);
      if (ativoEm) {
        return {
          contagemUnica: '0',
          status: 'Sobreposto (ativo D/E — excluído de Indisp.)',
          obsExtra: `BM também ativo em ${ativoEm}`,
        };
      }

      const indispAnterior = contadosIndispMap.get(chavePessoa);
      if (!indispAnterior) {
        contadosIndispMap.set(chavePessoa, `${r.prefixo} (I)`);
        return {
          contagemUnica: '1',
          status: 'Contabilizado Indisponível (I)',
        };
      }

      return {
        contagemUnica: '0',
        status: 'Duplicado em Indisponível (I)',
        obsExtra: `BM já contabilizado como indisponível em ${indispAnterior}`,
      };
    };

    const membros: MembroExport[] = [];

    if (cat === 'VTR') {
      const subclasseVtr =
        obterDescricaoSubclasseViatura(r.prefixo) ||
        obterDescricaoSubclasseViatura(r.prefixoMeioMaterial) ||
        'Viatura Operacional';
      for (let i = 0; i < comps.length; i++) {
        const c = comps[i];
        const codUp = String(c.codigoPessoa || '').trim().toUpperCase();
        const isBm = codUp.startsWith('BM');
        const chavePessoa = c.idPessoa
          ? `id:${c.idPessoa}`
          : codUp
          ? `cod:${codUp}`
          : `rec:${r.id}:${i}`;
        const conc = avaliarConciliacaoBm(chavePessoa, isBm);
        const obsParts: string[] = [];
        if (!isBm) {
          obsParts.push('CPF civil/externo lançado como componente em VTR (não contabilizado como BM)');
        }
        if (conc.obsExtra) obsParts.push(conc.obsExtra);

        membros.push({
          grupoEfetivo: isBm ? 'BM em Viatura' : 'Apoio / Civil em VTR',
          vinculoOrigem: isBm ? 'Guarnição de Viatura (VTR)' : 'Integrante não-BM em Viatura',
          codigoPessoa: c.codigoPessoa || '',
          nomePessoa: c.nomePessoa || r.nomesComponentes?.[i] || '',
          idPessoa: c.idPessoa || '',
          funcao: c.idFuncaoComponenteRecurso || '',
          qtdIntegrantes: comps.length,
          detalheRecurso: subclasseVtr,
          auditTipoEquipe: isBm ? 'Guarnição de Viatura (VTR)' : 'Apoio / Civil em VTR',
          auditDifEquipe: '0',
          auditContagemUnica: conc.contagemUnica,
          auditStatusConciliacao: conc.status,
          obsAuditoria: obsParts.join(' | '),
        });
      }
    } else if (cat === 'BM') {
      const compsMil = comps.filter((c) => {
        const codUp = String(c.codigoPessoa || '').trim().toUpperCase();
        return codUp ? codUp.startsWith('BM') : true;
      });
      const qtdTotal = compsMil.length > 0 ? compsMil.length : Math.max(1, r.componentesQtd || 0);
      const isEquipe = qtdTotal > 1 || /^EQUIPE/i.test(r.prefixo.trim());
      const difRegistro = qtdTotal - 1;
      const grupo = isEquipe ? 'BM em Equipe' : 'BM como Recurso';
      const vinculo = isEquipe
        ? `Equipe BM (${qtdTotal} integrantes)`
        : 'Recurso BM Individual';
      const detalhe = isEquipe
        ? `Equipe BM no CAD com ${qtdTotal} BMs (${r.prefixo})`
        : 'BM lançado diretamente como recurso';
      const auditTipoEquipe =
        qtdTotal !== 1
          ? `Equipe Multi-BM (${qtdTotal} integr. / 1 reg. CAD)`
          : 'Recurso BM Individual (1 integr. / 1 reg. CAD)';

      if (compsMil.length > 0) {
        compsMil.forEach((c, idx) => {
          const codUp = String(c.codigoPessoa || '').trim().toUpperCase();
          const chavePessoa = c.idPessoa
            ? `id:${c.idPessoa}`
            : codUp
            ? `cod:${codUp}`
            : `rec:${r.id}:${idx}`;
          const conc = avaliarConciliacaoBm(chavePessoa, true);
          const obsParts: string[] = [];
          if (isEquipe) {
            obsParts.push(
              `Integrante ${idx + 1}/${compsMil.length} da equipe ${r.prefixo} (+${difRegistro} BM vs 1 reg. CAD)`
            );
          }
          if (conc.obsExtra) obsParts.push(conc.obsExtra);

          membros.push({
            grupoEfetivo: grupo,
            vinculoOrigem: vinculo,
            codigoPessoa: c.codigoPessoa || r.prefixo,
            nomePessoa: c.nomePessoa || r.nomesComponentes?.[idx] || '',
            idPessoa: c.idPessoa || '',
            funcao: c.idFuncaoComponenteRecurso || '',
            qtdIntegrantes: compsMil.length,
            detalheRecurso: detalhe,
            auditTipoEquipe,
            auditDifEquipe: idx === 0 && difRegistro !== 0 ? `+${difRegistro}` : '0',
            auditContagemUnica: conc.contagemUnica,
            auditStatusConciliacao: conc.status,
            obsAuditoria: obsParts.join(' | '),
          });
        });
      } else {
        for (let i = 0; i < qtdTotal; i++) {
          const chavePessoa = `rec:${r.id}:${i}`;
          const conc = avaliarConciliacaoBm(chavePessoa, true);
          membros.push({
            grupoEfetivo: grupo,
            vinculoOrigem: vinculo,
            codigoPessoa: r.prefixo,
            nomePessoa: r.nomesComponentes?.[i] || '',
            idPessoa: '',
            funcao: '',
            qtdIntegrantes: qtdTotal,
            detalheRecurso: detalhe,
            auditTipoEquipe,
            auditDifEquipe: i === 0 && difRegistro !== 0 ? `+${difRegistro}` : '0',
            auditContagemUnica: conc.contagemUnica,
            auditStatusConciliacao: conc.status,
            obsAuditoria: ['Sem lista detalhada de componentes na API', conc.obsExtra]
              .filter(Boolean)
              .join(' | '),
          });
        }
      }
    } else {
      // BRIG (Brigadistas)
      if (comps.length > 0) {
        comps.forEach((c, idx) => {
          membros.push({
            grupoEfetivo: 'Brigadista',
            vinculoOrigem: 'Brigadista / Apoio (BRIG)',
            codigoPessoa: c.codigoPessoa || r.prefixo,
            nomePessoa: c.nomePessoa || r.nomesComponentes?.[idx] || '',
            idPessoa: c.idPessoa || '',
            funcao: c.idFuncaoComponenteRecurso || '',
            qtdIntegrantes: comps.length,
            detalheRecurso:
              comps.length > 1
                ? `Equipe/Posto Brigadista (${comps.length} integrantes)`
                : 'Brigadista / Apoio',
            auditTipoEquipe: 'Brigadista / Apoio (BRIG)',
            auditDifEquipe: '0',
            auditContagemUnica: '0',
            auditStatusConciliacao: 'Brigadista / Apoio (fora da contagem BM)',
            obsAuditoria: '',
          });
        });
      } else {
        membros.push({
          grupoEfetivo: 'Brigadista',
          vinculoOrigem: 'Brigadista / Apoio (BRIG)',
          codigoPessoa: r.prefixo,
          nomePessoa: (r.nomesComponentes || []).join(' | '),
          idPessoa: '',
          funcao: '',
          qtdIntegrantes: Math.max(1, r.componentesQtd || 1),
          detalheRecurso: 'Brigadista / Apoio',
          auditTipoEquipe: 'Brigadista / Apoio (BRIG)',
          auditDifEquipe: '0',
          auditContagemUnica: '0',
          auditStatusConciliacao: 'Brigadista / Apoio (fora da contagem BM)',
          obsAuditoria: '',
        });
      }
    }

    if (membros.length === 0) continue;

    // Resolve empenhos ativos (sem TR) do recurso pai
    let empenhos: RecursoEmpenhoBase[] = (r.empenhosNaoEncerrados || []).filter(
      (e) => (e.codigoSituacaoEmpenhoRecurso || '').toUpperCase() !== 'TR'
    );
    if (
      empenhos.length === 0 &&
      (r.idChamadaEmpenho || r.empenhoSituacao) &&
      (r.empenhoSituacao || '').toUpperCase() !== 'TR'
    ) {
      empenhos = [
        {
          idChamada: r.idChamadaEmpenho || '',
          codigoSituacaoEmpenhoRecurso: r.empenhoSituacao,
        },
      ];
    }
    if (empenhos.length === 0) {
      const prefUp = r.prefixo.trim().toUpperCase();
      const prefMatUp = (r.prefixoMeioMaterial || '').trim().toUpperCase();
      const viaChamadas =
        mapaEmpenhosPorRecursoId.get(String(r.id)) ||
        (!prefUp.startsWith('REC-') ? mapaEmpenhosPorPrefixo.get(prefUp) : undefined) ||
        (prefMatUp ? mapaEmpenhosPorPrefixo.get(prefMatUp) : undefined) ||
        [];
      if (viaChamadas.length > 0) {
        empenhos = viaChamadas.map((vc) => ({
          idChamada: String(vc.chamada.idChamada),
          codigoSituacaoEmpenhoRecurso: vc.sit,
          dataHoraInicio: vc.dataInicio,
        }));
      }
    }

    const situacoesEmp = empenhos
      .map((e) => {
        if (!e.codigoSituacaoEmpenhoRecurso) return '';
        const sig = e.codigoSituacaoEmpenhoRecurso.toUpperCase();
        const desc =
          DICIONARIO_SIGLAS.empenho_situacao[sig as keyof typeof DICIONARIO_SIGLAS.empenho_situacao];
        return desc ? `${sig} - ${desc}` : sig;
      })
      .filter(Boolean)
      .join(' | ');

    const datasInicioEmp = empenhos
      .map((e) => formatarDataHoraCadCSV(e.dataHoraInicio))
      .filter(Boolean)
      .join(' | ');

    const temposEmp = empenhos
      .map((e) => calcularMinutosDecorridos(e.dataHoraInicio, referenciaMs))
      .filter(Boolean)
      .join(' | ');

    const destinosEmp = empenhos
      .map((e) => e.descricaoLocalDestinoRecurso || '')
      .filter(Boolean)
      .join(' | ');

    const idsChamadasUnicos = Array.from(
      new Set(empenhos.map((e) => e.idChamada).filter(Boolean))
    );

    const numsChamadaCad: string[] = [];
    const naturezasChamada: string[] = [];
    const municipiosChamada: string[] = [];
    const locaisChamada: string[] = [];

    for (const idCh of idsChamadasUnicos) {
      const ch = mapaChamadasPorId.get(idCh);
      if (ch) {
        numsChamadaCad.push(
          ch.numeroChamadaFormatado || formatarNumeroChamadaCad(ch.numeroOcorrencia)
        );
        const codNat = ch.codigoNaturezaRaw || ch.codigoNatureza || '';
        naturezasChamada.push([codNat, ch.descricaoNatureza].filter(Boolean).join(' - '));
        if (ch.endereco?.municipio) municipiosChamada.push(ch.endereco.municipio);
        if (ch.endereco?.logradouro) locaisChamada.push(ch.endereco.logradouro);
      } else {
        numsChamadaCad.push(formatarNumeroChamadaCad(idCh));
      }
    }

    const codIndisponibilidade =
      sit === 'I'
        ? normalizarCodigoMotivoIndisponibilidade(r.idMotivoIndisponibilidadeRecurso) || ''
        : '';
    const motivoIndisponibilidade =
      sit === 'I'
        ? formatarDescricaoMotivoIndisponibilidade(
            codIndisponibilidade || undefined,
            r.motivoIndisponibilidadeDescricao ||
              (codIndisponibilidade ? undefined : 'MOTIVO NAO INFORMADO')
          )
        : '';

    const codRestricao = normalizarCodigoMotivoRestricao(r.idMotivoRestricaoEmpenho) || '';
    const motivoRestricao = codRestricao
      ? formatarDescricaoMotivoRestricao(codRestricao, r.motivoRestricaoDescricao)
      : '';

    const dataAtiv = formatarDataHoraCadCSV(r.dataHoraAtivacao);
    const tempoAtiv = calcularMinutosDecorridos(r.dataHoraAtivacao, referenciaMs);
    const dataExp = formatarDataHoraCadCSV(r.dataHoraExpiracao);
    const emServico = sit === 'D' || sit === 'E' ? 'Sim' : 'Não';

    for (const m of membros) {
      const colunas = [
        m.grupoEfetivo,
        m.vinculoOrigem,
        m.codigoPessoa,
        m.nomePessoa,
        m.idPessoa,
        m.funcao,
        sit,
        formatarSituacaoRecurso(sit),
        emServico,
        r.id,
        r.prefixo,
        r.complementoPrefixo || '',
        m.detalheRecurso,
        String(m.qtdIntegrantes),
        r.cob || '',
        r.bbm || '',
        r.ciaInd || r.subunidade || '',
        r.nomeUnidade || '',
        r.idUnidadeServico || '',
        codIndisponibilidade,
        motivoIndisponibilidade,
        codRestricao,
        motivoRestricao,
        dataAtiv,
        tempoAtiv,
        dataExp,
        situacoesEmp,
        datasInicioEmp,
        temposEmp,
        destinosEmp,
        idsChamadasUnicos.join(' | '),
        numsChamadaCad.join(' | '),
        naturezasChamada.join(' | '),
        municipiosChamada.join(' | '),
        locaisChamada.join(' | '),
        m.auditTipoEquipe,
        m.auditDifEquipe,
        m.auditContagemUnica,
        m.auditStatusConciliacao,
        m.obsAuditoria,
      ];
      linhas.push(colunas.map(escapeCSVSemicolon).join(';'));
    }
  }

  if (linhas.length === 0) {
    return false;
  }

  // Bloco final de conciliação (Auditoria BM: registros CAD BM × BMs individuais)
  const resumoAudit = calcularResumoRecursosBase(recursos);
  const regBmAtivos = resumoAudit.bmDisponiveis + resumoAudit.bmEmCampo;
  const difEquipesIndisp = resumoAudit.equipesMultiMilitares
    .filter((eq) => eq.situacao === 'I')
    .reduce((acc, eq) => acc + eq.diferencaRegistros, 0);
  const difEquipesServico = resumoAudit.equipesMultiMilitares
    .filter((eq) => eq.situacao !== 'I')
    .reduce((acc, eq) => acc + eq.diferencaRegistros, 0);

  const criarLinhaResumoAudit = (grupo: string, item: string, resumo: string) => {
    const arr = new Array(cabecalhos.length).fill('');
    arr[0] = grupo;
    arr[1] = item;
    arr[2] = resumo;
    return arr.map(escapeCSVSemicolon).join(';');
  };

  const blocoAuditoria: string[] = [
    '',
    criarLinhaResumoAudit(
      'AUDITORIA BM - CONCILIAÇÃO GERAL',
      'Resumo Registros × BMs Individuais',
      `Em Serviço (D+E): ${regBmAtivos} reg. BM -> ${resumoAudit.militaresRecursoBmServico} BM (+ ${resumoAudit.militaresEmViaturaServico} em VTR = ${resumoAudit.militaresEmServicoTotal} BM) | Indisponíveis (I): ${resumoAudit.bmIndisponiveis} reg. BM -> ${resumoAudit.militaresIndisponiveisRecursoBm} BM (+ ${resumoAudit.militaresIndisponiveisEmViatura} em VTR = ${resumoAudit.militaresIndisponiveisTotal} BM)`
    ),
    criarLinhaResumoAudit(
      'AUDITORIA BM - CONCILIAÇÃO EM SERVIÇO (D/E)',
      'Fórmula Em Serviço',
      `${regBmAtivos} reg. BM ${difEquipesServico >= 0 ? `+ ${difEquipesServico}` : difEquipesServico} de equipes${resumoAudit.bmDuplicadosServico > 0 ? ` - ${resumoAudit.bmDuplicadosServico} duplicados` : ''} = ${resumoAudit.militaresRecursoBmServico} BMs em recursos (+ ${resumoAudit.militaresEmViaturaServico} BMs em VTR D/E = ${resumoAudit.militaresEmServicoTotal} BMs em serviço)`
    ),
    criarLinhaResumoAudit(
      'AUDITORIA BM - CONCILIAÇÃO INDISPONÍVEIS (I)',
      'Fórmula Indisponíveis',
      `${resumoAudit.bmIndisponiveis} reg. BM ${difEquipesIndisp >= 0 ? `+ ${difEquipesIndisp}` : difEquipesIndisp} de equipes${resumoAudit.bmSobreposicaoServicoIndisp > 0 ? ` - ${resumoAudit.bmSobreposicaoServicoIndisp} ativos em D/E` : ''}${resumoAudit.bmDuplicadosIndisp > 0 ? ` - ${resumoAudit.bmDuplicadosIndisp} duplicados` : ''} = ${resumoAudit.militaresIndisponiveisRecursoBm} BMs em recursos (+ ${resumoAudit.militaresIndisponiveisEmViatura} BMs em VTR indisp. = ${resumoAudit.militaresIndisponiveisTotal} BMs indisponíveis)`
    ),
    criarLinhaResumoAudit(
      'AUDITORIA BM - EQUIPES MULTI-BM',
      `${resumoAudit.equipesMultiMilitares.length} registro(s) BM com ≠ 1 BM`,
      resumoAudit.equipesMultiMilitares
        .map(
          (eq) =>
            `${eq.prefixo} [${eq.situacao}] (${eq.unidade}): ${eq.qtdMilitares} BM (${eq.diferencaRegistros >= 0 ? `+${eq.diferencaRegistros}` : eq.diferencaRegistros})`
        )
        .join(' | ') || 'Todos os registros BM possuem exatamente 1 BM vinculado.'
    ),
  ];

  const csvContent = '\uFEFF' + [cabecalhos.join(';'), ...linhas, ...blocoAuditoria].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', nomeArquivo);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}
