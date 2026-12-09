import React, { useMemo, useState } from 'react';
import { BookmarkPlus, CheckCircle2, Compass, Search, Shuffle, XCircle } from 'lucide-react';
import type { CombinationLookupResult, MegaSenaDraw } from '../types/megasena';
import {
  TOTAL_POSSIBLE_COMBINATIONS,
  browseNeverDrawnPage,
  buildHistoricalIndex,
  checkCombinationStatus,
  pad2,
} from '../lib/megasenaEngine';
import { DezenaBall } from './DezenaBall';

interface NeverDrawnViewProps {
  draws: MegaSenaDraw[];
  onSaveFavorite: (dezenas: number[], label: string, mode: 'INEDITAS') => Promise<void>;
}

export const NeverDrawnView: React.FC<NeverDrawnViewProps> = ({ draws, onSaveFavorite }) => {
  const [inputs, setInputs] = useState<string[]>(['04', '05', '30', '33', '41', '52']);
  const [lookupResult, setLookupResult] = useState<CombinationLookupResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Paginated never-drawn explorer
  const [explorerRank, setExplorerRank] = useState<number>(0);

  const histIndex = useMemo(() => buildHistoricalIndex(draws), [draws]);

  const neverDrawnList = useMemo(
    () => browseNeverDrawnPage(histIndex, explorerRank, 18),
    [histIndex, explorerRank]
  );

  const handleCheck = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLookupError(null);
    setSavedNotice(null);
    try {
      const nums = inputs.map((v) => Number(v.trim()));
      const res = checkCombinationStatus(nums, histIndex);
      setLookupResult(res);
    } catch (err) {
      setLookupResult(null);
      setLookupError(err instanceof Error ? err.message : 'Combinação inválida.');
    }
  };

  const handleToggleGridNumber = (n: number) => {
    const parsed = inputs.map((v) => Number(v)).filter((x) => Number.isInteger(x) && x >= 1 && x <= 60);
    const exists = parsed.includes(n);
    let nextNums: number[];
    if (exists) {
      nextNums = parsed.filter((x) => x !== n);
    } else if (parsed.length < 6) {
      nextNums = [...parsed, n].sort((a, b) => a - b);
    } else {
      nextNums = [...parsed.slice(1), n].sort((a, b) => a - b);
    }
    const nextStr = Array.from({ length: 6 }, (_, i) => (nextNums[i] ? pad2(nextNums[i]) : ''));
    setInputs(nextStr);
  };

  const selectedSet = useMemo(
    () => new Set(inputs.map((v) => Number(v)).filter((x) => Number.isInteger(x) && x >= 1 && x <= 60)),
    [inputs]
  );

  const handleJumpRandomRank = () => {
    const randomRank = Math.floor(Math.random() * (TOTAL_POSSIBLE_COMBINATIONS - 100));
    setExplorerRank(randomRank);
  };

  return (
    <div className="space-y-6">
      {/* Combinatorial Space KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-1.5">
          <div className="text-xs text-slate-400">Total de combinações possíveis</div>
          <div className="font-mono text-2xl font-bold text-[#f3d675] tabular-nums">
            {TOTAL_POSSIBLE_COMBINATIONS.toLocaleString('pt-BR')}
          </div>
          <div className="text-xs text-slate-400">C(60, 6) exato</div>
        </div>

        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-1.5">
          <div className="text-xs text-slate-400">Já sorteadas (distintas)</div>
          <div className="font-mono text-2xl font-bold text-white tabular-nums">
            {histIndex.distinctCount.toLocaleString('pt-BR')}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            {histIndex.drawnPercentage.toFixed(6)}% do universo
          </div>
        </div>

        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-1.5">
          <div className="text-xs text-slate-400">Combinações inéditas</div>
          <div className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
            {histIndex.neverDrawnCount.toLocaleString('pt-BR')}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            {histIndex.neverDrawnPercentage.toFixed(6)}% nunca sorteadas
          </div>
        </div>

        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-5 space-y-1.5">
          <div className="text-xs text-slate-400">Indexação matemática</div>
          <div className="font-mono text-lg font-semibold text-slate-100">Chave Canônica + Rank</div>
          <div className="text-xs text-slate-400">Comparação independente da ordem</div>
        </div>
      </div>

      {/* Exact Combination Lookup */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-7 bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Consultar combinação de 6 dezenas
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Informe 6 números em qualquer ordem ou selecione no volante abaixo para verificar o histórico completo.
            </p>
          </div>

          <form onSubmit={handleCheck} className="space-y-4">
            <div className="grid grid-cols-6 gap-2.5">
              {inputs.map((val, i) => (
                <input
                  key={i}
                  type="number"
                  min={1}
                  max={60}
                  value={val}
                  onChange={(e) => {
                    const next = [...inputs];
                    next[i] = e.target.value;
                    setInputs(next);
                  }}
                  placeholder={`D${i + 1}`}
                  className="px-2 py-2.5 rounded-lg bg-[#080e0c] border border-[#1f3028] text-center font-mono text-base font-semibold text-white focus:outline-none focus:border-emerald-500"
                />
              ))}
            </div>

            {/* 01-60 Interactive Volante */}
            <div className="grid grid-cols-10 gap-1.5 p-3 rounded-lg bg-[#080e0c] border border-[#18261f]">
              {Array.from({ length: 60 }, (_, idx) => idx + 1).map((n) => {
                const active = selectedSet.has(n);
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handleToggleGridNumber(n)}
                    className={`py-1.5 rounded-md font-mono text-xs tabular-nums transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#d4af37] text-[#080d0b] font-bold'
                        : 'bg-[#0f1914] text-slate-400 hover:text-white hover:bg-[#16261f]'
                    }`}
                  >
                    {pad2(n)}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>Verificar Combinação</span>
              </button>
              {draws.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const firstDraw = draws[0];
                    setInputs(firstDraw.dezenas.map(pad2));
                    setLookupResult(checkCombinationStatus(firstDraw.dezenas, histIndex));
                    setLookupError(null);
                  }}
                  className="px-3.5 py-2.5 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs text-slate-300 cursor-pointer"
                >
                  Testar Concurso #{draws[0].concurso}
                </button>
              )}
            </div>
          </form>

          {lookupError && (
            <div className="p-3 rounded-lg bg-red-950/40 border border-red-800/60 text-xs text-red-200">
              {lookupError}
            </div>
          )}
        </div>

        {/* Lookup Verdict Panel */}
        <div className="lg:col-span-5 bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-white">Resultado da verificação</h3>

            {!lookupResult ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Clique em <strong>Verificar Combinação</strong> para auditar as 6 dezenas selecionadas.
              </div>
            ) : (
              <div className="space-y-4">
                <div
                  className={`p-4 rounded-xl border space-y-2 ${
                    lookupResult.alreadyDrawn
                      ? 'bg-amber-950/30 border-amber-700/60'
                      : 'bg-emerald-950/30 border-emerald-700/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {lookupResult.alreadyDrawn ? (
                      <XCircle className="w-5 h-5 text-amber-400 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                    )}
                    <span className="font-display text-base font-semibold text-white">
                      {lookupResult.alreadyDrawn ? 'Combinação JÁ SORTEADA' : 'Combinação INÉDITA (Nunca sorteada)'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    {lookupResult.alreadyDrawn
                      ? `Esta sequência apareceu ${lookupResult.matches.length} vez(es) no histórico validado.`
                      : 'Esta combinação de 6 dezenas não consta em nenhum concurso validado no banco de dados.'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {lookupResult.dezenas.map((n) => (
                    <DezenaBall
                      key={n}
                      value={n}
                      variant={lookupResult.alreadyDrawn ? 'gold' : 'emerald'}
                      size="md"
                    />
                  ))}
                </div>

                <div className="space-y-2 text-xs border-t border-[#192720] pt-3">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Chave padronizada</span>
                    <span className="font-mono text-white">{lookupResult.canonicalKey}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Índice combinatório</span>
                    <span className="font-mono text-slate-200 tabular-nums">
                      #{lookupResult.rankIndex.toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Inéditas no banco</span>
                    <span className="font-mono text-emerald-400 tabular-nums">
                      {lookupResult.totalNeverDrawn.toLocaleString('pt-BR')}
                    </span>
                  </div>
                </div>

                {lookupResult.matches.length > 0 && (
                  <div className="space-y-2 border-t border-[#192720] pt-3">
                    <div className="text-xs font-medium text-amber-300">Concursos correspondentes:</div>
                    {lookupResult.matches.map((m) => (
                      <div
                        key={m.concurso}
                        className="flex items-center justify-between p-2.5 rounded-lg bg-[#09110e] border border-[#1c2b24] text-xs font-mono"
                      >
                        <span className="text-white font-semibold">Concurso #{m.concurso}</span>
                        <span className="text-slate-300">{m.data.split('-').reverse().join('/')}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {lookupResult && !lookupResult.alreadyDrawn && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={async () => {
                  await onSaveFavorite(
                    lookupResult.dezenas,
                    `Inédita #${lookupResult.rankIndex}`,
                    'INEDITAS'
                  );
                  setSavedNotice('Salva nos favoritos.');
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#d4af37] hover:bg-[#e0be4b] text-[#080d0b] text-xs font-semibold cursor-pointer"
              >
                <BookmarkPlus className="w-4 h-4" />
                <span>Salvar Combinação nos Favoritos</span>
              </button>
              {savedNotice && <div className="text-xs text-center text-emerald-400">{savedNotice}</div>}
            </div>
          )}
        </div>
      </div>

      {/* Paginated Never-Drawn Explorer (Never loads 50M rows at once) */}
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Navegador indexado de combinações inéditas
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Paginação matemática direta no espaço de 50.063.860 combinações (exibindo 18 por página).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-slate-400">Ir para índice:</label>
            <input
              type="number"
              min={0}
              max={TOTAL_POSSIBLE_COMBINATIONS - 1}
              value={explorerRank}
              onChange={(e) => setExplorerRank(Math.max(0, Math.min(TOTAL_POSSIBLE_COMBINATIONS - 1, Number(e.target.value) || 0)))}
              className="w-32 px-2.5 py-1.5 rounded-lg bg-[#080e0c] border border-[#1f3028] text-xs font-mono text-white"
            />
            <button
              type="button"
              onClick={handleJumpRandomRank}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs text-emerald-300 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Faixa Aleatória</span>
            </button>
            <button
              type="button"
              onClick={() => setExplorerRank((r) => Math.max(0, r - 18))}
              className="px-3 py-1.5 rounded-lg bg-[#121e19] border border-[#1f3028] text-xs text-slate-200 cursor-pointer"
            >
              Anterior
            </button>
            <button
              type="button"
              onClick={() => setExplorerRank((r) => Math.min(TOTAL_POSSIBLE_COMBINATIONS - 19, r + 18))}
              className="px-3 py-1.5 rounded-lg bg-[#121e19] border border-[#1f3028] text-xs text-slate-200 cursor-pointer"
            >
              Próxima
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {neverDrawnList.map((item) => (
            <div
              key={item.rankIndex}
              className="p-3.5 rounded-lg bg-[#09110e] border border-[#192720] flex items-center justify-between gap-2"
            >
              <div className="space-y-1.5">
                <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                  Índice #{item.rankIndex.toLocaleString('pt-BR')} · Inédita
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {item.dezenas.map((n) => (
                    <DezenaBall key={n} value={n} variant="emerald" size="sm" />
                  ))}
                </div>
              </div>
              <button
                type="button"
                title="Inspecionar combinação"
                onClick={() => {
                  setInputs(item.dezenas.map(pad2));
                  setLookupResult(checkCombinationStatus(item.dezenas, histIndex));
                }}
                className="p-2 rounded-md bg-[#121e19] hover:bg-[#1b2e26] text-slate-300 cursor-pointer shrink-0"
              >
                <Compass className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
