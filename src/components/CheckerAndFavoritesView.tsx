import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Printer,
  SearchCheck,
  Trash2,
} from 'lucide-react';
import type { CheckedGameResult, FavoriteGame, MegaSenaDraw } from '../types/megasena';
import {
  buildGamesCsvContent,
  buildGamesExcelBuffer,
  buildGamesTxtContent,
  checkGamesAgainstDraws,
  formatDezenasLine,
  parseUserGamesInput,
} from '../lib/megasenaEngine';
import { DezenaBall } from './DezenaBall';

interface CheckerAndFavoritesViewProps {
  draws: MegaSenaDraw[];
  favorites: FavoriteGame[];
  prefilledGames: number[][] | null;
  onClearPrefilled: () => void;
  onDeleteFavorite: (favId: string) => Promise<void>;
}

export const CheckerAndFavoritesView: React.FC<CheckerAndFavoritesViewProps> = ({
  draws,
  favorites,
  prefilledGames,
  onClearPrefilled,
  onDeleteFavorite,
}) => {
  const validDraws = useMemo(
    () => draws.filter((d) => d.status === 'validado').sort((a, b) => b.concurso - a.concurso),
    [draws]
  );

  const [gamesText, setGamesText] = useState('');
  const [checkScope, setCheckScope] = useState<'SINGLE' | 'ALL'>('SINGLE');
  const [selectedConcurso, setSelectedConcurso] = useState<number>(validDraws[0]?.concurso ?? 0);
  const [invalidLines, setInvalidLines] = useState<Array<{ line: number; raw: string; reason: string }>>([]);
  const [results, setResults] = useState<CheckedGameResult[] | null>(null);

  useEffect(() => {
    if (validDraws.length > 0 && !validDraws.some((d) => d.concurso === selectedConcurso)) {
      setSelectedConcurso(validDraws[0].concurso);
    }
  }, [validDraws, selectedConcurso]);

  useEffect(() => {
    if (prefilledGames && prefilledGames.length > 0) {
      setGamesText(buildGamesTxtContent(prefilledGames));
      onClearPrefilled();
    }
  }, [prefilledGames, onClearPrefilled]);

  const handleRunCheck = () => {
    const parsed = parseUserGamesInput(gamesText);
    setInvalidLines(parsed.invalidLines);
    if (parsed.games.length === 0) {
      setResults(null);
      return;
    }

    const targets =
      checkScope === 'ALL'
        ? validDraws
        : validDraws.filter((d) => d.concurso === selectedConcurso);

    const checked = checkGamesAgainstDraws(parsed.games, targets);
    setResults(checked);
  };

  const totals = useMemo(() => {
    if (!results) return { quadras: 0, quinas: 0, senas: 0 };
    return results.reduce(
      (acc, r) => ({
        quadras: acc.quadras + r.quadras,
        quinas: acc.quinas + r.quinas,
        senas: acc.senas + r.senas,
      }),
      { quadras: 0, quinas: 0, senas: 0 }
    );
  }, [results]);

  const activeTargetDraw = useMemo(
    () => validDraws.find((d) => d.concurso === selectedConcurso) ?? null,
    [validDraws, selectedConcurso]
  );

  const handleDownloadFavorites = (type: 'txt' | 'csv' | 'xlsx') => {
    if (favorites.length === 0) return;
    const mat = favorites.map((f) => f.dezenas);
    if (type === 'txt') {
      const blob = new Blob([buildGamesTxtContent(mat)], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `favoritos_megasena.txt`;
      a.click();
      URL.revokeObjectURL(url);
    } else if (type === 'csv') {
      const blob = new Blob([buildGamesCsvContent(mat)], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `favoritos_megasena.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      const buf = buildGamesExcelBuffer(mat);
      const blob = new Blob([buf], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `favoritos_megasena.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="space-y-6">
      {/* Checker Input Panel */}
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-5 no-print">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-white">Conferidor profissional de jogos</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Insira um ou mais jogos (6 a 20 dezenas por linha) e confira contra um concurso específico ou todo o histórico.
            </p>
          </div>
          {favorites.length > 0 && (
            <button
              type="button"
              onClick={() => setGamesText(buildGamesTxtContent(favorites.map((f) => f.dezenas)))}
              className="px-3.5 py-2 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs text-emerald-300 cursor-pointer whitespace-nowrap"
            >
              Carregar Favoritos ({favorites.length})
            </button>
          )}
        </div>

        <textarea
          rows={5}
          value={gamesText}
          onChange={(e) => setGamesText(e.target.value)}
          placeholder={'04, 05, 30, 33, 41, 52\n02 14 27 39 45 58 60'}
          className="w-full p-3.5 rounded-lg bg-[#080e0c] border border-[#1f3028] text-xs font-mono text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
        />

        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Modo de conferência</label>
            <div className="flex p-1 rounded-lg bg-[#080e0c] border border-[#1a2821]">
              <button
                type="button"
                onClick={() => setCheckScope('SINGLE')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                  checkScope === 'SINGLE' ? 'bg-emerald-600 text-white' : 'text-slate-400'
                }`}
              >
                Concurso Específico
              </button>
              <button
                type="button"
                onClick={() => setCheckScope('ALL')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                  checkScope === 'ALL' ? 'bg-emerald-600 text-white' : 'text-slate-400'
                }`}
              >
                Todos os Concursos ({validDraws.length})
              </button>
            </div>
          </div>

          {checkScope === 'SINGLE' && (
            <div className="min-w-[240px]">
              <label className="block text-[11px] text-slate-400 mb-1">Selecionar concurso</label>
              <select
                value={selectedConcurso}
                onChange={(e) => setSelectedConcurso(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-xs font-mono text-white"
              >
                {validDraws.length === 0 ? (
                  <option value={0}>Nenhum concurso cadastrado</option>
                ) : (
                  validDraws.map((d) => (
                    <option key={d.concurso} value={d.concurso}>
                      Concurso #{d.concurso} · {d.data.split('-').reverse().join('/')} ({formatDezenasLine(d.dezenas, '-')})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          <button
            type="button"
            disabled={validDraws.length === 0}
            onClick={handleRunCheck}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#d4af37] hover:bg-[#e0be4b] text-[#080d0b] text-xs font-bold cursor-pointer disabled:opacity-40"
          >
            <SearchCheck className="w-4 h-4" />
            <span>Conferir Jogos</span>
          </button>
        </div>

        {invalidLines.length > 0 && (
          <div className="p-3 rounded-lg bg-red-950/30 border border-red-800/50 text-xs text-red-200 space-y-1">
            <div className="font-semibold">Linhas ignoradas por erro de validação:</div>
            {invalidLines.map((err) => (
              <div key={err.line} className="font-mono">
                Linha {err.line}: {err.reason}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Results Report */}
      {results && (
        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Relatório completo de conferência</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {checkScope === 'SINGLE' && activeTargetDraw
                  ? `Referência: Concurso #${activeTargetDraw.concurso} (${activeTargetDraw.data.split('-').reverse().join('/')})`
                  : `Referência: Todos os ${validDraws.length} concursos validados`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#14231c] border border-[#24392f] text-xs text-slate-200 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir Relatório</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg bg-[#09110e] border border-[#192720]">
              <div className="text-xs text-slate-400">Jogos conferidos</div>
              <div className="font-mono text-xl font-bold text-white mt-1 tabular-nums">{results.length}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#09110e] border border-[#192720]">
              <div className="text-xs text-slate-400">Quadras (4 acertos)</div>
              <div className="font-mono text-xl font-bold text-emerald-400 mt-1 tabular-nums">{totals.quadras}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#09110e] border border-[#192720]">
              <div className="text-xs text-slate-400">Quinas (5 acertos)</div>
              <div className="font-mono text-xl font-bold text-[#f3d675] mt-1 tabular-nums">{totals.quinas}</div>
            </div>
            <div className="p-3.5 rounded-lg bg-[#09110e] border border-[#192720]">
              <div className="text-xs text-slate-400">Senas (6 acertos)</div>
              <div className="font-mono text-xl font-bold text-[#d4af37] mt-1 tabular-nums">{totals.senas}</div>
            </div>
          </div>

          <div className="space-y-3">
            {results.map((res) => {
              const highlighted = new Set(
                checkScope === 'SINGLE' && activeTargetDraw
                  ? activeTargetDraw.dezenas
                  : res.matches[0]?.matchedNumbers ?? []
              );

              return (
                <div
                  key={res.gameIndex}
                  className="p-4 rounded-lg bg-[#09110e] border border-[#192720] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-slate-400 w-14">Jogo #{res.gameIndex}</span>
                      {res.gameDezenas.map((n) => (
                        <DezenaBall
                          key={n}
                          value={n}
                          variant={highlighted.has(n) ? 'gold' : 'neutral'}
                          size="sm"
                        />
                      ))}
                    </div>
                    <div className="font-mono text-xs tabular-nums">
                      Melhor marca:{' '}
                      <strong className={res.bestHits >= 4 ? 'text-[#f3d675]' : 'text-slate-200'}>
                        {res.bestHits} acerto(s)
                      </strong>
                    </div>
                  </div>

                  {res.matches.length > 0 && (
                    <div className="pt-2 border-t border-[#15221c] space-y-1 text-xs font-mono text-slate-300">
                      {res.matches.slice(0, 12).map((m) => (
                        <div key={m.concurso} className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            Concurso #{m.concurso} ({m.data.split('-').reverse().join('/')})
                          </span>
                          <span>
                            <strong className={m.hits >= 4 ? 'text-[#f3d675]' : 'text-slate-200'}>
                              {m.hits} acerto(s) {m.tier !== 'OUTRO' ? `— ${m.tier}` : ''}
                            </strong>{' '}
                            {m.matchedNumbers.length > 0 && `[${formatDezenasLine(m.matchedNumbers, ', ')}]`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Saved Favorites Section */}
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-4 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Jogos favoritos salvos ({favorites.length})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Armazenados de forma isolada e segura na sua conta.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={favorites.length === 0}
              onClick={() => handleDownloadFavorites('txt')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14231c] border border-[#24392f] text-xs text-slate-200 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>TXT</span>
            </button>
            <button
              type="button"
              disabled={favorites.length === 0}
              onClick={() => handleDownloadFavorites('csv')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14231c] border border-[#24392f] text-xs text-slate-200 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              disabled={favorites.length === 0}
              onClick={() => handleDownloadFavorites('xlsx')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14231c] border border-[#24392f] text-xs text-emerald-300 cursor-pointer disabled:opacity-40"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>
          </div>
        </div>

        {favorites.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            Nenhum jogo favorito salvo ainda. Salve jogos pelo Gerador Inteligente ou pelo módulo Combinações Inéditas.
          </div>
        ) : (
          <div className="space-y-2.5">
            {favorites.map((fav) => (
              <div
                key={fav.id}
                className="p-3.5 rounded-lg bg-[#09110e] border border-[#192720] flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="text-xs text-slate-300 flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <strong className="text-white">{fav.label}</strong>
                    <span className="text-slate-500">·</span>
                    <span className="font-mono text-slate-400">{fav.mode}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {fav.dezenas.map((n) => (
                      <DezenaBall key={n} value={n} variant="emerald" size="sm" />
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setGamesText(formatDezenasLine(fav.dezenas, ', '))}
                    className="px-3 py-1.5 rounded-md bg-[#14231c] border border-[#24392f] text-xs text-slate-200 cursor-pointer"
                  >
                    Conferir
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteFavorite(fav.id)}
                    className="p-1.5 rounded-md bg-red-950/40 border border-red-800/40 text-red-300 cursor-pointer"
                    title="Remover favorito"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
