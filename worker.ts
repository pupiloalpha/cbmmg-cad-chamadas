import { sanitizarJsonTextoRapido, extrairTotalJsonTexto } from './src/services/lgpdSanitizer.ts';

interface WorkerEnv {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  CBM_API_TOKEN?: string;
}

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

interface CfProperties {
  country?: string;
}

type CfRequest = Request & { cf?: CfProperties };

interface CloudflareCacheStorage extends CacheStorage {
  default: Cache;
}

// Acesso direto oficial conforme Manual de Integração CBMMG (token salvo nos Secrets do Worker)
const API_OFICIAL_URL = 'https://apicadbm.bombeiros.mg.gov.br';

const ATIVOS_EDGE_TTL_SEC = 300; // 5 minutos de cache compartilhado na borda da Cloudflare
const AUXILIARES_EDGE_TTL_SEC = 21600; // 6 horas para catálogos auxiliares (Regra #2)
const STALE_BACKUP_TTL_SEC = 86400; // 24 horas de contingência caso a API retorne 429/erro

// Regras de espaçamento e backoff conforme Manual de Integração CBMMG
const INTERVALO_MINIMO_GLOBAL_MS = 6000; // ≥ 5s entre QUAISQUER chamadas somadas (margem: 6s)
const DEFAULT_RETRY_AFTER_MS = 30_000;
const BACKOFF_503_MS = 120_000;
const BACKOFF_TIMEOUT_MS = 60_000;
const BACKOFF_404_MS = 15 * 60 * 1000;

const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://server.arcgisonline.com https://tile.openstreetmap.org https://*.tile.openstreetmap.org",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS_BASE: Record<string, string> = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': CSP_HEADER,
};

interface IsolateCacheEntry {
  bodyStr: string;
  versao: string | null;
  atualizadoEm: string;
  totalChamadas: number;
  totalRecursos: number;
  expiresAt: number;
  staleUntil: number;
}

const CACHE_KEY_ATIVOS = 'https://cache.cbmmg.internal/cad/ativos/v3-direto';
const STALE_KEY_ATIVOS = 'https://cache.cbmmg.internal/cad/ativos/v3-direto-stale';

// Cache e controle de taxa por isolate (funciona também em *.workers.dev)
const isolateCache = new Map<string, IsolateCacheEntry>();
let ultimoAcessoRemotoMs = 0;
let bloqueadoAteMs = 0;
let tokenInvalido = false;
const rotasAusentesAteMs = new Map<string, number>();
let filaUpstream: Promise<unknown> = Promise.resolve();

function getEdgeCache(): Cache | null {
  try {
    const cs = caches as unknown as CloudflareCacheStorage;
    return cs?.default || null;
  } catch {
    return null;
  }
}

function aplicarHeadersSeguranca(resp: Response): Response {
  const headers = new Headers(resp.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS_BASE)) {
    headers.set(k, v);
  }
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers,
  });
}

function jsonResponse(
  payload: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    ...SECURITY_HEADERS_BASE,
    ...extraHeaders,
  });
  return new Response(JSON.stringify(payload), { status, headers });
}

function verificarPaisBrasil(request: CfRequest): Response | null {
  const country = request.cf?.country;
  if (country && country.toUpperCase() !== 'BR') {
    return jsonResponse(
      {
        sucesso: false,
        codigo: 'GEO_BLOCKED',
        mensagem: 'Acesso restrito ao território brasileiro (BR).',
      },
      403,
      { 'Cache-Control': 'no-store' }
    );
  }
  return null;
}

function parseRetryAfterMs(headerVal: string | null): number {
  if (!headerVal) return DEFAULT_RETRY_AFTER_MS;
  const parsed = Number(headerVal);
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.max(parsed * 1000, INTERVALO_MINIMO_GLOBAL_MS);
  }
  const dateMs = Date.parse(headerVal);
  if (!Number.isNaN(dateMs)) {
    return Math.max(dateMs - Date.now(), INTERVALO_MINIMO_GLOBAL_MS);
  }
  return DEFAULT_RETRY_AFTER_MS;
}

