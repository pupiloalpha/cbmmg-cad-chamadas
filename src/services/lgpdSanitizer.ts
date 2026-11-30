const CAMPOS_PESSOAIS_DESCARTADOS = new Set([
  'solicitantechamada',
  'nomesolicitante',
  'dadosvigentesenvolvidoschamada',
  'dadosvigentesenvolvidochamadav1',
  'envolvidos',
  'idusuarioinclusao',
  'nomeusuarioinclusao',
  'codigousuarioinclusao',
  'idcabineatendimentoligacao',
  'referenciaatendimentoligacao',
  'rg',
  'cpf',
  'nomemae',
  'nomepai',
  'datanascimento',
  'telefone',
  'celular',
  'email',
  'idunidadefederativarg',
]);

const CAMPOS_TEXTO_MASCARADOS = new Set([
  'descricao',
  'referencialocalfato',
  'complementolocalfato',
  'referencia',
  'descricaohistorico',
]);

function mascararDadosPessoaisTexto(texto: string): string {
  return texto
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF PROTEGIDO]')
    .replace(
      /(?:\+?55[\s.-]?)?(?:\(\d{2}\)|\b\d{2})[\s.-]+(?:9\d{4}|\d{4})[\s.-]?\d{4}\b|\b[1-9]{2}9\d{8}\b/g,
      '[CONTATO PROTEGIDO]'
    )
    .replace(/\b(?:WHATSAPP|ZAP|CONTATO|TEL(?:EFONE)?|CEL(?:ULAR)?)\s*[:=-]?\s*[\d\s().-]{8,16}\b/gi, '[CONTATO PROTEGIDO]');
}

function sanitizarValor(valor: unknown, profundidade: number, mascararTexto = false): unknown {
  if (profundidade > 25) return valor;

  if (typeof valor === 'string') {
    return mascararTexto ? mascararDadosPessoaisTexto(valor) : valor;
  }

  if (valor === null || typeof valor !== 'object') {
    return valor;
  }

  if (Array.isArray(valor)) {
    return valor.map((item) => sanitizarValor(item, profundidade + 1, mascararTexto));
  }

  const obj = valor as Record<string, unknown>;
  const limpo: Record<string, unknown> = {};

  for (const [chave, val] of Object.entries(obj)) {
    const chaveNorm = chave.toLowerCase();
    if (CAMPOS_PESSOAIS_DESCARTADOS.has(chaveNorm)) {
      continue;
    }
    const deveMascarar = mascararTexto || CAMPOS_TEXTO_MASCARADOS.has(chaveNorm);
    limpo[chave] = sanitizarValor(val, profundidade + 1, deveMascarar);
  }

  return limpo;
}

export function sanitizarPayloadCadLgpd<T = unknown>(payload: T): T {
  return sanitizarValor(payload, 0, false) as T;
}

const REGEX_CHAVES_SENSIVEIS_JSON =
  /"(?:solicitanteChamada|SolicitanteChamada|SOLICITANTECHAMADA|nomeSolicitante|NomeSolicitante|NOMESOLICITANTE|dadosVigentesEnvolvidosChamada|dadosVigentesEnvolvidoChamadaV1|envolvidos|idUsuarioInclusao|nomeUsuarioInclusao|codigoUsuarioInclusao|idCabineAtendimentoLigacao|referenciaAtendimentoLigacao|rg|RG|cpf|CPF|nomeMae|nomePai|dataNascimento|telefone|celular|email|idUnidadeFederativaRg|descricao|referenciaLocalFato|complementoLocalFato|referencia|descricaoHistorico)"\s*:/g;

const CHAVES_TEXTO_MASCARADO_EXATAS = new Set([
  'descricao',
  'referenciaLocalFato',
  'complementoLocalFato',
  'referencia',
  'descricaoHistorico',
]);

function pularEspacos(txt: string, pos: number, len: number): number {
  while (pos < len) {
    const c = txt.charCodeAt(pos);
    if (c === 32 || c === 9 || c === 10 || c === 13) pos++;
    else break;
  }
  return pos;
}

function encontrarFimStringJson(txt: string, inicioAposAspa: number, len: number): number {
  let pos = inicioAposAspa;
  while (pos < len) {
    const c = txt.charCodeAt(pos);
    if (c === 92) {
      pos += 2;
      continue;
    }
    if (c === 34) {
      return pos;
    }
    pos++;
  }
  return len;
}

