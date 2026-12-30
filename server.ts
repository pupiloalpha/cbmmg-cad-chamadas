import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { sanitizarPayloadCadLgpd } from './src/services/lgpdSanitizer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = parseInt(process.env.PORT || '3000', 10);
const isProd = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Cabeçalhos básicos de privacidade/segurança compatíveis com iFrame de preview
app.use((req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// Acesso direto oficial conforme Manual de Integração CBMMG (token exclusivamente no servidor)
const CBM_API_TOKEN = (process.env.CBM_API_TOKEN || '').trim();
const API_OFICIAL_URL = 'https://apicadbm.bombeiros.mg.gov.br';

// Regras de espaçamento e cache conforme Manual de Integração CBMMG
const INTERVALO_MINIMO_GLOBAL_MS = 6000; // ≥ 5s entre QUAISQUER chamadas somadas (margem: 6s)
const INTERVALO_OPERACAO_MS = 30_000; // ≥ 30s para /ativos
const CACHE_AUX_TTL_MS = 6 * 3600 * 1000; // 6h para /codigos e tabelas auxiliares
const BACKOFF_503_MS = 120_000; // 120s quando controle de uso indisponível
const BACKOFF_TIMEOUT_MS = 60_000; // 60s após timeout/504 para evitar laço rápido
const BACKOFF_404_MS = 15 * 60 * 1000; // 15 min antes de reconsultar conjunto ausente

function buildUpstreamHeaders(): Record<string, string> {
  return {
    Accept: 'application/json',
    'User-Agent': 'CBMMG-CAD-Dashboard/1.0',
    Authorization: `Bearer ${CBM_API_TOKEN}`,
  };
}

function parseRetryAfterMs(headerVal: string | null): number {
  if (!headerVal) return INTERVALO_OPERACAO_MS;
  const parsed = Number(headerVal);
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.max(parsed * 1000, INTERVALO_MINIMO_GLOBAL_MS);
  }
  const dateMs = Date.parse(headerVal);
  if (!Number.isNaN(dateMs)) {
    return Math.max(dateMs - Date.now(), INTERVALO_MINIMO_GLOBAL_MS);
  }
  return INTERVALO_OPERACAO_MS;
}

function extrairVersaoAtivos(payload: any): string | null {
  if (!payload || typeof payload !== 'object') return null;
  if (typeof payload.atualizado_em === 'string') return payload.atualizado_em;
  const partes: string[] = [];
  for (const chave of Object.keys(payload).sort()) {
    const val = payload[chave];
    if (val && typeof val === 'object' && typeof val.atualizado_em === 'string') {
      partes.push(`${chave}:${val.atualizado_em}`);
    }
  }
  return partes.length > 0 ? partes.join('|') : null;
}

function extrairContagensAtivos(payload: any): {
  totalChamadas: number;
  totalRecursos: number;
} {
  if (!payload || typeof payload !== 'object') {
    return { totalChamadas: 0, totalRecursos: 0 };
  }
  const totalChamadas =
    typeof payload.chamadas_ativas?.total === 'number'
      ? payload.chamadas_ativas.total
      : typeof payload.total === 'number'
        ? payload.total
        : 0;
  const totalRecursos =
    typeof payload.recursos_ativos?.total === 'number' ? payload.recursos_ativos.total : 0;
  return { totalChamadas, totalRecursos };
}

let ultimoAcessoRemotoMs = 0;
let ultimoAcessoAtivosMs = 0;
let bloqueadoAteMs = 0;
let tokenInvalido = false;
const rotasAusentesAteMs = new Map<string, number>();

// Fila serial global: garante UMA chamada por vez à API oficial (todas as rotas somadas)
let filaUpstream: Promise<unknown> = Promise.resolve();

type ResultadoUpstream =
  | { ok: true; status: 200; data: any }
  | {
      ok: false;
      status: number;
      motivo:
        | 'sem_token'
        | 'token_invalido'
        | 'nao_encontrado'
        | 'rate_limit'
        | 'indisponivel'
        | 'timeout'
        | 'erro_rede'
        | 'erro_http';
      mensagem: string;
      retryAfterSec?: number;
    };

function executarRequisicaoUpstream(rota: string, timeoutMs: number): Promise<ResultadoUpstream> {
  const tarefa = async (): Promise<ResultadoUpstream> => {
    if (!CBM_API_TOKEN) {
      return {
        ok: false,
        status: 503,
        motivo: 'sem_token',
        mensagem:
          'Token da API não configurado. Adicione CBM_API_TOKEN em Settings → Secrets e recarregue.',
      };
    }

    if (tokenInvalido) {
      return {
        ok: false,
        status: 401,
        motivo: 'token_invalido',
        mensagem:
          'Credencial inválida ou revogada (HTTP 401). Verifique o Secret CBM_API_TOKEN e reinicie o servidor.',
      };
    }

    const agora = Date.now();
    const ausenteAte = rotasAusentesAteMs.get(rota) || 0;
    if (agora < ausenteAte) {
      return {
        ok: false,
        status: 404,
        motivo: 'nao_encontrado',
        mensagem: `Conjunto ${rota} ainda não foi gravado na API (HTTP 404).`,
      };
    }

    if (agora < bloqueadoAteMs) {
      const restanteSec = Math.ceil((bloqueadoAteMs - agora) / 1000);
      return {
        ok: false,
        status: 429,
        motivo: 'rate_limit',
        retryAfterSec: restanteSec,
        mensagem: `Aguardando janela de segurança da API (${restanteSec}s restantes).`,
      };
    }

    // Espaçamento mínimo global de 6s entre QUAISQUER chamadas
    const esperaMs = INTERVALO_MINIMO_GLOBAL_MS - (Date.now() - ultimoAcessoRemotoMs);
    if (esperaMs > 0 && ultimoAcessoRemotoMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, esperaMs));
    }

    ultimoAcessoRemotoMs = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const resp = await fetch(`${API_OFICIAL_URL}${rota}`, {
        method: 'GET',
        headers: buildUpstreamHeaders(),
        signal: controller.signal,
      });

      if (resp.ok) {
        const data = await resp.json();
        return { ok: true, status: 200, data };
      }

      if (resp.status === 401) {
        tokenInvalido = true;
        return {
          ok: false,
          status: 401,
          motivo: 'token_invalido',
          mensagem:
            'Credencial inválida (HTTP 401). Verifique o Secret CBM_API_TOKEN (não insistindo com o mesmo token).',
        };
      }

      if (resp.status === 404) {
        rotasAusentesAteMs.set(rota, Date.now() + BACKOFF_404_MS);
        return {
          ok: false,
          status: 404,
          motivo: 'nao_encontrado',
          mensagem: `O conjunto ${rota} ainda não foi gravado na API (HTTP 404).`,
        };
      }

      if (resp.status === 429) {
        const retryMs = parseRetryAfterMs(resp.headers.get('retry-after'));
        bloqueadoAteMs = Math.max(bloqueadoAteMs, Date.now() + retryMs);
        const retrySec = Math.ceil(retryMs / 1000);
        return {
          ok: false,
          status: 429,
          motivo: 'rate_limit',
          retryAfterSec: retrySec,
          mensagem: `Limite temporário de requisições (HTTP 429). Aguardando ${retrySec}s (Retry-After).`,
        };
      }

      if (resp.status === 503) {
        bloqueadoAteMs = Math.max(bloqueadoAteMs, Date.now() + BACKOFF_503_MS);
        return {
          ok: false,
          status: 503,
          motivo: 'indisponivel',
          mensagem:
            'Controle de uso da API temporariamente indisponível (HTTP 503). Nova tentativa em 120s.',
        };
      }

      if (resp.status === 504) {
        bloqueadoAteMs = Math.max(bloqueadoAteMs, Date.now() + BACKOFF_TIMEOUT_MS);
        return {
          ok: false,
          status: 504,
          motivo: 'timeout',
          mensagem: 'API oficial retornou HTTP 504 (tempo limite excedido). Nova tentativa em 60s.',
        };
      }

      return {
        ok: false,
        status: resp.status,
        motivo: 'erro_http',
        mensagem: `API oficial retornou HTTP ${resp.status}.`,
      };
    } catch (err: any) {
      const isTimeout = err?.name === 'AbortError';
      if (isTimeout) {
        bloqueadoAteMs = Math.max(bloqueadoAteMs, Date.now() + BACKOFF_TIMEOUT_MS);
      }
      return {
        ok: false,
        status: isTimeout ? 504 : 502,
        motivo: isTimeout ? 'timeout' : 'erro_rede',
        mensagem: isTimeout
          ? 'Tempo limite excedido ao consultar a API oficial.'
          : 'Falha temporária de comunicação com a API oficial.',
      };
    } finally {
      clearTimeout(timeout);
    }
  };

  const resultado = filaUpstream.then(tarefa, tarefa);
  filaUpstream = resultado.then(
    () => undefined,
    () => undefined
  );
  return resultado;
}