function extrairMetadadosBloco(
  txt: string,
  chave: string,
  outraChave: string
): { atualizadoEm: string | null; total: number } {
  const idx = txt.indexOf(`"${chave}"`);
  if (idx === -1) return { atualizadoEm: null, total: 0 };

  const outroIdx = txt.indexOf(`"${outraChave}"`);
  const fim = outroIdx > idx ? outroIdx : txt.length;

  // Procura primeiro no cabeçalho curto do bloco (onde a API coloca total e atualizado_em)
  const cabecalho = txt.slice(idx, Math.min(idx + 500, fim));
  let mData = cabecalho.match(/"atualizado_em"\s*:\s*"([^"]{1,64})"/);
  let mTotal = cabecalho.match(/"total"\s*:\s*(\d+)/);

  if (!mData || !mTotal) {
    const janela = txt.slice(idx, fim);
    if (!mData) mData = janela.match(/"atualizado_em"\s*:\s*"([^"]{1,64})"/);
    if (!mTotal) mTotal = janela.match(/"total"\s*:\s*(\d+)/);
  }

  return {
    atualizadoEm: mData ? mData[1] : null,
    total: mTotal ? parseInt(mTotal[1], 10) : 0,
  };
}

function extrairMetadadosAtivosTexto(txt: string): {
  versao: string | null;
  totalChamadas: number;
  totalRecursos: number;
} {
  const ch = extrairMetadadosBloco(txt, 'chamadas_ativas', 'recursos_ativos');
  const rec = extrairMetadadosBloco(txt, 'recursos_ativos', 'chamadas_ativas');

  const partes: string[] = [];
  if (ch.atualizadoEm) partes.push(`chamadas_ativas:${ch.atualizadoEm}`);
  if (rec.atualizadoEm) partes.push(`recursos_ativos:${rec.atualizadoEm}`);

  if (partes.length > 0) {
    return {
      versao: partes.join('|'),
      totalChamadas: ch.total,
      totalRecursos: rec.total,
    };
  }

  const mTop = txt.slice(0, 600).match(/"atualizado_em"\s*:\s*"([^"]{1,64})"/);
  return {
    versao: mTop ? mTop[1] : null,
    totalChamadas: ch.total || extrairTotalJsonTexto(txt),
    totalRecursos: rec.total,
  };
}

interface CachedJsonResult {
  bodyStr: string;
  versao: string | null;
  atualizadoEm: string;
  totalChamadas: number;
  totalRecursos: number;
  status: number;
  headers: Record<string, string>;
}

function respostaSemAlteracaoSeIgual(
  entry: {
    bodyStr: string;
    versao: string | null;
    atualizadoEm: string;
    totalChamadas: number;
    totalRecursos: number;
  },
  versaoCliente: string | null,
  status: number,
  headers: Record<string, string>,
  fonte: string
): CachedJsonResult {
  if (versaoCliente && entry.versao && versaoCliente === entry.versao) {
    const miniPayload = JSON.stringify({
      sucesso: true,
      semAlteracao: true,
      versao: entry.versao,
      fonte,
      atualizado_em: entry.atualizadoEm,
    });
    return {
      bodyStr: miniPayload,
      versao: entry.versao,
      atualizadoEm: entry.atualizadoEm,
      totalChamadas: entry.totalChamadas,
      totalRecursos: entry.totalRecursos,
      status,
      headers: {
        ...headers,
        'Cache-Control': 'no-store',
      },
    };
  }
  return {
    bodyStr: entry.bodyStr,
    versao: entry.versao,
    atualizadoEm: entry.atualizadoEm,
    totalChamadas: entry.totalChamadas,
    totalRecursos: entry.totalRecursos,
    status,
    headers,
  };
}

