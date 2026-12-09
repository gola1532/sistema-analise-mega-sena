import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  DatabaseAuditReport,
  DivergentDrawRecord,
  ImportLogEntry,
  InvalidDrawRecord,
  MegaSenaDraw,
} from '../types/megasena';
import {
  buildDrawsExcelBuffer,
  mergeAndValidateDraws,
  parseImportFileBuffer,
  runDatabaseAudit,
  validateDrawInput,
} from '../lib/megasenaEngine';
import { DezenaBall } from './DezenaBall';

interface ImportAndAuditViewProps {
  draws: MegaSenaDraw[];
  importLogs: ImportLogEntry[];
  auditReport: DatabaseAuditReport | null;
  onCommitDraws: (
    nextDraws: MegaSenaDraw[],
    logEntry: Omit<ImportLogEntry, 'id' | 'ownerId' | 'createdAt'>,
    audit: DatabaseAuditReport
  ) => Promise<void>;
  onSaveAudit: (audit: DatabaseAuditReport) => Promise<void>;
  onRequestResetAll: () => void;
}

export const ImportAndAuditView: React.FC<ImportAndAuditViewProps> = ({
  draws,
  importLogs,
  auditReport,
  onCommitDraws,
  onSaveAudit,
  onRequestResetAll,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [invalidRecords, setInvalidRecords] = useState<InvalidDrawRecord[]>([]);
  const [divergentRecords, setDivergentRecords] = useState<DivergentDrawRecord[]>([]);

  // Manual entry state
  const [manualConcurso, setManualConcurso] = useState('');
  const [manualData, setManualData] = useState('');
  const [manualDezenas, setManualDezenas] = useState(['', '', '', '', '', '']);

  // Single concurso query
  const [lookupConcurso, setLookupConcurso] = useState('');
  const [lookupResult, setLookupResult] = useState<MegaSenaDraw | null>(null);
  const [lookupNotFound, setLookupNotFound] = useState<string | null>(null);

  // Table search & pagination
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const filteredDraws = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const sorted = [...draws].sort((a, b) => b.concurso - a.concurso);
    if (!q) return sorted;
    return sorted.filter(
      (d) =>
        String(d.concurso).includes(q) ||
        d.data.includes(q) ||
        d.canonicalKey.includes(q) ||
        d.fonte.toLowerCase().includes(q)
    );
  }, [draws, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredDraws.length / pageSize));
  const pagedDraws = filteredDraws.slice((page - 1) * pageSize, page * pageSize);

  const applyMergeAndPersist = async (
    incomingRows: Array<{ concurso: unknown; data: unknown; dezenas: unknown[]; fonte?: string; rowNumber?: number }>,
    sourceLabel: string
  ) => {
    const mergeResult = mergeAndValidateDraws(draws, incomingRows, sourceLabel);
    setInvalidRecords(mergeResult.invalidRecords);
    setDivergentRecords(mergeResult.divergentRecords);

    const audit = runDatabaseAudit(
      mergeResult.mergedDraws,
      mergeResult.invalidCount,
      mergeResult.divergentCount
    );

    const summaryMsg = `${sourceLabel}: ${mergeResult.addedCount} adicionado(s), ${mergeResult.duplicateCount} duplicado(s), ${mergeResult.invalidCount} inválido(s), ${mergeResult.divergentCount} divergente(s).`;

    await onCommitDraws(
      mergeResult.mergedDraws,
      {
        source: sourceLabel,
        totalProcessed: incomingRows.length,
        addedCount: mergeResult.addedCount,
        duplicateCount: mergeResult.duplicateCount,
        invalidCount: mergeResult.invalidCount,
        divergentCount: mergeResult.divergentCount,
        message: summaryMsg,
      },
      audit
    );

    setStatusFeedback({
      type: mergeResult.invalidCount > 0 || mergeResult.divergentCount > 0 ? 'warn' : 'ok',
      text: summaryMsg,
    });
  };

  const handleSyncAllOfficial = async () => {
    setBusyMessage('Conectando à fonte oficial da Caixa e baixando histórico completo...');
    setStatusFeedback(null);
    try {
      const resp = await fetch('/api/caixa/all');
      const data = await resp.json();
      if (!resp.ok || !data.ok || !Array.isArray(data.draws)) {
        throw new Error(data.error || 'Falha na resposta da integração oficial.');
      }
      setBusyMessage(`Validando ${data.draws.length} concursos recebidos e gravando no banco...`);
      await applyMergeAndPersist(data.draws, data.source || 'Integração Oficial Caixa');
    } catch (err) {
      setStatusFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao sincronizar com a API oficial.',
      });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleUpdateNewDraws = async () => {
    setBusyMessage('Consultando último concurso oficial na Caixa...');
    setStatusFeedback(null);
    try {
      const latestResp = await fetch('/api/caixa/latest');
      const latestData = await latestResp.json();
      if (!latestResp.ok || !latestData.ok || !latestData.draw) {
        throw new Error(latestData.error || 'Não foi possível consultar o último concurso.');
      }

      const latestNum = Number(latestData.draw.concurso);
      const currentMax = draws.length > 0 ? Math.max(...draws.map((d) => d.concurso)) : 0;

      if (currentMax >= latestNum) {
        setStatusFeedback({
          type: 'ok',
          text: `Base já está atualizada até o concurso #${latestNum} (${latestData.draw.data.split('-').reverse().join('/')}).`,
        });
        setBusyMessage(null);
        return;
      }

      const startFrom = currentMax > 0 ? currentMax + 1 : Math.max(1, latestNum - 20);
      const collected: MegaSenaDraw[] = [];

      for (let cursor = startFrom; cursor <= latestNum; cursor += 50) {
        const to = Math.min(latestNum, cursor + 49);
        setBusyMessage(`Baixando concursos oficiais ${cursor} até ${to}...`);
        const rangeResp = await fetch(`/api/caixa/sync-range?from=${cursor}&to=${to}`);
        const rangeData = await rangeResp.json();
        if (rangeResp.ok && rangeData.ok && Array.isArray(rangeData.draws)) {
          collected.push(...rangeData.draws);
        }
      }

      if (collected.length === 0) {
        collected.push(latestData.draw);
      }

      await applyMergeAndPersist(collected, 'Atualização Automática Caixa');
    } catch (err) {
      setStatusFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao atualizar novos concursos.',
      });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyMessage(`Lendo e validando arquivo "${file.name}"...`);
    setStatusFeedback(null);
    try {
      const buffer = await file.arrayBuffer();
      const rows = parseImportFileBuffer(file.name, buffer);
      if (rows.length === 0) {
        throw new Error('Nenhuma linha compatível encontrada no arquivo. Verifique o formato CSV, Excel ou TXT.');
      }
      await applyMergeAndPersist(rows, `Arquivo: ${file.name}`);
    } catch (err) {
      setStatusFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Falha ao processar arquivo.',
      });
    } finally {
      setBusyMessage(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusFeedback(null);
    const check = validateDrawInput({
      concurso: manualConcurso,
      data: manualData,
      dezenas: manualDezenas,
      fonte: 'Cadastro Manual',
    });

    if (!check.valid || !check.draw) {
      setStatusFeedback({
        type: 'err',
        text: check.reason || 'Resultado inválido. Confira número, data e 6 dezenas distintas de 01 a 60.',
      });
      return;
    }

    setBusyMessage('Salvando concurso validado...');
    try {
      await applyMergeAndPersist([check.draw], 'Cadastro Manual');
      setManualConcurso('');
      setManualData('');
      setManualDezenas(['', '', '', '', '', '']);
    } finally {
      setBusyMessage(null);
    }
  };

  const handleLookupConcurso = async (fetchOnline: boolean) => {
    setLookupResult(null);
    setLookupNotFound(null);
    const num = Number(lookupConcurso.trim());
    if (!Number.isInteger(num) || num < 1) {
      setLookupNotFound('Informe um número de concurso válido.');
      return;
    }

    if (!fetchOnline) {
      const found = draws.find((d) => d.concurso === num);
      if (found) {
        setLookupResult(found);
      } else {
        setLookupNotFound(`Concurso #${num} não consta no banco local. Você pode consultá-lo na API da Caixa.`);
      }
      return;
    }

    setBusyMessage(`Consultando concurso #${num} na fonte oficial da Caixa...`);
    try {
      const resp = await fetch(`/api/caixa/concurso/${num}`);
      const data = await resp.json();
      if (!resp.ok || !data.ok || !data.draw) {
        throw new Error(data.error || `Concurso #${num} não localizado na Caixa.`);
      }
      setLookupResult(data.draw);
    } catch (err) {
      setLookupNotFound(err instanceof Error ? err.message : 'Erro na consulta online.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleRunFullAudit = async () => {
    setBusyMessage('Executando auditoria completa de integridade...');
    try {
      const report = runDatabaseAudit(draws, invalidRecords.length, divergentRecords.length);
      await onSaveAudit(report);
      setStatusFeedback({
        type: report.status === 'INTEGRO' ? 'ok' : report.status === 'ALERTA' ? 'warn' : 'err',
        text: `Auditoria concluída: ${report.validDraws} concursos válidos, ${report.errorCount} erro(s), ${report.duplicateCount} duplicidade(s), ${report.missingConcursos.length} lacuna(s) sequencial(is).`,
      });
    } finally {
      setBusyMessage(null);
    }
  };

  const handleDownloadBackupJson = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), draws }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup_megasena_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadDrawsExcel = () => {
    const buf = buildDrawsExcelBuffer(draws);
    const blob = new Blob([buf], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `historico_megasena_${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackupJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusyMessage('Restaurando e validando backup JSON...');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed?.draws;
      if (!Array.isArray(list)) {
        throw new Error('Arquivo de backup inválido.');
      }
      await applyMergeAndPersist(list, `Backup: ${file.name}`);
    } catch (err) {
      setStatusFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao restaurar backup JSON.',
      });
    } finally {
      setBusyMessage(null);
      if (backupInputRef.current) backupInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Status Banner */}
      {(busyMessage || statusFeedback) && (
        <div
          className={`rounded-xl p-4 border text-sm flex items-start gap-3 ${
            busyMessage
              ? 'bg-[#0f1c16] border-emerald-700/60 text-emerald-200'
              : statusFeedback?.type === 'err'
              ? 'bg-red-950/40 border-red-800/60 text-red-200'
              : statusFeedback?.type === 'warn'
              ? 'bg-amber-950/40 border-amber-700/60 text-amber-200'
              : 'bg-emerald-950/40 border-emerald-700/60 text-emerald-200'
          }`}
        >
          {busyMessage ? (
            <RefreshCw className="w-4 h-4 animate-spin shrink-0 mt-0.5 text-emerald-400" />
          ) : statusFeedback?.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          )}
          <span>{busyMessage || statusFeedback?.text}</span>
        </div>
      )}

      {/* Top Row: Official Caixa Sync + File Upload */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Integração oficial Caixa Econômica Federal
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Importe todo o histórico oficial ou sincronize apenas os concursos mais recentes com validação automática.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={!!busyMessage}
              onClick={handleSyncAllOfficial}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Importar Histórico Completo</span>
            </button>

            <button
              type="button"
              disabled={!!busyMessage}
              onClick={handleUpdateNewDraws}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#d4af37] hover:bg-[#e0be4b] text-[#080d0b] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>Atualizar Novos Concursos</span>
            </button>
          </div>

          {/* Lookup by Concurso */}
          <div className="pt-4 border-t border-[#18251f] space-y-3">
            <label className="block text-xs font-medium text-slate-300">
              Consultar concurso por número
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="number"
                min={1}
                value={lookupConcurso}
                onChange={(e) => setLookupConcurso(e.target.value)}
                placeholder="Ex.: 2800"
                className="w-36 px-3 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-sm font-mono text-white focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => handleLookupConcurso(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs font-medium text-slate-200 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Buscar no Banco</span>
              </button>
              <button
                type="button"
                disabled={!!busyMessage}
                onClick={() => handleLookupConcurso(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs font-medium text-emerald-300 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Consultar na Caixa</span>
              </button>
            </div>

            {lookupResult && (
              <div className="p-3 rounded-lg bg-[#09110e] border border-[#1f3028] flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs text-slate-300 font-mono">
                    Concurso #{lookupResult.concurso} · {lookupResult.data.split('-').reverse().join('/')} ·{' '}
                    <span className="text-emerald-400">{lookupResult.fonte}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {lookupResult.dezenas.map((d) => (
                      <DezenaBall key={d} value={d} variant="gold" size="sm" />
                    ))}
                  </div>
                </div>
                {!draws.some((x) => x.concurso === lookupResult.concurso) && (
                  <button
                    type="button"
                    onClick={() => applyMergeAndPersist([lookupResult], lookupResult.fonte)}
                    className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
                  >
                    Salvar no Banco
                  </button>
                )}
              </div>
            )}

            {lookupNotFound && <p className="text-xs text-amber-300">{lookupNotFound}</p>}
          </div>
        </div>

        {/* File Import + Manual Entry */}
        <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-5">
          <div className="space-y-2">
            <h2 className="font-display text-base font-semibold text-white">
              Importar arquivos CSV, Excel e TXT
            </h2>
            <p className="text-xs text-slate-400">
              Aceita planilhas oficiais da Caixa (<span className="font-mono">.xlsx</span>, <span className="font-mono">.xls</span>),
              <span className="font-mono"> .csv</span> ou <span className="font-mono">.txt</span> com colunas Concurso, Data e 6 dezenas (01–60).
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,.xlsx,.xls"
                onChange={handleFileImport}
                className="hidden"
              />
              <button
                type="button"
                disabled={!!busyMessage}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#15241d] hover:bg-[#1c3027] border border-emerald-700/50 text-sm font-medium text-emerald-200 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                <span>Selecionar CSV / Excel / TXT</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleManualSubmit} className="pt-4 border-t border-[#18251f] space-y-3">
            <div className="text-xs font-semibold text-slate-200">Cadastro manual de concurso</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Nº do Concurso</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={manualConcurso}
                  onChange={(e) => setManualConcurso(e.target.value)}
                  placeholder="2810"
                  className="w-full px-3 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-sm font-mono text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Data do Sorteio</label>
                <input
                  type="date"
                  required
                  value={manualData}
                  onChange={(e) => setManualData(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-sm font-mono text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                6 Dezenas distintas (01 a 60)
              </label>
              <div className="grid grid-cols-6 gap-2">
                {manualDezenas.map((val, idx) => (
                  <input
                    key={idx}
                    type="number"
                    min={1}
                    max={60}
                    required
                    value={val}
                    onChange={(e) => {
                      const next = [...manualDezenas];
                      next[idx] = e.target.value;
                      setManualDezenas(next);
                    }}
                    placeholder={`D${idx + 1}`}
                    className="w-full px-2 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-center text-sm font-mono text-white focus:outline-none focus:border-emerald-500"
                  />
                ))}
              </div>
            </div>
            <button
              type="submit"
              disabled={!!busyMessage}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Validar e Cadastrar Concurso</span>
            </button>
          </form>
        </div>
      </div>

      {/* Integrity & Database Verification Section */}
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Conferência, Auditoria e Backup do Banco de Dados
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Nenhum resultado incompleto, repetido ou fora do intervalo 01–60 entra nos cálculos estatísticos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleRunFullAudit}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#d4af37] hover:bg-[#e0be4b] text-[#080d0b] text-xs font-bold tracking-wide cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>VERIFICAR BANCO DE DADOS</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadDrawsExcel}
              disabled={draws.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs text-slate-200 cursor-pointer disabled:opacity-40"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Exportar Excel</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadBackupJson}
              disabled={draws.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs text-slate-200 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Backup JSON</span>
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json"
              onChange={handleRestoreBackupJson}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#14231c] hover:bg-[#1a2e25] border border-[#24392f] text-xs text-slate-200 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Restaurar Backup</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setInvalidRecords([]);
                setDivergentRecords([]);
                onRequestResetAll();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg bg-red-950/40 hover:bg-red-900/50 border border-red-800/50 text-xs font-medium text-red-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Zerar Tudo</span>
            </button>
          </div>
        </div>

        {/* Audit Summary Strip */}
        {auditReport && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 rounded-lg bg-[#09110e] border border-[#1a2821] text-xs">
            <div>
              <div className="text-slate-400">Status Geral</div>
              <div
                className={`font-mono font-bold mt-1 ${
                  auditReport.status === 'INTEGRO'
                    ? 'text-emerald-400'
                    : auditReport.status === 'ALERTA'
                    ? 'text-amber-400'
                    : 'text-red-400'
                }`}
              >
                {auditReport.status}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Concursos Válidos</div>
              <div className="font-mono font-semibold text-white mt-1 tabular-nums">{auditReport.validDraws}</div>
            </div>
            <div>
              <div className="text-slate-400">Erros Bloqueados</div>
              <div className="font-mono font-semibold text-white mt-1 tabular-nums">{auditReport.errorCount}</div>
            </div>
            <div>
              <div className="text-slate-400">Duplicidades</div>
              <div className="font-mono font-semibold text-white mt-1 tabular-nums">{auditReport.duplicateCount}</div>
            </div>
            <div>
              <div className="text-slate-400">Lacunas na Sequência</div>
              <div className="font-mono font-semibold text-white mt-1 tabular-nums">
                {auditReport.missingConcursos.length}
              </div>
            </div>
          </div>
        )}

        {auditReport && auditReport.issues.length > 0 && (
          <div className="p-3.5 rounded-lg bg-amber-950/30 border border-amber-800/50 text-xs text-amber-200 space-y-1">
            {auditReport.issues.map((issue, idx) => (
              <div key={idx}>• {issue}</div>
            ))}
          </div>
        )}

        {/* Blocked Invalid & Divergent Records */}
        {(invalidRecords.length > 0 || divergentRecords.length > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {invalidRecords.length > 0 && (
              <div className="p-4 rounded-lg bg-red-950/20 border border-red-900/50 space-y-2">
                <div className="text-xs font-semibold text-red-300">
                  Registros inválidos rejeitados ({invalidRecords.length})
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs font-mono text-red-200/90">
                  {invalidRecords.slice(0, 30).map((rec, i) => (
                    <div key={i} className="border-b border-red-900/30 pb-1">
                      Linha {rec.rowNumber} (Conc. {rec.concursoRaw}): {rec.reason}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {divergentRecords.length > 0 && (
              <div className="p-4 rounded-lg bg-amber-950/20 border border-amber-900/50 space-y-2">
                <div className="text-xs font-semibold text-amber-300">
                  Resultados divergentes detectados ({divergentRecords.length})
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs font-mono text-amber-200/90">
                  {divergentRecords.slice(0, 30).map((rec, i) => (
                    <div key={i} className="border-b border-amber-900/30 pb-1">
                      Concurso #{rec.concurso}: Banco [{rec.existingDezenas.join(', ')}] vs Recebido [{rec.incomingDezenas.join(', ')}]
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Validated Draws Table */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-sm font-medium text-white">
              Concursos validados ({filteredDraws.length.toLocaleString('pt-BR')})
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="Filtrar concurso, data ou dezena..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#080e0c] border border-[#1f3028] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-[#1a2821] rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#09110e] text-slate-400 border-b border-[#1a2821]">
                  <th className="py-2.5 px-3 font-medium">Concurso</th>
                  <th className="py-2.5 px-3 font-medium">Data</th>
                  <th className="py-2.5 px-3 font-medium">Dezenas Sorteadas</th>
                  <th className="py-2.5 px-3 font-medium">Fonte</th>
                  <th className="py-2.5 px-3 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#15221c]">
                {pagedDraws.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Nenhum concurso validado para exibir.
                    </td>
                  </tr>
                ) : (
                  pagedDraws.map((d) => (
                    <tr key={d.concurso} className="hover:bg-[#111c17]">
                      <td className="py-2.5 px-3 font-mono font-semibold text-white tabular-nums">
                        #{d.concurso}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-300 tabular-nums">
                        {d.data.split('-').reverse().join('/')}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {d.dezenas.map((n) => (
                            <DezenaBall key={n} value={n} variant="emerald" size="sm" />
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-400 max-w-[220px] truncate">{d.fonte}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-400">Validado</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
              <span>
                Página <strong className="text-white font-mono">{page}</strong> de{' '}
                <strong className="text-white font-mono">{totalPages}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-md bg-[#121e19] border border-[#1f3028] text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-md bg-[#121e19] border border-[#1f3028] text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Próxima
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Import History Log */}
      <div className="bg-[#0d1612] border border-[#1c2b24] rounded-xl p-6 space-y-3">
        <h3 className="font-display text-sm font-semibold text-white">Histórico de importações e logs</h3>
        {importLogs.length === 0 ? (
          <p className="text-xs text-slate-500">Nenhuma importação registrada ainda.</p>
        ) : (
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {importLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-[#09110e] border border-[#192720] text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-medium text-slate-200">{log.source}</div>
                  <div className="text-slate-400">{log.message}</div>
                </div>
                <div className="font-mono text-slate-400 shrink-0 tabular-nums">
                  {new Date(log.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