let cacheAtivos: any = null;
let cacheAtivosOrigemReal = false;
let cacheAtivosVersao: string | null = null;
let cacheCatalogos: any = null;
let cacheCatalogosTs = 0;
let cacheNaturezas: any = null;
let cacheNaturezasTs = 0;
let cacheUnidadesServico: any = null;
let cacheUnidadesTs = 0;
let ultimaAtualizacao = new Date().toISOString();
let inFlightSync: Promise<{ status: number; body: any }> | null = null;

// Snapshots locais de contingência (sem dados pessoais reais)
try {
  const snapPath = path.resolve(__dirname, 'public/dados_cad.json');
  if (fs.existsSync(snapPath)) {
    cacheAtivos = sanitizarPayloadCadLgpd(JSON.parse(fs.readFileSync(snapPath, 'utf-8')));
  }
} catch (e) {
  console.warn('Snapshot inicial não carregado:', e);
}

try {
  const natPath = path.resolve(__dirname, 'public/cad_naturezas.json');
  if (fs.existsSync(natPath)) {
    cacheNaturezas = JSON.parse(fs.readFileSync(natPath, 'utf-8'));
  }
} catch (e) {
  console.warn('Snapshot de naturezas não carregado:', e);
}

try {
  const unPath = path.resolve(__dirname, 'public/cad_unidades_servico.json');
  if (fs.existsSync(unPath)) {
    cacheUnidadesServico = JSON.parse(fs.readFileSync(unPath, 'utf-8'));
  }
} catch (e) {
  console.warn('Snapshot de unidades de serviço não carregado:', e);
}