function tentarServirStale(
  cacheKeyUrl: string,
  edgeCache: Cache | null,
  staleKey: Request,
  baseHeaders: Record<string, string>,
  motivoTag: string,
  extrairMetadadosAtivos: boolean,
  versaoCliente: string | null,
  fonte: string
): Promise<CachedJsonResult | null> {
  const agora = Date.now();
  const isoEntry = isolateCache.get(cacheKeyUrl);
  if (isoEntry && agora < isoEntry.staleUntil) {
    return Promise.resolve(
      respostaSemAlteracaoSeIgual(
        isoEntry,
        versaoCliente,
        200,
        {
          ...baseHeaders,
          'Cache-Control': 'no-store',
          'X-CAD-Cache': `STALE-ISOLATE-${motivoTag}`,
        },
        fonte
      )
    );
  }
  if (!edgeCache) return Promise.resolve(null);
  return edgeCache
    .match(staleKey)
    .then(async (stale) => {
      if (!stale) return null;
      const bodyStr = await stale.text();
      const meta = extrairMetadadosAtivos
        ? extrairMetadadosAtivosTexto(bodyStr)
        : { versao: null, totalChamadas: 0, totalRecursos: 0 };
      const atualizadoEm = stale.headers.get('X-CAD-Updated-At') || new Date().toISOString();
      const entry: IsolateCacheEntry = {
        bodyStr,
        versao: meta.versao,
        atualizadoEm,
        totalChamadas: meta.totalChamadas,
        totalRecursos: meta.totalRecursos,
        expiresAt: agora + 15000,
        staleUntil: agora + STALE_BACKUP_TTL_SEC * 1000,
      };
      isolateCache.set(cacheKeyUrl, entry);
      return respostaSemAlteracaoSeIgual(
        entry,
        versaoCliente,
        200,
        {
          ...baseHeaders,
          'Cache-Control': 'no-store',
          'X-CAD-Cache': `STALE-EDGE-${motivoTag}`,
        },
        fonte
      );
    })
    .catch(() => null);
}

