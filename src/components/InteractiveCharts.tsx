import React, { useState } from 'react';
import type { NumberFrequencyStat } from '../types/megasena';
import { pad2 } from '../lib/megasenaEngine';

interface FrequencyBarChartProps {
  stats: NumberFrequencyStat[];
  period: 'total' | 'last100' | 'last50' | 'last20' | 'last10';
}

export const FrequencyBarChart: React.FC<FrequencyBarChartProps> = ({ stats, period }) => {
  const [hovered, setHovered] = useState<NumberFrequencyStat | null>(null);

  const getValue = (item: NumberFrequencyStat) => {
    switch (period) {
      case 'last100':
        return item.last100;
      case 'last50':
        return item.last50;
      case 'last20':
        return item.last20;
      case 'last10':
        return item.last10;
      default:
        return item.total;
    }
  };

  const maxVal = Math.max(...stats.map(getValue), 1);
  const sortedByVal = [...stats].sort((a, b) => getValue(b) - getValue(a));
  const topThreshold = getValue(sortedByVal[9] ?? sortedByVal[0] ?? { total: 0, last10: 0, last20: 0, last50: 0, last100: 0, dezena: 1, drought: 0, percentage: 0 });
  const lowThreshold = getValue(sortedByVal[49] ?? sortedByVal[sortedByVal.length - 1] ?? { total: 0, last10: 0, last20: 0, last50: 0, last100: 0, dezena: 1, drought: 0, percentage: 0 });

  return (
    <div className="space-y-3">
      <div className="min-h-[34px] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        {hovered ? (
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-slate-200">
            <span className="text-[#f3d675] font-semibold">Dezena {pad2(hovered.dezena)}</span>
            <span>·</span>
            <span>No período: <strong className="text-emerald-300">{getValue(hovered)}</strong></span>
            <span>·</span>
            <span>Histórico total: {hovered.total} ({hovered.percentage.toFixed(1)}%)</span>
            <span>·</span>
            <span>Atraso atual: {hovered.drought} conc.</span>
          </div>
        ) : (
          <span>Passe o cursor sobre qualquer dezena (01–60) para inspecionar frequência e atraso.</span>
        )}
        <div className="flex items-center gap-4 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#d4af37]" /> Top 10
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> Intermediárias
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-slate-600" /> Menos sorteadas
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto pb-2">
        <div className="min-w-[780px] h-56 flex items-end gap-[3px] pt-4 pb-6 px-2 border-b border-[#1c2b24] relative">
          {stats.map((item) => {
            const val = getValue(item);
            const heightPct = maxVal > 0 ? Math.max(3, Math.round((val / maxVal) * 100)) : 3;
            const isTop = val >= topThreshold && val > 0;
            const isLow = val <= lowThreshold;
            const isHovered = hovered?.dezena === item.dezena;

            const barColor = isTop
              ? 'bg-[#d4af37]'
              : isLow
              ? 'bg-slate-600'
              : 'bg-emerald-500';

            return (
              <div
                key={item.dezena}
                onMouseEnter={() => setHovered(item)}
                onMouseLeave={() => setHovered(null)}
                className="flex-1 flex flex-col items-center justify-end h-full group cursor-pointer relative"
              >
                <div
                  className={`w-full rounded-t-xs transition-opacity duration-150 ${barColor} ${
                    isHovered ? 'opacity-100 ring-1 ring-white/40' : 'opacity-85 hover:opacity-100'
                  }`}
                  style={{ height: `${heightPct}%` }}
                />
                <span className="absolute -bottom-5 text-[10px] font-mono tabular-nums text-slate-400 group-hover:text-slate-100">
                  {pad2(item.dezena)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface DistributionRow {
  label: string;
  count: number;
  percentage?: number;
  sublabel?: string;
}

export const HorizontalDistributionChart: React.FC<{
  rows: DistributionRow[];
  accent?: 'emerald' | 'gold';
}> = ({ rows, accent = 'emerald' }) => {
  const maxCount = Math.max(...rows.map((r) => r.count), 1);

  return (
    <div className="space-y-2.5">
      {rows.map((row) => {
        const widthPct = maxCount > 0 ? (row.count / maxCount) * 100 : 0;
        return (
          <div key={row.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">
                {row.label}
                {row.sublabel && <span className="text-slate-400 ml-1.5 font-normal">{row.sublabel}</span>}
              </span>
              <span className="font-mono tabular-nums text-slate-300">
                {row.count.toLocaleString('pt-BR')}
                {row.percentage !== undefined && (
                  <span className="text-slate-400 ml-1.5">({row.percentage.toFixed(1)}%)</span>
                )}
              </span>
            </div>
            <div className="h-2 w-full rounded-xs bg-[#0b120f] overflow-hidden border border-[#1a2821]">
              <div
                className={`h-full transition-all duration-200 ${
                  accent === 'gold' ? 'bg-[#d4af37]' : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.max(row.count > 0 ? 2 : 0, widthPct)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