// Status do backend (sem expor segredos)
app.get('/api/cbm/status', (req, res) => {
  const { totalChamadas, totalRecursos } = extrairContagensAtivos(cacheAtivos);
  res.json({
    sucesso: true,
    servico: 'CBMMG CAD API Oficial (Direto)',
    tokenConfigurado: CBM_API_TOKEN.length > 0,
    tokenInvalido,
    ultimaAtualizacao,
    versaoAtivos: cacheAtivosVersao,
    cacheAtivosPresente: !!cacheAtivos,
    cacheAtivosOrigemReal,
    totalChamadasEmCache: totalChamadas,
    totalRecursosEmCache: totalRecursos,
    timestamp: new Date().toISOString(),
  });
});

// Catálogo Oficial de Códigos (/codigos) — cache de 6h
app.get('/api/cbm/codigos', async (req, res) => {
  if (cacheCatalogos && Date.now() - cacheCatalogosTs < CACHE_AUX_TTL_MS) {
    return res.json(cacheCatalogos);
  }
  const result = await executarRequisicaoUpstream('/codigos', 10000);
  if (result.ok) {
    cacheCatalogos = result.data;
    cacheCatalogosTs = Date.now();
    return res.json(cacheCatalogos);
  }
  if (cacheCatalogos) {
    return res.json(cacheCatalogos);
  }
  return res.status(result.status === 401 ? 401 : 502).json({
    sucesso: false,
    mensagem: result.mensagem || 'Catálogo indisponível no momento.',
  });
});

