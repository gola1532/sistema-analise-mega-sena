import React, { useMemo, useState } from 'react';
import type { MegaSenaDraw } from '../types/megasena';
import {
  analyzeFrequentCombinations,
  computeStatistics,
  pad2,
} from '../lib/megasenaEngine';
import { DezenaBall } from './DezenaBall';
import { FrequencyBarChart, HorizontalDistributionChart } from './InteractiveCharts';

interface StatisticsViewProps {
  draws: MegaSenaDraw[];
}

export const StatisticsView: React.FC<StatisticsViewProps> = ({ draws }) => {
  const [period, setPeriod] = useState<'total' | 'last100' | 'last50' | 'last20' | 'last10'>('total');
  const [sortBy, setSortBy] = useState<'dezena' | 'total' | 'last10' | 'last50' | 'drought'>('total');

  const stats = useMemo(() => computeStatistics(draws), [draws]);
  const topPairs = useMemo(() => analyzeFrequentCombinations(draws, 2, { topLimit: 8 }), [draws]);
  const topTrios = useMemo(() => analyzeFrequentCombinations(draws, 3, { topLimit: 8 }), [draws]);

  const sortedNumberStats = useMemo(() => {
    const copy = [...stats.numberStats];
    copy.sort((a, b) => {
      if (sortBy === 'dezena') return a.dezena - b.dezena;
      if (sortBy === 'last10') return b.last10 - a.last10 || a.dezena - b.dezena;
      if (sortBy === 'last50') return b.last50 - a.last50 || a.dezena - b.dezena;
      if (sortBy === 'drought') return b.drought - a.drought || a.dezena - b.dezena;
      return b.total - a.total || a.dezena - b.dezena;
    });
    return copy;
  }, [stats.numberStats, sortBy]);

  if (stats.totalConcursos === 0) {
    return (
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-10 text-center space-y-2">
        <h2 className="font-display text-lg font-semibold text-white">Sem resultados validados</h2>
        <p className="text-sm text-slate-400">
          Importe os concursos oficiais da Mega-Sena na aba <strong>Importar Resultados</strong> para habilitar as análises estatísticas.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-[#0b1310] border border-[#1b2922] rounded-xl px-4 py-3 text-xs text-slate-300">
        Todas as estatísticas abaixo refletem exclusivamente os{' '}
        <strong className="font-mono text-emerald-400">{stats.totalConcursos.toLocaleString('pt-BR')}</strong>{' '}
        concursos validados do banco de dados. Em sorteios justos e independentes, ocorrências passadas descrevem o histórico e não garantem resultados futuros.
      </div>

      {/* Main Frequency Interactive Chart */}
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-white">Mapa completo de frequências (01–60)</h2>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#080e0c] border border-[#1a2821]">
            {(
              [
                { id: 'total', label: 'Geral' },
                { id: 'last100', label: 'Últ. 100' },
                { id: 'last50', label: 'Últ. 50' },
                { id: 'last20', label: 'Últ. 20' },
                { id: 'last10', label: 'Últ. 10' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                  period === opt.id ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <FrequencyBarChart stats={stats.numberStats} period={period} />
      </div>

      {/* Rankings Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-white">Mais sorteadas</h3>
          <div className="space-y-2">
            {stats.mostFrequent.slice(0, 10).map((item, idx) => (
              <div key={item.dezena} className="flex items-center justify-between text-xs py-1 border-b border-[#16221c] last:border-0">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-slate-500 w-5">{idx + 1}.</span>
                  <DezenaBall value={item.dezena} variant="gold" size="sm" />
                </div>
                <div className="font-mono tabular-nums text-slate-200">
                  {item.total}x <span className="text-slate-400">({item.percentage.toFixed(1)}%)</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-white">Menos sorteadas</h3>
          <div className="space-y-2">
            {stats.leastFrequent.slice(0, 10).map((item, idx) => (
              <div key={item.dezena} className="flex items-center justify-between text-xs py-1 border-b border-[#16221c] last:border-0">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-slate-500 w-5">{idx + 1}.</span>
                  <DezenaBall value={item.dezena} variant="neutral" size="sm" />
                </div>
                <div className="font-mono tabular-nums text-slate-200">
                  {item.total}x <span className="text-slate-400">({item.percentage.toFixed(1)}%)</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-white">Há mais concursos sem aparecer</h3>
          <div className="space-y-2">
            {stats.longestDrought.slice(0, 10).map((item, idx) => (
              <div key={item.dezena} className="flex items-center justify-between text-xs py-1 border-b border-[#16221c] last:border-0">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-slate-500 w-5">{idx + 1}.</span>
                  <DezenaBall value={item.dezena} variant="emerald" size="sm" />
                </div>
                <div className="font-mono tabular-nums text-amber-300">
                  {item.drought} concursos
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Distributions Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-white">Distribuição Pares vs Ímpares</h3>
          <HorizontalDistributionChart
            rows={stats.parityDistribution.map((p) => ({
              label: p.label,
              count: p.count,
              percentage: p.percentage,
            }))}
            accent="emerald"
          />
        </div>

        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-white">Distribuição por Faixas Numéricas</h3>
          <HorizontalDistributionChart
            rows={stats.rangeDistribution.map((r) => ({
              label: r.range,
              sublabel: r.label,
              count: r.count,
              percentage: r.percentage,
            }))}
            accent="gold"
          />
        </div>

        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">Soma das 6 dezenas</h3>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Média: {stats.sumStats.average.toFixed(1)} · Mediana: {stats.sumStats.median.toFixed(1)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs bg-[#09110e] p-3 rounded-lg border border-[#18261f]">
            <div>
              <span className="text-slate-400">Menor soma:</span>{' '}
              <strong className="font-mono text-white">{stats.sumStats.min}</strong>
            </div>
            <div>
              <span className="text-slate-400">Maior soma:</span>{' '}
              <strong className="font-mono text-white">{stats.sumStats.max}</strong>
            </div>
          </div>
          <HorizontalDistributionChart
            rows={stats.sumStats.buckets.map((b) => ({ label: `Soma ${b.label}`, count: b.count }))}
            accent="emerald"
          />
        </div>

        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">Baixos (01–30) vs Altos (31–60) & Repetições</h3>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {stats.lowHighDistribution.lowPct.toFixed(1)}% B · {stats.lowHighDistribution.highPct.toFixed(1)}% A
            </span>
          </div>
          <HorizontalDistributionChart
            rows={stats.lowHighDistribution.byPattern.map((p) => ({
              label: p.label,
              count: p.count,
              percentage: p.percentage,
            }))}
            accent="gold"
          />
          <div className="pt-3 border-t border-[#18261f] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">Repetições entre concursos consecutivos</span>
              <span className="font-mono text-emerald-400 tabular-nums">
                Média: {stats.consecutiveRepeats.averageRepeats.toFixed(2)} dezenas
              </span>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 text-center text-[11px] font-mono">
              {stats.consecutiveRepeats.distribution.map((r) => (
                <div key={r.repeatedCount} className="p-2 rounded-md bg-[#09110e] border border-[#192720]">
                  <div className="text-slate-400">{r.repeatedCount} rep.</div>
                  <div className="text-white font-semibold mt-0.5 tabular-nums">{r.occurrences}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Pairs & Trios Quick View */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-white">Pares mais frequentes</h3>
          <div className="grid grid-cols-2 gap-2">
            {topPairs.map((item) => (
              <div key={item.numbers.join('-')} className="flex items-center justify-between p-2.5 rounded-lg bg-[#09110e] border border-[#18261f]">
                <div className="flex items-center gap-1.5">
                  {item.numbers.map((n) => (
                    <DezenaBall key={n} value={n} variant="emerald" size="sm" />
                  ))}
                </div>
                <span className="font-mono text-xs text-white tabular-nums">{item.count}x</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-white">Trios mais frequentes</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {topTrios.map((item) => (
              <div key={item.numbers.join('-')} className="flex items-center justify-between p-2.5 rounded-lg bg-[#09110e] border border-[#18261f]">
                <div className="flex items-center gap-1.5">
                  {item.numbers.map((n) => (
                    <DezenaBall key={n} value={n} variant="gold" size="sm" />
                  ))}
                </div>
                <span className="font-mono text-xs text-white tabular-nums">{item.count}x</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Full 01-60 Table */}
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-base font-semibold text-white">
            Tabela analítica completa por dezena (01–60)
          </h3>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#080e0c] border border-[#1a2821]">
            {(
              [
                { id: 'total', label: 'Mais sorteadas' },
                { id: 'dezena', label: 'Ordem 01–60' },
                { id: 'last10', label: 'Últ. 10' },
                { id: 'last50', label: 'Últ. 50' },
                { id: 'drought', label: 'Maior atraso' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortBy(opt.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                  sortBy === opt.id ? 'bg-[#d4af37] text-[#080d0b]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto border border-[#1a2821] rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#09110e] text-slate-400 border-b border-[#1a2821]">
                <th className="py-2.5 px-3 font-medium">Dezena</th>
                <th className="py-2.5 px-3 font-medium text-right">Total</th>
                <th className="py-2.5 px-3 font-medium text-right">% Histórico</th>
                <th className="py-2.5 px-3 font-medium text-right">Últ. 10</th>
                <th className="py-2.5 px-3 font-medium text-right">Últ. 20</th>
                <th className="py-2.5 px-3 font-medium text-right">Últ. 50</th>
                <th className="py-2.5 px-3 font-medium text-right">Últ. 100</th>
                <th className="py-2.5 px-3 font-medium text-right">Atraso</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#15221c] font-mono tabular-nums">
              {sortedNumberStats.map((row) => (
                <tr key={row.dezena} className="hover:bg-[#111c17]">
                  <td className="py-2 px-3 font-semibold text-white">{pad2(row.dezena)}</td>
                  <td className="py-2 px-3 text-right text-emerald-300 font-semibold">{row.total}</td>
                  <td className="py-2 px-3 text-right text-slate-300">{row.percentage.toFixed(2)}%</td>
                  <td className="py-2 px-3 text-right text-slate-300">{row.last10}</td>
                  <td className="py-2 px-3 text-right text-slate-300">{row.last20}</td>
                  <td className="py-2 px-3 text-right text-slate-300">{row.last50}</td>
                  <td className="py-2 px-3 text-right text-slate-300">{row.last100}</td>
                  <td className="py-2 px-3 text-right text-amber-300">{row.drought}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
