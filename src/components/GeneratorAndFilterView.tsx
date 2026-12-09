import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Filter,
  Printer,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  FrequencyBias,
  GeneratedGame,
  GeneratorConfig,
  GeneratorMode,
  MegaSenaDraw,
} from '../types/megasena';
import {
  buildGamesCsvContent,
  buildGamesExcelBuffer,
  buildGamesTxtContent,
  buildHistoricalIndex,
  formatDezenasLine,
  generateSmartGames,
  parseUserGamesInput,
  ticketContainsHistoricalDraw,
} from '../lib/megasenaEngine';
import { DezenaBall } from './DezenaBall';

interface GeneratorAndFilterViewProps {
  draws: MegaSenaDraw[];
  generatedGames: GeneratedGame[];
  onSetGeneratedGames: (games: GeneratedGame[]) => void;
  onSaveFavorite: (
    dezenas: number[],
    label: string,
    mode: 'ESTATISTICO' | 'INEDITAS' | 'PERSONALIZADO'
  ) => Promise<void>;
  onSendToChecker: (games: number[][]) => void;
}

export const GeneratorAndFilterView: React.FC<GeneratorAndFilterViewProps> = ({
  draws,
  generatedGames,
  onSetGeneratedGames,
  onSaveFavorite,
  onSendToChecker,
}) => {
  const [mode, setMode] = useState<GeneratorMode>('ESTATISTICO');
  const [quantity, setQuantity] = useState(10);
  const [dezenasPerGame, setDezenasPerGame] = useState(6);
  const [frequencyBias, setFrequencyBias] = useState<FrequencyBias>('MISTO');
  const [balancedParity, setBalancedParity] = useState(true);
  const [balancedRanges, setBalancedRanges] = useState(true);
  const [useSumRange, setUseSumRange] = useState(true);
  const [minSum, setMinSum] = useState(130);
  const [maxSum, setMaxSum] = useState(230);
  const [avoidAlreadyDrawn, setAvoidAlreadyDrawn] = useState(true);
  const [avoidDuplicatesInBatch, setAvoidDuplicatesInBatch] = useState(true);
  const [maxRepeatedBetweenGames, setMaxRepeatedBetweenGames] = useState(4);

  const [warnings, setWarnings] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Section 7: Filter custom pasted list
  const [customFilterInput, setCustomFilterInput] = useState('');
  const [filterAction, setFilterAction] = useState<'ONLY_NEVER_DRAWN' | 'EXCLUDE_DRAWN'>('ONLY_NEVER_DRAWN');
  const [filterOutput, setFilterOutput] = useState<{
    kept: Array<{ dezenas: number[]; isNeverDrawn: boolean }>;
    removed: Array<{ dezenas: number[] }>;
    invalidCount: number;
  } | null>(null);

  const histIndex = useMemo(() => buildHistoricalIndex(draws), [draws]);

  const handleModeChange = (nextMode: GeneratorMode) => {
    setMode(nextMode);
    if (nextMode === 'ESTATISTICO') {
      setFrequencyBias('MAIS_SORTEADAS');
      setBalancedParity(true);
      setBalancedRanges(true);
      setAvoidAlreadyDrawn(true);
    } else if (nextMode === 'INEDITAS') {
      setFrequencyBias('NEUTRO');
      setAvoidAlreadyDrawn(true);
      setBalancedParity(false);
      setBalancedRanges(false);
    }
  };

  const handleGenerate = () => {
    setSavedNotice(null);
    const config: GeneratorConfig = {
      mode,
      quantity,
      dezenasPerGame,
      frequencyBias,
      balancedParity,
      balancedRanges,
      useSumRange,
      minSum,
      maxSum,
      avoidAlreadyDrawn: mode === 'INEDITAS' ? true : avoidAlreadyDrawn,
      avoidDuplicatesInBatch,
      maxRepeatedBetweenGames,
    };

    const res = generateSmartGames(config, draws, histIndex);
    onSetGeneratedGames(res.games);
    setWarnings(res.warnings);
  };

  const downloadBlob = (content: BlobPart, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const gamesMatrix = useMemo(() => generatedGames.map((g) => g.dezenas), [generatedGames]);

  const handleCopyAll = async () => {
    if (gamesMatrix.length === 0) return;
    await navigator.clipboard.writeText(buildGamesTxtContent(gamesMatrix));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportTxt = () => {
    if (gamesMatrix.length === 0) return;
    downloadBlob(buildGamesTxtContent(gamesMatrix), `jogos_megasena_${Date.now()}.txt`, 'text/plain;charset=utf-8');
  };

  const handleExportCsv = () => {
    if (gamesMatrix.length === 0) return;
    downloadBlob(buildGamesCsvContent(gamesMatrix), `jogos_megasena_${Date.now()}.csv`, 'text/csv;charset=utf-8');
  };

  const handleExportExcel = () => {
    if (gamesMatrix.length === 0) return;
    const buf = buildGamesExcelBuffer(gamesMatrix);
    downloadBlob(
      buf,
      `jogos_megasena_${Date.now()}.xlsx`,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  };

  const handleSaveBatchToFavorites = async () => {
    if (generatedGames.length === 0) return;
    setSavingAll(true);
    setSavedNotice(null);
    try {
      const toSave = generatedGames.slice(0, 10);
      for (let i = 0; i < toSave.length; i++) {
        await onSaveFavorite(toSave[i].dezenas, `Gerado #${i + 1} (${toSave[i].mode})`, toSave[i].mode);
      }
      setSavedNotice(
        generatedGames.length > 10
          ? `Os primeiros 10 jogos foram salvos nos favoritos.`
          : `${toSave.length} jogo(s) salvo(s) nos favoritos.`
      );
    } finally {
      setSavingAll(false);
    }
  };

  const handleRunCustomFilter = () => {
    const parsed = parseUserGamesInput(customFilterInput);
    const kept: Array<{ dezenas: number[]; isNeverDrawn: boolean }> = [];
    const removed: Array<{ dezenas: number[] }> = [];

    for (const game of parsed.games) {
      const drawn = ticketContainsHistoricalDraw(game, histIndex);
      if (drawn) {
        removed.push({ dezenas: game });
      } else {
        kept.push({ dezenas: game, isNeverDrawn: true });
      }
    }

    setFilterOutput({
      kept,
      removed,
      invalidCount: parsed.invalidLines.length,
    });
  };

  return (
    <div className="space-y-6">
      {/* Probability Transparency Notice */}
      <div className="bg-[#0b1310] border border-[#1b2922] rounded-xl px-4 py-3 text-xs text-slate-300">
        Nenhum modo abaixo afirma garantia de sorteio ou aumento de probabilidade matemática em sorteios justos e
        independentes. Os filtros servem para estruturar combinações conforme critérios estatísticos e evitar repetições
        já ocorridas.
      </div>

      {/* Mode Selector + Parameters */}
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-6 no-print">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              {
                id: 'ESTATISTICO',
                title: 'MODO 1 – ESTATÍSTICO',
                desc: 'Prioriza frequências reais, equilíbrio par/ímpar e distribuição por faixas.',
              },
              {
                id: 'INEDITAS',
                title: 'MODO 2 – COMBINAÇÕES INÉDITAS',
                desc: 'Garante que nenhum jogo gerado conste no histórico oficial importado.',
              },
              {
                id: 'PERSONALIZADO',
                title: 'MODO 3 – PERSONALIZADO',
                desc: 'Controle completo de pesos, faixas de soma, paridade e repetição entre jogos.',
              },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => handleModeChange(m.id)}
              className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                mode === m.id
                  ? 'bg-[#13241c] border-[#d4af37]/70 text-white'
                  : 'bg-[#09110e] border-[#192720] text-slate-300 hover:border-[#294035]'
              }`}
            >
              <div className="font-display text-xs font-bold tracking-wide text-[#f3d675]">{m.title}</div>
              <div className="text-xs text-slate-300 mt-1 leading-relaxed">{m.desc}</div>
            </button>
          ))}
        </div>

        {/* Configuration Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-[#18251f]">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Quantidade de jogos (1–200)</label>
            <input
              type="number"
              min={1}
              max={200}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
              className="w-full px-3 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-sm font-mono text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Dezenas por jogo (6–20)</label>
            <input
              type="number"
              min={6}
              max={20}
              value={dezenasPerGame}
              onChange={(e) => setDezenasPerGame(Math.max(6, Math.min(20, Number(e.target.value) || 6)))}
              className="w-full px-3 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-sm font-mono text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Critério de frequência</label>
            <select
              value={frequencyBias}
              onChange={(e) => setFrequencyBias(e.target.value as FrequencyBias)}
              className="w-full px-3 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-sm text-white"
            >
              <option value="MAIS_SORTEADAS">Mais sorteadas</option>
              <option value="MENOS_SORTEADAS">Menos sorteadas</option>
              <option value="MISTO">Mistura (frequentes + raras)</option>
              <option value="NEUTRO">Distribuição uniforme (neutra)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Máx. dezenas repetidas entre jogos
            </label>
            <input
              type="number"
              min={0}
              max={20}
              value={maxRepeatedBetweenGames}
              onChange={(e) => setMaxRepeatedBetweenGames(Math.max(0, Math.min(20, Number(e.target.value) || 0)))}
              className="w-full px-3 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-sm font-mono text-white"
            />
          </div>
        </div>

        {/* Toggle Filters */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#09110e] border border-[#192720] cursor-pointer">
            <input
              type="checkbox"
              checked={balancedParity}
              onChange={(e) => setBalancedParity(e.target.checked)}
              className="accent-emerald-500 w-4 h-4"
            />
            <span className="text-slate-200">Priorizar equilíbrio entre pares e ímpares</span>
          </label>

          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#09110e] border border-[#192720] cursor-pointer">
            <input
              type="checkbox"
              checked={balancedRanges}
              onChange={(e) => setBalancedRanges(e.target.checked)}
              className="accent-emerald-500 w-4 h-4"
            />
            <span className="text-slate-200">Utilizar faixas numéricas equilibradas</span>
          </label>

          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#09110e] border border-[#192720] cursor-pointer">
            <input
              type="checkbox"
              checked={mode === 'INEDITAS' ? true : avoidAlreadyDrawn}
              disabled={mode === 'INEDITAS'}
              onChange={(e) => setAvoidAlreadyDrawn(e.target.checked)}
              className="accent-emerald-500 w-4 h-4"
            />
            <span className="text-slate-200">Evitar combinações já sorteadas no histórico</span>
          </label>

          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#09110e] border border-[#192720] cursor-pointer">
            <input
              type="checkbox"
              checked={avoidDuplicatesInBatch}
              onChange={(e) => setAvoidDuplicatesInBatch(e.target.checked)}
              className="accent-emerald-500 w-4 h-4"
            />
            <span className="text-slate-200">Evitar jogos repetidos nesta geração</span>
          </label>

          <div className="md:col-span-2 flex flex-wrap items-center gap-3 p-3 rounded-lg bg-[#09110e] border border-[#192720]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={useSumRange}
                onChange={(e) => setUseSumRange(e.target.checked)}
                className="accent-emerald-500 w-4 h-4"
              />
              <span className="text-slate-200">Intervalo de soma (base 6 dezenas):</span>
            </label>
            <input
              type="number"
              min={21}
              max={345}
              value={minSum}
              disabled={!useSumRange}
              onChange={(e) => setMinSum(Number(e.target.value) || 21)}
              className="w-20 px-2 py-1 rounded bg-[#0d1612] border border-[#24392f] font-mono text-white disabled:opacity-40"
            />
            <span className="text-slate-400">até</span>
            <input
              type="number"
              min={21}
              max={345}
              value={maxSum}
              disabled={!useSumRange}
              onChange={(e) => setMaxSum(Number(e.target.value) || 345)}
              className="w-20 px-2 py-1 rounded bg-[#0d1612] border border-[#24392f] font-mono text-white disabled:opacity-40"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#d4af37] hover:bg-[#e0be4b] text-[#080d0b] text-sm font-bold cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Gerar Combinações</span>
          </button>

          {warnings.length > 0 && (
            <span className="text-xs text-amber-300">{warnings[0]}</span>
          )}
        </div>
      </div>

      {/* Generated Games & Export Toolbar */}
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 no-print">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Jogos gerados ({generatedGames.length})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Formato padronizado com dois dígitos (ex.: 04, 12, 23, 35, 47, 58).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={generatedGames.length === 0}
              onClick={handleExportTxt}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs text-slate-200 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Baixar TXT</span>
            </button>
            <button
              type="button"
              disabled={generatedGames.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs text-slate-200 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Baixar CSV</span>
            </button>
            <button
              type="button"
              disabled={generatedGames.length === 0}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs text-emerald-300 cursor-pointer disabled:opacity-40"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Exportar Excel</span>
            </button>
            <button
              type="button"
              disabled={generatedGames.length === 0}
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs text-slate-200 cursor-pointer disabled:opacity-40"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              disabled={generatedGames.length === 0}
              onClick={handleCopyAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs text-slate-200 cursor-pointer disabled:opacity-40"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copiado' : 'Copiar Todos'}</span>
            </button>
            <button
              type="button"
              disabled={generatedGames.length === 0 || savingAll}
              onClick={handleSaveBatchToFavorites}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer disabled:opacity-40"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Salvar Favoritos</span>
            </button>
            {generatedGames.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onSendToChecker(gamesMatrix)}
                  className="px-3 py-2 rounded-lg bg-[#d4af37] hover:bg-[#e0be4b] text-[#080d0b] text-xs font-semibold cursor-pointer"
                >
                  Conferir Estes Jogos
                </button>
                <button
                  type="button"
                  onClick={() => onSetGeneratedGames([])}
                  className="p-2 rounded-lg bg-red-950/40 hover:bg-red-900/50 border border-red-800/40 text-red-300 cursor-pointer"
                  title="Limpar gerados"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {savedNotice && <div className="text-xs text-emerald-400 no-print">{savedNotice}</div>}

        {generatedGames.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Configure os critérios acima e clique em <strong>Gerar Combinações</strong>.
          </div>
        ) : (
          <div className="space-y-2.5">
            {generatedGames.map((g, idx) => (
              <div
                key={g.id}
                className="p-3.5 rounded-lg bg-[#09110e] border border-[#192720] flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-slate-400 w-10 tabular-nums">#{idx + 1}</span>
                  {g.dezenas.map((n) => (
                    <DezenaBall
                      key={n}
                      value={n}
                      variant={g.isNeverDrawn ? 'emerald' : 'gold'}
                      size="sm"
                    />
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-400 tabular-nums">
                  <span>Soma: <strong className="text-slate-200">{g.sum}</strong></span>
                  <span>·</span>
                  <span>{g.evens}P / {g.odds}Í</span>
                  <span>·</span>
                  <span className={g.isNeverDrawn ? 'text-emerald-400' : 'text-amber-300'}>
                    {g.isNeverDrawn ? 'Inédita no histórico' : 'Contém sorteio anterior'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section 7: Automatic Filter for User's Own Games */}
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-4 no-print">
        <div>
          <h3 className="font-display text-base font-semibold text-white">
            Filtro automático de combinações já sorteadas
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Cole seus jogos (um por linha, 6 a 20 dezenas) para excluir combinações que já saíram na história ou validar inéditas.
          </p>
        </div>

        <textarea
          rows={4}
          value={customFilterInput}
          onChange={(e) => setCustomFilterInput(e.target.value)}
          placeholder={'04, 05, 30, 33, 41, 52\n01 12 24 37 48 59'}
          className="w-full p-3 rounded-lg bg-[#080e0c] border border-[#1f3028] text-xs font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
        />

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={filterAction}
            onChange={(e) => setFilterAction(e.target.value as 'ONLY_NEVER_DRAWN' | 'EXCLUDE_DRAWN')}
            className="px-3 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-xs text-white"
          >
            <option value="ONLY_NEVER_DRAWN">Manter apenas combinações inéditas</option>
            <option value="EXCLUDE_DRAWN">Excluir combinações já sorteadas</option>
          </select>

          <button
            type="button"
            onClick={handleRunCustomFilter}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filtrar Lista</span>
          </button>
        </div>

        {filterOutput && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-lg bg-[#09110e] border border-emerald-800/40 space-y-2">
              <div className="text-xs font-semibold text-emerald-400">
                Aprovadas — Inéditas ({filterOutput.kept.length})
              </div>
              <div className="space-y-1 font-mono text-xs text-slate-200 max-h-40 overflow-y-auto">
                {filterOutput.kept.length === 0 ? (
                  <span className="text-slate-500">Nenhuma combinação inédita na lista.</span>
                ) : (
                  filterOutput.kept.map((item, i) => (
                    <div key={i}>{formatDezenasLine(item.dezenas, ', ')}</div>
                  ))
                )}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#09110e] border border-amber-800/40 space-y-2">
              <div className="text-xs font-semibold text-amber-300">
                Excluídas — Já sorteadas ({filterOutput.removed.length})
                {filterOutput.invalidCount > 0 && ` · Inválidas: ${filterOutput.invalidCount}`}
              </div>
              <div className="space-y-1 font-mono text-xs text-slate-400 max-h-40 overflow-y-auto">
                {filterOutput.removed.length === 0 ? (
                  <span className="text-slate-500">Nenhuma combinação repetida encontrada.</span>
                ) : (
                  filterOutput.removed.map((item, i) => (
                    <div key={i}>{formatDezenasLine(item.dezenas, ', ')}</div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