async function obterDadosComCacheCompartilhado(params: {
  cacheKeyUrl: string;
  staleKeyUrl: string;
  rota: string;
  token: string;
  edgeTtlSec: number;
  browserMaxAgeSec: number;
  timeoutMs: number;
  sanitizarLgpd?: boolean;
  extrairMetadadosAtivos?: boolean;
  versaoCliente?: string | null;
  fonte: string;
  enveloparTextoPayload: (
    sanitizedJsonText: string,
    atualizadoEm: string,
    versao: string | null
  ) => string;
  ctx: WorkerExecutionContext;
}): Promise<CachedJsonResult> {
  const agora = Date.now();
  const edgeCache = getEdgeCache();
  const cacheKey = new Request(params.cacheKeyUrl, { method: 'GET' });
  const staleKey = new Request(params.staleKeyUrl, { method: 'GET' });
  const versaoCliente = params.versaoCliente || null;

  const baseHeaders: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    ...SECURITY_HEADERS_BASE,
  };

  // 1a. Cache compartilhado no isolate (funciona em *.workers.dev)
  const isoCached = isolateCache.get(params.cacheKeyUrl);
  if (isoCached && agora < isoCached.expiresAt) {
    return respostaSemAlteracaoSeIgual(
      isoCached,
      versaoCliente,
      200,
      {
        ...baseHeaders,
        'Cache-Control': `public, max-age=${params.browserMaxAgeSec}`,
        'X-CAD-Cache': 'HIT-ISOLATE',
      },
      params.fonte
    );
  }

  // 1b. Cache Compartilhado de Borda da Cloudflare (domínios customizados)
  if (edgeCache) {
    try {
      const cached = await edgeCache.match(cacheKey);
      if (cached) {
        const bodyStr = await cached.text();
        const meta = params.extrairMetadadosAtivos
          ? extrairMetadadosAtivosTexto(bodyStr)
          : { versao: null, totalChamadas: 0, totalRecursos: 0 };
        const atualizadoEm = cached.headers.get('X-CAD-Updated-At') || new Date().toISOString();
        const entry: IsolateCacheEntry = {
          bodyStr,
          versao: meta.versao,
          atualizadoEm,
          totalChamadas: meta.totalChamadas,
          totalRecursos: meta.totalRecursos,
          expiresAt: agora + params.edgeTtlSec * 1000,
          staleUntil: agora + STALE_BACKUP_TTL_SEC * 1000,
        };
        isolateCache.set(params.cacheKeyUrl, entry);
        return respostaSemAlteracaoSeIgual(
          entry,
          versaoCliente,
          200,
          {
            ...baseHeaders,
            'Cache-Control': `public, max-age=${params.browserMaxAgeSec}`,
            'X-CAD-Cache': 'HIT-EDGE',
          },
          params.fonte
        );
      }
    } catch {
      // prossegue para a API oficial
    }
  }

  // 2. Validações de token e backoff antes de enfileirar chamada à API oficial
  if (!params.token) {
    return {
      bodyStr: JSON.stringify({
        sucesso: false,
        aviso:
          'Token da API não configurado. Adicione CBM_API_TOKEN em Workers & Pages → Settings → Variables and Secrets.',
      }),
      versao: null,
      atualizadoEm: new Date().toISOString(),
      totalChamadas: 0,
      totalRecursos: 0,
      status: 503,
      headers: { ...baseHeaders, 'Cache-Control': 'no-store' },
    };
  }

  if (tokenInvalido) {
    return {
      bodyStr: JSON.stringify({
        sucesso: false,
        aviso: 'Credencial inválida ou revogada (HTTP 401). Atualize o Secret CBM_API_TOKEN no Worker.',
      }),
      versao: null,
      atualizadoEm: new Date().toISOString(),
      totalChamadas: 0,
      totalRecursos: 0,
      status: 401,
      headers: { ...baseHeaders, 'Cache-Control': 'no-store' },
    };
  }

  const ausenteAte = rotasAusentesAteMs.get(params.rota) || 0;
  if (agora < ausenteAte) {
    return {
      bodyStr: JSON.stringify({
        sucesso: false,
        aviso: `O conjunto ${params.rota} ainda não foi gravado na API (HTTP 404).`,
      }),
      versao: null,
      atualizadoEm: new Date().toISOString(),
      totalChamadas: 0,
      totalRecursos: 0,
      status: 404,
      headers: { ...baseHeaders, 'Cache-Control': 'no-store' },
    };
  }

  if (agora < bloqueadoAteMs) {
    const staleHit = await tentarServirStale(
      params.cacheKeyUrl,
      edgeCache,
      staleKey,
      baseHeaders,
      'BACKOFF',
      Boolean(params.extrairMetadadosAtivos),
      versaoCliente,
      params.fonte
    );
    if (staleHit) return staleHit;

    const restanteSec = Math.ceil((bloqueadoAteMs - agora) / 1000);
    return {
      bodyStr: JSON.stringify({
        sucesso: false,
        aviso: `Aguardando janela de segurança da API (${restanteSec}s restantes).`,
      }),
      versao: null,
      atualizadoEm: new Date().toISOString(),
      totalChamadas: 0,
      totalRecursos: 0,
      status: 429,
      headers: {
        ...baseHeaders,
        'Cache-Control': 'no-store',
        'Retry-After': String(restanteSec),
      },
    };
  }

  // 3. Fila serial global: uma chamada por vez, espaçamento mínimo de 6s entre quaisquer rotas
  const executar = async (): Promise<CachedJsonResult> => {
    const reCached = isolateCache.get(params.cacheKeyUrl);
    if (reCached && Date.now() < reCached.expiresAt) {
      return respostaSemAlteracaoSeIgual(
        reCached,
        versaoCliente,
        200,
        {
          ...baseHeaders,
          'Cache-Control': `public, max-age=${params.browserMaxAgeSec}`,
          'X-CAD-Cache': 'HIT-ISOLATE',
        },
        params.fonte
      );
    }

    const esperaMs = INTERVALO_MINIMO_GLOBAL_MS - (Date.now() - ultimoAcessoRemotoMs);
    if (esperaMs > 0 && ultimoAcessoRemotoMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, esperaMs));
    }

    ultimoAcessoRemotoMs = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs);

    try {
      const upstreamResp = await fetch(`${API_OFICIAL_URL}${params.rota}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CBMMG-CAD-Dashboard/1.0',
          Authorization: `Bearer ${params.token}`,
        },
        signal: controller.signal,
      });

      if (upstreamResp.ok) {
        const rawText = (await upstreamResp.text()).trim();
        if (!rawText || (rawText[0] !== '{' && rawText[0] !== '[')) {
          throw new Error('Resposta da API não é um JSON válido');
        }

        const meta = params.extrairMetadadosAtivos
          ? extrairMetadadosAtivosTexto(rawText)
          : { versao: null, totalChamadas: 0, totalRecursos: 0 };

        const cleanText = params.sanitizarLgpd
          ? sanitizarJsonTextoRapido(rawText)
          : rawText;
        const atualizadoEm = new Date().toISOString();
        const bodyStr = params.enveloparTextoPayload(cleanText, atualizadoEm, meta.versao);

        const agoraOk = Date.now();
        const entry: IsolateCacheEntry = {
          bodyStr,
          versao: meta.versao,
          atualizadoEm,
          totalChamadas: meta.totalChamadas,
          totalRecursos: meta.totalRecursos,
          expiresAt: agoraOk + params.edgeTtlSec * 1000,
          staleUntil: agoraOk + STALE_BACKUP_TTL_SEC * 1000,
        };
        isolateCache.set(params.cacheKeyUrl, entry);

        if (edgeCache) {
          const respParaEdge = new Response(bodyStr, {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': `public, max-age=${params.edgeTtlSec}, s-maxage=${params.edgeTtlSec}`,
              'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
              'X-CAD-Updated-At': atualizadoEm,
            },
          });
          const respParaStale = new Response(bodyStr, {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': `public, max-age=${STALE_BACKUP_TTL_SEC}, s-maxage=${STALE_BACKUP_TTL_SEC}`,
              'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
              'X-CAD-Updated-At': atualizadoEm,
            },
          });
          params.ctx.waitUntil(
            Promise.all([
              edgeCache.put(cacheKey, respParaEdge),
              edgeCache.put(staleKey, respParaStale),
            ]).catch(() => {})
          );
        }

        return respostaSemAlteracaoSeIgual(
          entry,
          versaoCliente,
          200,
          {
            ...baseHeaders,
            'Cache-Control': `public, max-age=${params.browserMaxAgeSec}`,
            'X-CAD-Cache': 'MISS',
          },
          params.fonte
        );
      }

      if (upstreamResp.status === 401) {
        tokenInvalido = true;
        return {
          bodyStr: JSON.stringify({
            sucesso: false,
            aviso:
              'Credencial inválida (HTTP 401). Verifique o Secret CBM_API_TOKEN no Worker (não insistindo com o mesmo token).',
          }),
          versao: null,
          atualizadoEm: new Date().toISOString(),
          totalChamadas: 0,
          totalRecursos: 0,
          status: 401,
          headers: { ...baseHeaders, 'Cache-Control': 'no-store' },
        };
      }

      if (upstreamResp.status === 404) {
        rotasAusentesAteMs.set(params.rota, Date.now() + BACKOFF_404_MS);
        return {
          bodyStr: JSON.stringify({
            sucesso: false,
            aviso: `O conjunto ${params.rota} ainda não foi gravado na API (HTTP 404).`,
          }),
          versao: null,
          atualizadoEm: new Date().toISOString(),
          totalChamadas: 0,
          totalRecursos: 0,
          status: 404,
          headers: { ...baseHeaders, 'Cache-Control': 'no-store' },
        };
      }

      if (upstreamResp.status === 429) {
        const retryMs = parseRetryAfterMs(upstreamResp.headers.get('retry-after'));
        bloqueadoAteMs = Math.max(bloqueadoAteMs, Date.now() + retryMs);
        const retrySec = Math.ceil(retryMs / 1000);
        const staleHit = await tentarServirStale(
          params.cacheKeyUrl,
          edgeCache,
          staleKey,
          baseHeaders,
          'HTTP-429',
          Boolean(params.extrairMetadadosAtivos),
          versaoCliente,
          params.fonte
        );
        if (staleHit) return staleHit;

        return {
          bodyStr: JSON.stringify({
            sucesso: false,
            aviso: `Limite temporário de requisições (HTTP 429). Aguardando ${retrySec}s (Retry-After).`,
          }),
          versao: null,
          atualizadoEm: new Date().toISOString(),
          totalChamadas: 0,
          totalRecursos: 0,
          status: 429,
          headers: {
            ...baseHeaders,
            'Cache-Control': 'no-store',
            'Retry-After': String(retrySec),
          },
        };
      }

      if (upstreamResp.status === 503) {
        bloqueadoAteMs = Math.max(bloqueadoAteMs, Date.now() + BACKOFF_503_MS);
      } else if (upstreamResp.status === 504) {
        bloqueadoAteMs = Math.max(bloqueadoAteMs, Date.now() + BACKOFF_TIMEOUT_MS);
      }

      const staleHit = await tentarServirStale(
        params.cacheKeyUrl,
        edgeCache,
        staleKey,
        baseHeaders,
        `HTTP-${upstreamResp.status}`,
        Boolean(params.extrairMetadadosAtivos),
        versaoCliente,
        params.fonte
      );
      if (staleHit) return staleHit;

      return {
        bodyStr: JSON.stringify({
          sucesso: false,
          aviso: `API oficial indisponível (HTTP ${upstreamResp.status}).`,
        }),
        versao: null,
        atualizadoEm: new Date().toISOString(),
        totalChamadas: 0,
        totalRecursos: 0,
        status: upstreamResp.status === 504 ? 504 : 502,
        headers: { ...baseHeaders, 'Cache-Control': 'no-store' },
      };
    } catch (err: any) {
      const isTimeout = err?.name === 'AbortError';
      if (isTimeout) {
        bloqueadoAteMs = Math.max(bloqueadoAteMs, Date.now() + BACKOFF_TIMEOUT_MS);
      }
      const staleHit = await tentarServirStale(
        params.cacheKeyUrl,
        edgeCache,
        staleKey,
        baseHeaders,
        'NETWORK-FALLBACK',
        Boolean(params.extrairMetadadosAtivos),
        versaoCliente,
        params.fonte
      );
      if (staleHit) return staleHit;

      return {
        bodyStr: JSON.stringify({
          sucesso: false,
          aviso: isTimeout
            ? 'Tempo limite excedido ao consultar a API oficial.'
            : 'Falha temporária de comunicação com a API oficial.',
        }),
        versao: null,
        atualizadoEm: new Date().toISOString(),
        totalChamadas: 0,
        totalRecursos: 0,
        status: isTimeout ? 504 : 502,
        headers: { ...baseHeaders, 'Cache-Control': 'no-store' },
      };
    } finally {
      clearTimeout(timer);
    }
  };

  const resultadoPromise = filaUpstream.then(executar, executar);
  filaUpstream = resultadoPromise.then(
    () => undefined,
    () => undefined
  );
  return resultadoPromise;
}

async function buscarComCacheCompartilhado(params: {
  cacheKeyUrl: string;
  staleKeyUrl: string;
  rota: string;
  token: string;
  edgeTtlSec: number;
  browserMaxAgeSec: number;
  timeoutMs: number;
  sanitizarLgpd?: boolean;
  extrairMetadadosAtivos?: boolean;
  versaoCliente?: string | null;
  fonte: string;
  enveloparTextoPayload: (
    sanitizedJsonText: string,
    atualizadoEm: string,
    versao: string | null
  ) => string;
  ctx: WorkerExecutionContext;
}): Promise<Response> {
  const res = await obterDadosComCacheCompartilhado(params);
  return new Response(res.bodyStr, { status: res.status, headers: res.headers });
}

export default {
  async fetch(
    request: CfRequest,
    env: WorkerEnv,
    ctx: WorkerExecutionContext
  ): Promise<Response> {
    // 1. Apenas métodos seguros de leitura (GET/HEAD) são aceitos pela aplicação
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonResponse(
        { sucesso: false, mensagem: 'Método HTTP não permitido.' },
        405,
        { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' }
      );
    }

    // 2. Bloqueio geográfico estrito: permite apenas tráfego originado no Brasil (BR)
    const bloqueioGeo = verificarPaisBrasil(request);
    if (bloqueioGeo) {
      return bloqueioGeo;
    }

    const url = new URL(request.url);
    const pathnameLower = url.pathname.toLowerCase();

    // 3. Bloqueio explícito contra acesso a arquivos sensíveis/legados ou ocultos
    if (
      pathnameLower.endsWith('/cbmmg_cad_dados.json') ||
      pathnameLower.endsWith('.py') ||
      pathnameLower.includes('/.git') ||
      pathnameLower.includes('/.env')
    ) {
      return jsonResponse(
        { sucesso: false, mensagem: 'Recurso indisponível.' },
        404,
        { 'Cache-Control': 'no-store' }
      );
    }

    const apiToken = (env.CBM_API_TOKEN || '').trim();
    const versaoRaw = url.searchParams.get('versao');
    const versaoCliente =
      versaoRaw && versaoRaw.length > 0 && versaoRaw.length <= 200 ? versaoRaw : null;

    // 4. Rotas de API com acesso direto oficial, sanitização LGPD e cache na borda
    if (url.pathname === '/api/cbm/status') {
      const ativosCache = isolateCache.get(CACHE_KEY_ATIVOS);
      return jsonResponse(
        {
          sucesso: true,
          servico: 'CBMMG CAD API Oficial (Cloudflare Worker)',
          paisPermitido: 'BR',
          tokenConfigurado: apiToken.length > 0,
          tokenInvalido,
          ultimaAtualizacao: ativosCache?.atualizadoEm || null,
          versaoAtivos: ativosCache?.versao || null,
          cacheAtivosPresente: Boolean(ativosCache),
          cacheAtivosOrigemReal: Boolean(ativosCache),
          totalChamadasEmCache: ativosCache?.totalChamadas || 0,
          totalRecursosEmCache: ativosCache?.totalRecursos || 0,
          ttlAtivosSegundos: ATIVOS_EDGE_TTL_SEC,
          ttlAuxiliaresSegundos: AUXILIARES_EDGE_TTL_SEC,
          timestamp: new Date().toISOString(),
        },
        200,
        { 'Cache-Control': 'no-store' }
      );
    }

    if (url.pathname === '/api/cbm/sync') {
      return buscarComCacheCompartilhado({
        cacheKeyUrl: CACHE_KEY_ATIVOS,
        staleKeyUrl: STALE_KEY_ATIVOS,
        rota: '/ativos',
        token: apiToken,
        edgeTtlSec: ATIVOS_EDGE_TTL_SEC,
        browserMaxAgeSec: 30,
        timeoutMs: 25000,
        sanitizarLgpd: true,
        extrairMetadadosAtivos: true,
        versaoCliente,
        fonte: 'API Oficial CBMMG',
        ctx,
        enveloparTextoPayload: (dadosJson, atualizadoEm, versao) =>
          `{"sucesso":true,"semAlteracao":false,"versao":${JSON.stringify(
            versao
          )},"fonte":"API Oficial CBMMG","dados":${dadosJson},"atualizado_em":${JSON.stringify(
            atualizadoEm
          )}}`,
      });
    }

    if (url.pathname === '/api/cbm/naturezas') {
      return buscarComCacheCompartilhado({
        cacheKeyUrl: 'https://cache.cbmmg.internal/cad/naturezas/v3-direto',
        staleKeyUrl: 'https://cache.cbmmg.internal/cad/naturezas/v3-direto-stale',
        rota: '/dados-auxiliares/naturezas',
        token: apiToken,
        edgeTtlSec: AUXILIARES_EDGE_TTL_SEC,
        browserMaxAgeSec: 3600,
        timeoutMs: 15000,
        fonte: 'API Oficial CBMMG',
        ctx,
        enveloparTextoPayload: (dataJson) =>
          `{"sucesso":true,"fonte":"API Oficial CBMMG","total":${extrairTotalJsonTexto(
            dataJson
          )},"dados":${dataJson}}`,
      });
    }

    if (url.pathname === '/api/cbm/unidades-servico') {
      return buscarComCacheCompartilhado({
        cacheKeyUrl: 'https://cache.cbmmg.internal/cad/unidades-servico/v3-direto',
        staleKeyUrl: 'https://cache.cbmmg.internal/cad/unidades-servico/v3-direto-stale',
        rota: '/dados-auxiliares/unidades-servico',
        token: apiToken,
        edgeTtlSec: AUXILIARES_EDGE_TTL_SEC,
        browserMaxAgeSec: 3600,
        timeoutMs: 15000,
        fonte: 'API Oficial CBMMG',
        ctx,
        enveloparTextoPayload: (dataJson) =>
          `{"sucesso":true,"fonte":"API Oficial CBMMG","total":${extrairTotalJsonTexto(
            dataJson
          )},"dados":${dataJson}}`,
      });
    }

    if (url.pathname === '/api/cbm/codigos') {
      return buscarComCacheCompartilhado({
        cacheKeyUrl: 'https://cache.cbmmg.internal/cad/codigos/v3-direto',
        staleKeyUrl: 'https://cache.cbmmg.internal/cad/codigos/v3-direto-stale',
        rota: '/codigos',
        token: apiToken,
        edgeTtlSec: AUXILIARES_EDGE_TTL_SEC,
        browserMaxAgeSec: 3600,
        timeoutMs: 10000,
        fonte: 'API Oficial CBMMG',
        ctx,
        enveloparTextoPayload: (dataJson) => dataJson,
      });
    }

    // 5. Demais requisições: serve o PWA estático (dist/) com headers completos de segurança
    const assetResp = await env.ASSETS.fetch(request);
    return aplicarHeadersSeguranca(assetResp);
  },
};
