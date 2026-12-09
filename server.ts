import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { validateDrawInput } from './src/lib/megasenaEngine';
import type { MegaSenaDraw } from './src/types/megasena';

const PORT = 3000;

// Hardcoded allowlisted official Caixa & verified public Caixa-mirror endpoints (SSRF-safe)
const CAIXA_DIRECT_BASE = 'https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena';
const MIRROR_HEROKU_ALL = 'https://loteriascaixa-api.herokuapp.com/api/megasena';
const MIRROR_GUIDI_BASE = 'https://api.guidi.dev.br/loteria/megasena';

interface RawUpstreamDraw {
  numero?: number;
  concurso?: number;
  dataApuracao?: string;
  data?: string;
  listaDezenas?: Array<string | number>;
  dezenas?: Array<string | number>;
}

function normalizeUpstreamDraw(raw: RawUpstreamDraw, fonte: string): MegaSenaDraw | null {
  const concurso = raw.numero ?? raw.concurso;
  const data = raw.dataApuracao ?? raw.data;
  const dezenas = raw.listaDezenas ?? raw.dezenas ?? [];
  const check = validateDrawInput({ concurso, data, dezenas, fonte });
  return check.valid && check.draw ? check.draw : null;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 12000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MegaSenaInteligencia360/1.0',
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSingleOfficialDraw(concursoNumber?: number): Promise<{ draw: MegaSenaDraw; source: string }> {
  const suffix = concursoNumber ? `/${concursoNumber}` : '';
  const attempts: Array<{ url: string; label: string }> = [
    { url: `${CAIXA_DIRECT_BASE}${suffix}`, label: 'Caixa Econômica Federal (API Oficial)' },
    { url: `${MIRROR_HEROKU_ALL}${concursoNumber ? `/${concursoNumber}` : '/latest'}`, label: 'Espelho Público Caixa (Loterias API)' },
    { url: `${MIRROR_GUIDI_BASE}${concursoNumber ? `/${concursoNumber}` : '/ultimo'}`, label: 'Espelho Público Caixa (Guidi API)' },
  ];

  const errors: string[] = [];
  for (const attempt of attempts) {
    try {
      const payload = (await fetchJsonWithTimeout(attempt.url, 10000)) as RawUpstreamDraw;
      const normalized = normalizeUpstreamDraw(payload, attempt.label);
      if (normalized) {
        return { draw: normalized, source: attempt.label };
      }
      errors.push(`${attempt.label}: resposta sem 6 dezenas válidas`);
    } catch (err) {
      errors.push(`${attempt.label}: ${err instanceof Error ? err.message : 'erro de conexão'}`);
    }
  }

  throw new Error(`Não foi possível obter o concurso na fonte oficial da Caixa (${errors.join('; ')})`);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'mega-sena-inteligencia-360' });
  });

  // Latest official Mega-Sena draw
  app.get('/api/caixa/latest', async (_req, res) => {
    try {
      const result = await fetchSingleOfficialDraw();
      res.json({ ok: true, draw: result.draw, source: result.source });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao consultar a API oficial da Caixa.',
      });
    }
  });

  // Fetch specific official Mega-Sena draw by concurso number
  app.get('/api/caixa/concurso/:numero', async (req, res) => {
    const num = Number(req.params.numero);
    if (!Number.isInteger(num) || num < 1 || num > 999999) {
      res.status(400).json({ ok: false, error: 'Número de concurso inválido. Informe um inteiro positivo.' });
      return;
    }
    try {
      const result = await fetchSingleOfficialDraw(num);
      res.json({ ok: true, draw: result.draw, source: result.source });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : `Falha ao consultar concurso #${num}.`,
      });
    }
  });

  // Fetch full historical official archive from Caixa-synced bulk endpoint (validated strictly)
  app.get('/api/caixa/all', async (_req, res) => {
    try {
      const payload = await fetchJsonWithTimeout(MIRROR_HEROKU_ALL, 25000);
      if (!Array.isArray(payload)) {
        throw new Error('Formato inesperado recebido da fonte oficial.');
      }
      const draws: MegaSenaDraw[] = [];
      let rejectedCount = 0;
      for (const item of payload as RawUpstreamDraw[]) {
        const normalized = normalizeUpstreamDraw(item, 'Histórico Oficial Caixa (Sincronização API)');
        if (normalized) {
          draws.push(normalized);
        } else {
          rejectedCount++;
        }
      }
      draws.sort((a, b) => a.concurso - b.concurso);
      res.json({
        ok: true,
        total: draws.length,
        rejectedCount,
        source: 'Histórico Oficial Caixa (Sincronização API)',
        draws,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error:
          err instanceof Error
            ? `Integração completa indisponível no momento (${err.message}). Utilize a sincronização por intervalo ou importação de planilha oficial CSV/Excel.`
            : 'Falha ao sincronizar histórico completo.',
      });
    }
  });

  // Fetch a specific range of concursos (used for incremental updates, max 100 per call)
  app.get('/api/caixa/sync-range', async (req, res) => {
    const from = Number(req.query.from);
    const to = Number(req.query.to);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from || to - from > 100) {
      res.status(400).json({
        ok: false,
        error: 'Intervalo inválido. Informe ?from=N&to=M com no máximo 100 concursos por requisição.',
      });
      return;
    }

    const draws: MegaSenaDraw[] = [];
    const failed: number[] = [];

    // Fetch in small parallel batches of 5
    for (let cursor = from; cursor <= to; cursor += 5) {
      const batchNums: number[] = [];
      for (let n = cursor; n < cursor + 5 && n <= to; n++) {
        batchNums.push(n);
      }
      const settled = await Promise.allSettled(batchNums.map((n) => fetchSingleOfficialDraw(n)));
      settled.forEach((resItem, idx) => {
        if (resItem.status === 'fulfilled') {
          draws.push(resItem.value.draw);
        } else {
          failed.push(batchNums[idx]);
        }
      });
    }

    draws.sort((a, b) => a.concurso - b.concurso);
    res.json({
      ok: true,
      draws,
      failed,
      source: 'Caixa Econômica Federal / API Oficial',
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MEGA SENA INTELIGÊNCIA 360 server listening on http://localhost:${PORT}`);
  });
}

startServer();