/**
 * Sanitizador LGPD de passagem única em texto JSON bruto (sem JSON.parse/stringify),
 * projetado para manter o uso de CPU abaixo do limite de Edge Workers em payloads de vários MB.
 */
export function sanitizarJsonTextoRapido(txt: string): string {
  if (!txt || txt.length < 2) return txt;

  const n = txt.length;
  const parts: string[] = [];
  let cursor = 0;

  REGEX_CHAVES_SENSIVEIS_JSON.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = REGEX_CHAVES_SENSIVEIS_JSON.exec(txt)) !== null) {
    const matchText = match[0];
    const firstQuote = matchText.indexOf('"');
    const secondQuote = matchText.indexOf('"', firstQuote + 1);
    const keyName = matchText.slice(firstQuote + 1, secondQuote);
    const valStart = pularEspacos(txt, REGEX_CHAVES_SENSIVEIS_JSON.lastIndex, n);

    if (CHAVES_TEXTO_MASCARADO_EXATAS.has(keyName)) {
      if (txt.charCodeAt(valStart) === 34) {
        const strStart = valStart + 1;
        const strEnd = encontrarFimStringJson(txt, strStart, n);
        const rawVal = txt.slice(strStart, strEnd);
        if (/\d{4}/.test(rawVal)) {
          const masked = mascararDadosPessoaisTexto(rawVal);
          if (masked !== rawVal) {
            parts.push(txt.slice(cursor, strStart));
            parts.push(masked);
            cursor = strEnd;
          }
        }
        REGEX_CHAVES_SENSIVEIS_JSON.lastIndex = Math.min(strEnd + 1, n);
      } else {
        REGEX_CHAVES_SENSIVEIS_JSON.lastIndex = valStart;
      }
      continue;
    }

    // Chave pessoal: remover par chave:valor inteiro preservando JSON válido
    let start = match.index;
    let valEnd = valStart;
    const ch = txt.charCodeAt(valStart);

    if (ch === 34) {
      valEnd = Math.min(encontrarFimStringJson(txt, valStart + 1, n) + 1, n);
    } else if (ch === 123 || ch === 91) {
      let depth = 0;
      let inStr = false;
      while (valEnd < n) {
        const c = txt.charCodeAt(valEnd);
        if (inStr) {
          if (c === 92) {
            valEnd += 2;
            continue;
          }
          if (c === 34) inStr = false;
        } else {
          if (c === 34) inStr = true;
          else if (c === 123 || c === 91) depth++;
          else if (c === 125 || c === 93) {
            depth--;
            if (depth === 0) {
              valEnd++;
              break;
            }
          }
        }
        valEnd++;
      }
    } else {
      while (valEnd < n) {
        const c = txt.charCodeAt(valEnd);
        if (c === 44 || c === 125 || c === 93) break;
        valEnd++;
      }
    }

    valEnd = pularEspacos(txt, valEnd, n);
    if (valEnd < n && txt.charCodeAt(valEnd) === 44) {
      valEnd++;
    } else {
      let prev = start - 1;
      while (prev >= cursor) {
        const c = txt.charCodeAt(prev);
        if (c === 32 || c === 9 || c === 10 || c === 13) prev--;
        else break;
      }
      if (prev >= cursor && txt.charCodeAt(prev) === 44) {
        start = prev;
      } else if (prev < cursor && parts.length > 0) {
        for (let idx = parts.length - 1; idx >= 0; idx--) {
          const trimmed = parts[idx].replace(/[ \t\n\r]+$/, '');
          if (trimmed.length === 0) continue;
          if (trimmed.endsWith(',')) {
            parts[idx] = trimmed.slice(0, -1);
          }
          break;
        }
      }
    }

    parts.push(txt.slice(cursor, start));
    cursor = valEnd;
    REGEX_CHAVES_SENSIVEIS_JSON.lastIndex = valEnd;
  }

  if (cursor === 0) return txt;
  parts.push(txt.slice(cursor));
  return parts.join('');
}

export function extrairTotalJsonTexto(txt: string): number {
  const m = txt.match(/"total"\s*:\s*(\d+)/);
  return m ? parseInt(m[1], 10) : 0;
}
