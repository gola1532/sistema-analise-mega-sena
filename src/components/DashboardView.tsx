import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  SearchCheck,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import type { DatabaseAuditReport, MegaSenaDraw } from '../types/megasena';
import {
  TOTAL_POSSIBLE_COMBINATIONS,
  buildHistoricalIndex,
  computeStatistics,
  pad2,
} from '../lib/megasenaEngine';
import { DezenaBall } from './DezenaBall';
import { FrequencyBarChart } from './InteractiveCharts';

export type NavSection =
  | 'dashboard'
  | 'importar'
  | 'ineditas'
  | 'estatisticas'
  | 'combinacoes'
  | 'gerador'
  | 'conferidor';

interface DashboardViewProps {
  draws: MegaSenaDraw[];
  lastUpdated: string | null;
  auditReport: DatabaseAuditReport | null;
  onNavigate: (section: NavSection) => void;
  onSyncLatest: () => void;
  syncing: boolean;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  draws,
  lastUpdated,
  auditReport,
  onNavigate,
  onSyncLatest,
  syncing,
}) => {
  const [chartPeriod, setChartPeriod] = useState<'total' | 'last100' | 'last50' | 'last20' | 'last10'>('total');

  const validDraws = useMemo(
    () => draws.filter((d) => d.status === 'validado').sort((a, b) => a.concurso - b.concurso),
    [draws]
  );

  const histIndex = useMemo(() => buildHistoricalIndex(validDraws), [validDraws]);
  const stats = useMemo(() => computeStatistics(validDraws), [validDraws]);

  const latestDraw = validDraws.length > 0 ? validDraws[validDraws.length - 1] : null;
  const mostFreq = stats.totalConcursos > 0 ? stats.mostFrequent[0] : null;
  const leastFreq = stats.totalConcursos > 0 ? stats.leastFrequent[0] : null;

  const formattedUpdated = lastUpdated
    ? new Date(lastUpdated).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
    : 'Aguardando importação';

  return (
    <div className="space-y-6">
      {validDraws.length === 0 && (
        <div className="bg-[#0e1914] border border-[#d4af37]/40 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-white">
              Base de resultados ainda vazia
            </h2>
            <p className="text-sm text-slate-300">
              Para iniciar as análises estatísticas reais, importe o histórico oficial da Caixa Econômica Federal via
              integração online ou arquivo CSV / Excel / TXT.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('importar')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <UploadCloud className="w-4 h-4" />
              <span>Importar Resultados</span>
            </button>
          </div>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-2">
          <div className="text-xs text-slate-400">Concursos cadastrados</div>
          <div className="font-mono text-2xl font-bold text-white tabular-nums">
            {validDraws.length.toLocaleString('pt-BR')}
          </div>
          <div className="text-xs text-slate-400 flex items-center gap-2">
            <span>Última atualização: {formattedUpdated}</span>
          </div>
        </div>

        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-2">
          <div className="text-xs text-slate-400">Combinações possíveis</div>
          <div className="font-mono text-2xl font-bold text-[#f3d675] tabular-nums">
            {TOTAL_POSSIBLE_COMBINATIONS.toLocaleString('pt-BR')}
          </div>
          <div className="text-xs text-slate-400">
            Históricas distintas: <span className="font-mono text-slate-200 tabular-nums">{histIndex.distinctCount.toLocaleString('pt-BR')}</span>
          </div>
        </div>

        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-2">
          <div className="text-xs text-slate-400">Combinações inéditas</div>
          <div className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {histIndex.neverDrawnCount.toLocaleString('pt-BR')}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            {histIndex.neverDrawnPercentage.toFixed(6)}% nunca sorteadas
          </div>
        </div>

        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-2">
          <div className="text-xs text-slate-400">Extremos de frequência</div>
          {mostFreq && leastFreq ? (
            <div className="flex items-center justify-between gap-4 pt-0.5">
              <div>
                <div className="text-[11px] text-slate-400">Mais sorteada</div>
                <div className="flex items-center gap-2 mt-1">
                  <DezenaBall value={mostFreq.dezena} variant="gold" size="sm" />
                  <span className="font-mono text-sm font-semibold text-white tabular-nums">{mostFreq.total}x</span>
                </div>
              </div>
              <div className="h-8 w-px bg-[#1c2b24]" />
              <div>
                <div className="text-[11px] text-slate-400">Menos sorteada</div>
                <div className="flex items-center gap-2 mt-1">
                  <DezenaBall value={leastFreq.dezena} variant="neutral" size="sm" />
                  <span className="font-mono text-sm font-semibold text-slate-200 tabular-nums">{leastFreq.total}x</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="font-mono text-lg text-slate-500 pt-1">Sem dados</div>
          )}
        </div>
      </div>

      {/* Latest Draw & Quick Actions Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-7 bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Último concurso importado</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {latestDraw
                  ? `Concurso #${latestDraw.concurso} · ${latestDraw.data.split('-').reverse().join('/')} · ${latestDraw.fonte}`
                  : 'Nenhum concurso validado no banco'}
              </p>
            </div>
            <button
              type="button"
              onClick={onSyncLatest}
              disabled={syncing}
              className="px-3.5 py-2 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs font-medium text-emerald-300 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {syncing ? 'Consultando Caixa...' : 'Verificar Último na Caixa'}
            </button>
          </div>

          {latestDraw ? (
            <div className="flex flex-wrap items-center gap-3 py-2">
              {latestDraw.dezenas.map((n) => (
                <DezenaBall key={n} value={n} variant="gold" size="lg" />
              ))}
            </div>
          ) : (
            <div className="py-4 text-sm text-slate-500">
              Importe o histórico oficial para visualizar o último resultado validado.
            </div>
          )}

          <div className="pt-3 border-t border-[#18251f] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              Integridade:{' '}
              <strong
                className={
                  auditReport?.status === 'ERRO'
                    ? 'text-red-400'
                    : auditReport?.status === 'ALERTA'
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }
              >
                {auditReport ? auditReport.status : validDraws.length > 0 ? 'VALIDADO' : 'PENDENTE'}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => onNavigate('importar')}
              className="text-emerald-400 hover:text-emerald-300 font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Abrir auditoria e importação</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 flex flex-col justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-white">Acesso rápido</h2>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => onNavigate('gerador')}
              className="w-full flex items-center justify-between p-3 rounded-lg bg-[#111e18] hover:bg-[#162820] border border-[#1e3128] text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <Sparkles className="w-4 h-4 text-[#d4af37] shrink-0" />
                <div>
                  <div className="text-sm font-medium text-white">Gerador Inteligente de Jogos</div>
                  <div className="text-xs text-slate-400">Estatístico, inéditas ou filtros personalizados (6–20 dezenas)</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('ineditas')}
              className="w-full flex items-center justify-between p-3 rounded-lg bg-[#111e18] hover:bg-[#162820] border border-[#1e3128] text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <Database className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <div className="text-sm font-medium text-white">Combinações Inéditas</div>
                  <div className="text-xs text-slate-400">Consultar se 6 dezenas já foram sorteadas na história</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('conferidor')}
              className="w-full flex items-center justify-between p-3 rounded-lg bg-[#111e18] hover:bg-[#162820] border border-[#1e3128] text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <div className="text-sm font-medium text-white">Conferidor Profissional</div>
                  <div className="text-xs text-slate-400">Validar Quadras, Quinas e Senas em um ou todos concursos</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Frequency Chart */}
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Frequência das dezenas (01 a 60)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Distribuição calculada exclusivamente a partir dos concursos validados no banco de dados.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#080e0c] border border-[#1a2821]">
            {(
              [
                { id: 'total', label: 'Todo histórico' },
                { id: 'last100', label: 'Últ. 100' },
                { id: 'last50', label: 'Últ. 50' },
                { id: 'last20', label: 'Últ. 20' },
                { id: 'last10', label: 'Últ. 10' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setChartPeriod(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  chartPeriod === opt.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <FrequencyBarChart stats={stats.numberStats} period={chartPeriod} />
      </div>

      {/* Top 10 Frequent & Longest Drought Quick Strip */}
      {validDraws.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-white">Top 6 dezenas mais sorteadas</h3>
              <button
                type="button"
                onClick={() => onNavigate('estatisticas')}
                className="text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                Ver análise completa
              </button>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {stats.mostFrequent.slice(0, 6).map((item) => (
                <div
                  key={item.dezena}
                  className="flex flex-col items-center p-2.5 rounded-lg bg-[#0a120e] border border-[#192720] gap-1"
                >
                  <DezenaBall value={item.dezena} variant="gold" size="sm" />
                  <span className="font-mono text-xs text-white tabular-nums">{item.total}x</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-white">Maior atraso (concursos sem sair)</h3>
              <span className="text-xs text-slate-400 font-mono">Atual</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {stats.longestDrought.slice(0, 6).map((item) => (
                <div
                  key={item.dezena}
                  className="flex flex-col items-center p-2.5 rounded-lg bg-[#0a120e] border border-[#192720] gap-1"
                >
                  <DezenaBall value={item.dezena} variant="neutral" size="sm" />
                  <span className="font-mono text-xs text-amber-300 tabular-nums">{item.drought} conc.</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
