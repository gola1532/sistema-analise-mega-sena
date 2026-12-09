import React, { useMemo, useState } from 'react';
import type { MegaSenaDraw } from '../types/megasena';
import { analyzeFrequentCombinations } from '../lib/megasenaEngine';
import { DezenaBall } from './DezenaBall';

interface FrequentCombinationsViewProps {
  draws: MegaSenaDraw[];
}

export const FrequentCombinationsView: React.FC<FrequentCombinationsViewProps> = ({ draws }) => {
  const [groupSize, setGroupSize] = useState<2 | 3 | 4 | 5>(2);
  const [lastN, setLastN] = useState<number>(0); // 0 = all
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const validDrawsCount = useMemo(
    () => draws.filter((d) => d.status === 'validado').length,
    [draws]
  );

  const results = useMemo(
    () =>
      analyzeFrequentCombinations(draws, groupSize, {
        lastN: lastN > 0 ? lastN : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        topLimit: 50,
      }),
    [draws, groupSize, lastN, startDate, endDate]
  );

  const labels: Record<2 | 3 | 4 | 5, string> = {
    2: 'Pares (Duplas)',
    3: 'Trios (Ternos)',
    4: 'Quartetos (Quadras)',
    5: 'Quintetos (Quinas)',
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Analisador de combinações históricas mais frequentes
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Analisa todos os subconjuntos de 2, 3, 4 e 5 dezenas dentro dos {validDrawsCount.toLocaleString('pt-BR')} concursos validados.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#080e0c] border border-[#1a2821]">
            {([2, 3, 4, 5] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => {
                  setGroupSize(sz);
                  setExpandedKey(null);
                }}
                className={`px-3.5 py-2 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                  groupSize === sz ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {labels[sz]}
              </button>
            ))}
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-[#18251f]">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Recorte por concursos</label>
            <select
              value={lastN}
              onChange={(e) => setLastN(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-xs text-white focus:outline-none focus:border-emerald-500"
            >
              <option value={0}>Todo o histórico</option>
              <option value={20}>Últimos 20 concursos</option>
              <option value={50}>Últimos 50 concursos</option>
              <option value={100}>Últimos 100 concursos</option>
              <option value={250}>Últimos 250 concursos</option>
              <option value={500}>Últimos 500 concursos</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Data inicial</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Data final</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={() => {
                setLastN(0);
                setStartDate('');
                setEndDate('');
              }}
              className="w-full py-2 px-3 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs text-slate-200 cursor-pointer"
            >
              Limpar Filtros
            </button>
          </div>
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-white">
            Top {results.length} {labels[groupSize].toLowerCase()} mais frequentes
          </h3>
          <span className="text-xs text-slate-400">Clique em uma linha para ver todos os concursos</span>
        </div>

        <div className="overflow-x-auto border border-[#1a2821] rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#09110e] text-slate-400 border-b border-[#1a2821]">
                <th className="py-2.5 px-3 font-medium w-14">Pos.</th>
                <th className="py-2.5 px-3 font-medium">Combinação</th>
                <th className="py-2.5 px-3 font-medium text-right">Ocorrências</th>
                <th className="py-2.5 px-3 font-medium">Concursos em que apareceu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#15221c]">
              {results.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-500">
                    Nenhuma ocorrência encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                results.map((item, idx) => {
                  const key = item.numbers.join('-');
                  const isExpanded = expandedKey === key;
                  const preview = isExpanded ? item.concursos : item.concursos.slice(-10);

                  return (
                    <tr
                      key={key}
                      onClick={() => setExpandedKey(isExpanded ? null : key)}
                      className="hover:bg-[#111c17] cursor-pointer"
                    >
                      <td className="py-2.5 px-3 font-mono text-slate-400 tabular-nums">{idx + 1}</td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap gap-1.5">
                          {item.numbers.map((n) => (
                            <DezenaBall
                              key={n}
                              value={n}
                              variant={groupSize >= 4 ? 'gold' : 'emerald'}
                              size="sm"
                            />
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-white tabular-nums">
                        {item.count}x
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-300">
                        {preview.map((c) => `#${c}`).join(', ')}
                        {!isExpanded && item.concursos.length > 10 && (
                          <span className="text-emerald-400 ml-1.5">
                            (+{item.concursos.length - 10} mais)
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