// Catálogo Oficial de Naturezas (/dados-auxiliares/naturezas) — cache de 6h
app.get('/api/cbm/naturezas', async (req, res) => {
  const agora = Date.now();
  if (cacheNaturezas && cacheNaturezasTs > 0 && agora - cacheNaturezasTs < CACHE_AUX_TTL_MS) {
    return res.json({
      sucesso: true,
      fonte: 'Cache em Memória (TTL 6h)',
      total: cacheNaturezas.total || (cacheNaturezas.dados?.value ? cacheNaturezas.dados.value.length : 0),
      dados: cacheNaturezas,
    });
  }

  const result = await executarRequisicaoUpstream('/dados-auxiliares/naturezas', 12000);
  if (result.ok) {
    cacheNaturezas = result.data;
    cacheNaturezasTs = Date.now();
    return res.json({
      sucesso: true,
      fonte: 'API Oficial CBMMG',
      total: result.data.total || (result.data.dados?.value ? result.data.dados.value.length : 0),
      dados: result.data,
    });
  }

  if (cacheNaturezas) {
    return res.json({
      sucesso: true,
      fonte: 'Cache Local / Catálogo de Contingência',
      total: cacheNaturezas.total || (cacheNaturezas.dados?.value ? cacheNaturezas.dados.value.length : 0),
      dados: cacheNaturezas,
    });
  }

  return res.status(result.status === 401 ? 401 : 500).json({
    sucesso: false,
    mensagem: 'Não foi possível carregar o catálogo de naturezas.',
  });
});

// Catálogo Oficial de Unidades de Serviço (/dados-auxiliares/unidades-servico) — cache de 6h
app.get('/api/cbm/unidades-servico', async (req, res) => {
  const agora = Date.now();
  if (cacheUnidadesServico && cacheUnidadesTs > 0 && agora - cacheUnidadesTs < CACHE_AUX_TTL_MS) {
    return res.json({
      sucesso: true,
      fonte: 'Cache em Memória (TTL 6h)',
      total: cacheUnidadesServico.total || (cacheUnidadesServico.dados?.value ? cacheUnidadesServico.dados.value.length : 0),
      dados: cacheUnidadesServico,
    });
  }

  const result = await executarRequisicaoUpstream('/dados-auxiliares/unidades-servico', 12000);
  if (result.ok) {
    cacheUnidadesServico = result.data;
    cacheUnidadesTs = Date.now();
    return res.json({
      sucesso: true,
      fonte: 'API Oficial CBMMG',
      total: result.data.total || (result.data.dados?.value ? result.data.dados.value.length : 0),
      dados: result.data,
    });
  }

  if (cacheUnidadesServico) {
    return res.json({
      sucesso: true,
      fonte: 'Cache Local / Catálogo de Contingência',
      total: cacheUnidadesServico.total || (cacheUnidadesServico.dados?.value ? cacheUnidadesServico.dados.value.length : 0),
      dados: cacheUnidadesServico,
    });
  }

  return res.status(result.status === 401 ? 401 : 500).json({
    sucesso: false,
    mensagem: 'Não foi possível carregar o catálogo de unidades de serviço.',
  });
});

// Sincronização /ativos com sanitização LGPD, fila serial global, espaçamento ≥ 30s e atalho ?versao=
app.get('/api/cbm/sync', async (req, res) => {
  const versaoCliente =
    typeof req.query.versao === 'string' && req.query.versao.length > 0 && req.query.versao.length <= 200
      ? req.query.versao
      : null;

  const responderComCache = (fonte: string, aviso?: string) => {
    if (versaoCliente && cacheAtivosVersao && versaoCliente === cacheAtivosVersao && cacheAtivosOrigemReal) {
      return res.json({
        sucesso: true,
        semAlteracao: true,
        versao: cacheAtivosVersao,
        fonte,
        aviso,
        atualizado_em: ultimaAtualizacao,
      });
    }
    return res.json({
      sucesso: true,
      semAlteracao: false,
      versao: cacheAtivosVersao,
      fonte,
      aviso,
      dados: cacheAtivos,
      atualizado_em: ultimaAtualizacao,
    });
  };

  const agora = Date.now();
  if (ultimoAcessoAtivosMs > 0 && agora - ultimoAcessoAtivosMs < INTERVALO_OPERACAO_MS && cacheAtivos && cacheAtivosOrigemReal) {
    return responderComCache(
      'API Oficial CBMMG (Cache ≥30s)',
      'Espaçamento de segurança ativo (≥30s). Dados mantidos sem nova chamada.'
    );
  }

  if (!inFlightSync) {
    inFlightSync = (async () => {
      const result = await executarRequisicaoUpstream('/ativos', 25000);

      if (result.ok) {
        ultimoAcessoAtivosMs = Date.now();
        const novaVersao = extrairVersaoAtivos(result.data);
        if (!novaVersao || novaVersao !== cacheAtivosVersao || !cacheAtivosOrigemReal) {
          cacheAtivos = sanitizarPayloadCadLgpd(result.data);
          cacheAtivosVersao = novaVersao;
        }
        cacheAtivosOrigemReal = true;
        ultimaAtualizacao = new Date().toISOString();
        return {
          status: 200,
          body: {
            sucesso: true,
            fonte: 'API Oficial CBMMG',
            versao: cacheAtivosVersao,
            atualizado_em: ultimaAtualizacao,
          },
        };
      }

      if (result.motivo === 'token_invalido' || result.motivo === 'sem_token') {
        return {
          status: result.status,
          body: {
            sucesso: false,
            aviso: result.mensagem,
          },
        };
      }

      if (result.motivo === 'rate_limit') {
        if (cacheAtivos && cacheAtivosOrigemReal) {
          return {
            status: 200,
            body: {
              sucesso: true,
              fonte: 'Cache de Contingência (Rate Limit)',
              aviso: result.mensagem,
              versao: cacheAtivosVersao,
              atualizado_em: ultimaAtualizacao,
            },
          };
        }
        return {
          status: 429,
          body: {
            sucesso: false,
            aviso: result.mensagem,
          },
        };
      }

      if (cacheAtivos && cacheAtivosOrigemReal) {
        return {
          status: 200,
          body: {
            sucesso: true,
            fonte: 'Cache de Contingência',
            aviso: `${result.mensagem} Mantendo cache intermediário.`,
            versao: cacheAtivosVersao,
            atualizado_em: ultimaAtualizacao,
          },
        };
      }

      return {
        status: result.motivo === 'timeout' ? 504 : 502,
        body: {
          sucesso: false,
          aviso: result.mensagem,
        },
      };
    })().finally(() => {
      inFlightSync = null;
    });
  }

  const resultado = await inFlightSync;
  if (resultado.status === 200 && resultado.body?.sucesso) {
    return responderComCache(resultado.body.fonte, resultado.body.aviso);
  }
  return res.status(resultado.status).json(resultado.body);
});

// Configuração do Servidor Frontend (Vite middlewares em Dev ou estáticos em Prod)
async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      configFile: path.resolve(__dirname, 'vite.config.ts'),
      server: { middlewareMode: true, port, hmr: false, watch: null },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(
      `[CBMMG CAD Dashboard] Servidor iniciado na porta ${port} (${CBM_API_TOKEN ? 'API oficial direta' : 'sem CBM_API_TOKEN'})`
    );
  });
}

startServer();
