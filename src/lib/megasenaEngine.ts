import * as XLSX from 'xlsx';
import type {
  CheckedGameResult,
  CombinationLookupResult,
  DatabaseAuditReport,
  DivergentDrawRecord,
  FrequentCombinationItem,
  GeneratedGame,
  GeneratorConfig,
  InvalidDrawRecord,
  MegaSenaDraw,
  MegaSenaStatistics,
  MergeDrawsResult,
  NumberFrequencyStat,
} from '../types/megasena';

export const TOTAL_POSSIBLE_COMBINATIONS = 50_063_860;

// Precompute Pascal triangle up to n=60, k=6 for O(1) exact combinatorics
const COMB_TABLE: number[][] = Array.from({ length: 62 }, () => Array(8).fill(0));
for (let n = 0; n <= 61; n++) {
  COMB_TABLE[n][0] = 1;
  for (let k = 1; k <= Math.min(n, 7); k++) {
    COMB_TABLE[n][k] = COMB_TABLE[n - 1][k - 1] + COMB_TABLE[n - 1][k];
  }
}

export function comb(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (n <= 61 && k <= 7) return COMB_TABLE[n][k];
  let res = 1;
  for (let i = 1; i <= k; i++) {
    res = Math.round((res * (n - k + i)) / i);
  }
  return res;
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatCanonicalKey(dezenas: number[]): string {
  return [...dezenas].sort((a, b) => a - b).map(pad2).join('-');
}

export function formatDezenasLine(dezenas: number[], separator = ', '): string {
  return [...dezenas].sort((a, b) => a - b).map(pad2).join(separator);
}

/**
 * Exact bijection between any 6 distinct sorted integers in [1..60]
 * and an integer rank in [0 .. 50,063,859] using the combinatorial number system.
 */
export function getCombinatorialRank(dezenas: number[]): number {
  const sorted = validateSixDezenas(dezenas);
  if (!sorted.valid) {
    throw new Error(sorted.reason || 'Combinação inválida');
  }
  const nums = sorted.dezenas;
  let rank = 0;
  for (let i = 0; i < 6; i++) {
    const x = nums[i] - 1; // 0..59
    rank += comb(x, i + 1);
  }
  return rank;
}

export function unrankCombination(rank: number): number[] {
  if (!Number.isInteger(rank) || rank < 0 || rank >= TOTAL_POSSIBLE_COMBINATIONS) {
    throw new Error(`Índice combinatório fora do intervalo [0, ${TOTAL_POSSIBLE_COMBINATIONS - 1}]`);
  }
  let rem = rank;
  const result = new Array<number>(6);
  let upperBound = 59;
  for (let k = 6; k >= 1; k--) {
    let x = upperBound;
    while (x >= k - 1 && comb(x, k) > rem) {
      x--;
    }
    result[k - 1] = x + 1;
    rem -= comb(x, k);
    upperBound = x - 1;
  }
  return result;
}

export function validateSixDezenas(raw: unknown[]): { valid: boolean; dezenas: number[]; reason?: string } {
  if (!Array.isArray(raw) || raw.length !== 6) {
    return { valid: false, dezenas: [], reason: `Quantidade de dezenas inválida (${Array.isArray(raw) ? raw.length : 0}/6)` };
  }
  const parsed: number[] = [];
  const seen = new Set<number>();
  for (const item of raw) {
    const num = typeof item === 'number' ? item : Number(String(item).trim());
    if (!Number.isInteger(num)) {
      return { valid: false, dezenas: [], reason: `Dezena não inteira detectada: "${String(item)}"` };
    }
    if (num < 1 || num > 60) {
      return { valid: false, dezenas: [], reason: `Dezena fora do intervalo 01–60: ${num}` };
    }
    if (seen.has(num)) {
      return { valid: false, dezenas: [], reason: `Dezena repetida detectada: ${pad2(num)}` };
    }
    seen.add(num);
    parsed.push(num);
  }
  parsed.sort((a, b) => a - b);
  return { valid: true, dezenas: parsed };
}

export function normalizeDateString(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 90000) {
    // Excel serial date
    const utcDays = Math.floor(raw - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const str = String(raw).trim();
  if (!str) return null;

  // YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const year = Number(y);
    const month = Number(m);
    const day = Number(d);
    if (isValidCalendarDate(year, month, day)) {
      return `${y}-${pad2(month)}-${pad2(day)}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const brMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (brMatch) {
    const [, d, m, y] = brMatch;
    const year = Number(y);
    const month = Number(m);
    const day = Number(d);
    if (isValidCalendarDate(year, month, day)) {
      return `${y}-${pad2(month)}-${pad2(day)}`;
    }
  }

  return null;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1996 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

export function validateDrawInput(input: {
  concurso: unknown;
  data: unknown;
  dezenas: unknown[];
  fonte?: string;
}): { valid: boolean; draw?: MegaSenaDraw; reason?: string } {
  const concursoNum = typeof input.concurso === 'number' ? input.concurso : Number(String(input.concurso).trim());
  if (!Number.isInteger(concursoNum) || concursoNum < 1 || concursoNum > 999999) {
    return { valid: false, reason: `Número de concurso inválido: "${String(input.concurso)}"` };
  }

  const normalizedDate = normalizeDateString(input.data);
  if (!normalizedDate) {
    return { valid: false, reason: `Data do sorteio inválida: "${String(input.data)}"` };
  }

  const dezenasCheck = validateSixDezenas(input.dezenas);
  if (!dezenasCheck.valid) {
    return { valid: false, reason: dezenasCheck.reason };
  }

  const canonicalKey = formatCanonicalKey(dezenasCheck.dezenas);
  return {
    valid: true,
    draw: {
      concurso: concursoNum,
      data: normalizedDate,
      dezenas: dezenasCheck.dezenas,
      fonte: (input.fonte || 'Cadastro Manual').trim().slice(0, 120),
      status: 'validado',
      canonicalKey,
    },
  };
}

export function mergeAndValidateDraws(
  existingDraws: MegaSenaDraw[],
  incomingRows: Array<{ concurso: unknown; data: unknown; dezenas: unknown[]; fonte?: string; rowNumber?: number }>,
  defaultSource = 'Importação'
): MergeDrawsResult {
  const byConcurso = new Map<number, MegaSenaDraw>();
  for (const d of existingDraws) {
    const check = validateDrawInput({ concurso: d.concurso, data: d.data, dezenas: d.dezenas, fonte: d.fonte });
    if (check.valid && check.draw) {
      byConcurso.set(check.draw.concurso, check.draw);
    }
  }

  let addedCount = 0;
  let duplicateCount = 0;
  let invalidCount = 0;
  let divergentCount = 0;
  const invalidRecords: InvalidDrawRecord[] = [];
  const divergentRecords: DivergentDrawRecord[] = [];
  const nowIso = new Date().toISOString();

  incomingRows.forEach((row, idx) => {
    const source = row.fonte || defaultSource;
    const validation = validateDrawInput({
      concurso: row.concurso,
      data: row.data,
      dezenas: row.dezenas,
      fonte: source,
    });

    if (!validation.valid || !validation.draw) {
      invalidCount++;
      invalidRecords.push({
        rowNumber: row.rowNumber ?? idx + 1,
        concursoRaw: String(row.concurso ?? ''),
        dataRaw: String(row.data ?? ''),
        dezenasRaw: Array.isArray(row.dezenas) ? row.dezenas.join(', ') : String(row.dezenas ?? ''),
        reason: validation.reason || 'Registro incompleto ou inválido',
        source,
        timestamp: nowIso,
      });
      return;
    }

    const candidate = validation.draw;
    const existing = byConcurso.get(candidate.concurso);
    if (existing) {
      if (existing.canonicalKey === candidate.canonicalKey) {
        duplicateCount++;
      } else {
        divergentCount++;
        divergentRecords.push({
          concurso: candidate.concurso,
          existingDezenas: existing.dezenas,
          incomingDezenas: candidate.dezenas,
          existingFonte: existing.fonte,
          incomingFonte: candidate.fonte,
          existingData: existing.data,
          incomingData: candidate.data,
        });
      }
      return;
    }

    byConcurso.set(candidate.concurso, candidate);
    addedCount++;
  });

  const mergedDraws = Array.from(byConcurso.values()).sort((a, b) => a.concurso - b.concurso);
  return {
    mergedDraws,
    addedCount,
    duplicateCount,
    invalidCount,
    divergentCount,
    invalidRecords,
    divergentRecords,
  };
}

/**
 * Parses CSV, TXT, or Excel (.xlsx/.xls) buffer into raw draw rows for strict validation.
 */
export function parseImportFileBuffer(
  fileName: string,
  buffer: ArrayBuffer | Uint8Array
): Array<{ concurso: unknown; data: unknown; dezenas: unknown[]; rowNumber: number }> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const workbook = XLSX.read(bytes, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) return [];
    const sheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    return extractRowsFromMatrix(rows);
  }

  const decoder = new TextDecoder('utf-8');
  const text = decoder.decode(bytes);
  return parseDelimitedTextDraws(text);
}

export function parseDelimitedTextDraws(text: string): Array<{ concurso: unknown; data: unknown; dezenas: unknown[]; rowNumber: number }> {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const matrix: unknown[][] = lines.map((line) => {
    // Support semicolon, tab, comma, or pipe delimiters
    if (line.includes(';')) return line.split(';').map((c) => c.trim());
    if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
    if (line.includes('|')) return line.split('|').map((c) => c.trim());
    if (line.includes(',')) return line.split(',').map((c) => c.trim());
    return line.split(/\s+/).map((c) => c.trim());
  });

  return extractRowsFromMatrix(matrix);
}

function extractRowsFromMatrix(matrix: unknown[][]): Array<{ concurso: unknown; data: unknown; dezenas: unknown[]; rowNumber: number }> {
  if (matrix.length === 0) return [];

  let headerRowIdx = -1;
  let colMap: { concurso: number; data: number; dezenas: number[] } | null = null;

  for (let i = 0; i < Math.min(matrix.length, 15); i++) {
    const row = matrix[i].map((c) => String(c ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim());
    const concursoIdx = row.findIndex((h) => h.includes('concurso') || h === 'conc' || h === 'numero');
    const dataIdx = row.findIndex((h) => h.includes('data'));
    const bolaIndices: number[] = [];
    row.forEach((h, idx) => {
      if (
        /^bola\s*[1-6]$/.test(h) ||
        /^dezena\s*[1-6]$/.test(h) ||
        /^d[1-6]$/.test(h) ||
        /^[1-6]ª?\s*dezena$/.test(h)
      ) {
        bolaIndices.push(idx);
      }
    });

    if (concursoIdx !== -1 && bolaIndices.length === 6) {
      headerRowIdx = i;
      colMap = {
        concurso: concursoIdx,
        data: dataIdx !== -1 ? dataIdx : concursoIdx + 1,
        dezenas: bolaIndices,
      };
      break;
    }
    if (concursoIdx !== -1 && dataIdx !== -1 && row.length >= 8) {
      headerRowIdx = i;
      const start = Math.max(concursoIdx, dataIdx) + 1;
      colMap = {
        concurso: concursoIdx,
        data: dataIdx,
        dezenas: [start, start + 1, start + 2, start + 3, start + 4, start + 5],
      };
      break;
    }
  }

  const results: Array<{ concurso: unknown; data: unknown; dezenas: unknown[]; rowNumber: number }> = [];
  const startIdx = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;

  for (let r = startIdx; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row || row.every((c) => String(c ?? '').trim() === '')) continue;

    if (colMap) {
      const concurso = row[colMap.concurso];
      const data = row[colMap.data];
      const dezenas = colMap.dezenas.map((idx) => row[idx]).filter((v) => v !== undefined && String(v).trim() !== '');
      results.push({ concurso, data, dezenas, rowNumber: r + 1 });
    } else {
      // Headerless line: either [concurso, data, n1, n2, n3, n4, n5, n6] or [concurso, data, "04 12 23 35 47 58"]
      const firstCell = String(row[0] ?? '').trim();
      if (/^concurso/i.test(firstCell)) continue;
      if (row.length >= 8) {
        results.push({
          concurso: row[0],
          data: row[1],
          dezenas: row.slice(2, 8),
          rowNumber: r + 1,
        });
      } else if (row.length === 3) {
        const splitNums = String(row[2] ?? '')
          .trim()
          .split(/[\s,\-]+/)
          .filter(Boolean);
        results.push({
          concurso: row[0],
          data: row[1],
          dezenas: splitNums,
          rowNumber: r + 1,
        });
      } else {
        results.push({
          concurso: row[0] ?? '',
          data: row[1] ?? '',
          dezenas: row.slice(2),
          rowNumber: r + 1,
        });
      }
    }
  }

  return results;
}

export function runDatabaseAudit(draws: MegaSenaDraw[], extraInvalidCount = 0, extraDivergentCount = 0): DatabaseAuditReport {
  const seenConcursos = new Set<number>();
  let duplicateCount = 0;
  let errorCount = extraInvalidCount;
  let validDraws = 0;
  const issues: string[] = [];

  for (const d of draws) {
    const check = validateDrawInput({ concurso: d.concurso, data: d.data, dezenas: d.dezenas, fonte: d.fonte });
    if (!check.valid) {
      errorCount++;
      issues.push(`Concurso ${d.concurso}: ${check.reason}`);
      continue;
    }
    if (seenConcursos.has(d.concurso)) {
      duplicateCount++;
      issues.push(`Concurso duplicado no banco: #${d.concurso}`);
      continue;
    }
    seenConcursos.add(d.concurso);
    validDraws++;
  }

  const sortedNums = Array.from(seenConcursos).sort((a, b) => a - b);
  const minConcurso = sortedNums[0] ?? 0;
  const maxConcurso = sortedNums[sortedNums.length - 1] ?? 0;
  const missingConcursos: number[] = [];

  if (sortedNums.length > 0) {
    for (let c = minConcurso; c <= maxConcurso; c++) {
      if (!seenConcursos.has(c)) {
        missingConcursos.push(c);
      }
    }
  }

  if (missingConcursos.length > 0) {
    const preview = missingConcursos.slice(0, 12).join(', ');
    issues.push(
      `Existem ${missingConcursos.length} concurso(s) ausente(s) na sequência (${minConcurso}–${maxConcurso}): ${preview}${missingConcursos.length > 12 ? '...' : ''}`
    );
  }
  if (extraInvalidCount > 0) {
    issues.push(`${extraInvalidCount} registro(s) inválido(s) foram bloqueados na importação e isolados das análises.`);
  }
  if (extraDivergentCount > 0) {
    issues.push(`${extraDivergentCount} divergência(s) detectada(s) entre fontes para o mesmo número de concurso.`);
  }

  let status: 'INTEGRO' | 'ALERTA' | 'ERRO' = 'INTEGRO';
  if (errorCount > 0 || duplicateCount > 0 || extraDivergentCount > 0) {
    status = 'ERRO';
  } else if (missingConcursos.length > 0 || validDraws === 0) {
    status = 'ALERTA';
  }

  return {
    totalDraws: draws.length,
    validDraws,
    errorCount,
    duplicateCount,
    divergentCount: extraDivergentCount,
    missingConcursos,
    minConcurso,
    maxConcurso,
    status,
    issues,
    auditedAt: new Date().toISOString(),
  };
}

export interface HistoricalIndex {
  rankSet: Set<number>;
  keyMap: Map<string, MegaSenaDraw[]>;
  drawMasks: Array<{ concurso: number; mask: bigint }>;
  distinctCount: number;
  neverDrawnCount: number;
  drawnPercentage: number;
  neverDrawnPercentage: number;
}

export function buildBitMask(dezenas: number[]): bigint {
  let mask = 0n;
  for (const d of dezenas) {
    mask |= 1n << BigInt(d - 1);
  }
  return mask;
}

export function buildHistoricalIndex(draws: MegaSenaDraw[]): HistoricalIndex {
  const rankSet = new Set<number>();
  const keyMap = new Map<string, MegaSenaDraw[]>();
  const drawMasks: Array<{ concurso: number; mask: bigint }> = [];

  for (const d of draws) {
    if (d.status !== 'validado') continue;
    const rank = getCombinatorialRank(d.dezenas);
    rankSet.add(rank);
    const list = keyMap.get(d.canonicalKey) ?? [];
    list.push(d);
    keyMap.set(d.canonicalKey, list);
    drawMasks.push({ concurso: d.concurso, mask: buildBitMask(d.dezenas) });
  }

  const distinctCount = rankSet.size;
  const neverDrawnCount = TOTAL_POSSIBLE_COMBINATIONS - distinctCount;
  const drawnPercentage = (distinctCount / TOTAL_POSSIBLE_COMBINATIONS) * 100;
  const neverDrawnPercentage = (neverDrawnCount / TOTAL_POSSIBLE_COMBINATIONS) * 100;

  return {
    rankSet,
    keyMap,
    drawMasks,
    distinctCount,
    neverDrawnCount,
    drawnPercentage,
    neverDrawnPercentage,
  };
}

export function checkCombinationStatus(dezenas: number[], index: HistoricalIndex): CombinationLookupResult {
  const check = validateSixDezenas(dezenas);
  if (!check.valid) {
    throw new Error(check.reason || 'Informe exatamente 6 dezenas distintas entre 01 e 60.');
  }
  const canonicalKey = formatCanonicalKey(check.dezenas);
  const rankIndex = getCombinatorialRank(check.dezenas);
  const matches = (index.keyMap.get(canonicalKey) ?? []).map((d) => ({
    concurso: d.concurso,
    data: d.data,
    fonte: d.fonte,
  }));

  return {
    dezenas: check.dezenas,
    canonicalKey,
    rankIndex,
    alreadyDrawn: matches.length > 0,
    matches,
    totalNeverDrawn: index.neverDrawnCount,
    totalPossible: TOTAL_POSSIBLE_COMBINATIONS,
  };
}

export function browseNeverDrawnPage(
  index: HistoricalIndex,
  startRank: number,
  pageSize = 24
): Array<{ rankIndex: number; dezenas: number[]; canonicalKey: string }> {
  const safeStart = Math.max(0, Math.min(TOTAL_POSSIBLE_COMBINATIONS - 1, Math.floor(startRank)));
  const items: Array<{ rankIndex: number; dezenas: number[]; canonicalKey: string }> = [];
  let cursor = safeStart;
  let guard = 0;

  while (items.length < pageSize && cursor < TOTAL_POSSIBLE_COMBINATIONS && guard < pageSize * 10) {
    guard++;
    if (!index.rankSet.has(cursor)) {
      const dezenas = unrankCombination(cursor);
      items.push({
        rankIndex: cursor,
        dezenas,
        canonicalKey: formatCanonicalKey(dezenas),
      });
    }
    cursor++;
  }
  return items;
}

export function computeStatistics(draws: MegaSenaDraw[]): MegaSenaStatistics {
  const valid = draws.filter((d) => d.status === 'validado').sort((a, b) => a.concurso - b.concurso);
  const totalConcursos = valid.length;

  const counts = new Array(61).fill(0);
  const c10 = new Array(61).fill(0);
  const c20 = new Array(61).fill(0);
  const c50 = new Array(61).fill(0);
  const c100 = new Array(61).fill(0);
  const lastSeenIdx = new Array(61).fill(-1);

  const parityMap = new Map<number, number>();
  const rangeCounts = [0, 0, 0, 0, 0, 0];
  let totalLowNums = 0;
  let totalHighNums = 0;
  const lowHighPatterns = new Map<string, number>();
  const sums: number[] = [];
  const repeatDistMap = new Map<number, number>();
  let repeatTotalSum = 0;

  valid.forEach((draw, idx) => {
    const distFromEnd = totalConcursos - 1 - idx;
    let evens = 0;
    let lows = 0;
    let sum = 0;

    for (const n of draw.dezenas) {
      counts[n]++;
      if (distFromEnd < 10) c10[n]++;
      if (distFromEnd < 20) c20[n]++;
      if (distFromEnd < 50) c50[n]++;
      if (distFromEnd < 100) c100[n]++;
      lastSeenIdx[n] = idx;

      if (n % 2 === 0) evens++;
      if (n <= 30) {
        lows++;
        totalLowNums++;
      } else {
        totalHighNums++;
      }
      const rangeIdx = Math.min(5, Math.floor((n - 1) / 10));
      rangeCounts[rangeIdx]++;
      sum += n;
    }

    parityMap.set(evens, (parityMap.get(evens) ?? 0) + 1);
    const lhKey = `${lows}B / ${6 - lows}A`;
    lowHighPatterns.set(lhKey, (lowHighPatterns.get(lhKey) ?? 0) + 1);
    sums.push(sum);

    if (idx > 0) {
      const prevSet = new Set(valid[idx - 1].dezenas);
      let rep = 0;
      for (const n of draw.dezenas) {
        if (prevSet.has(n)) rep++;
      }
      repeatTotalSum += rep;
      repeatDistMap.set(rep, (repeatDistMap.get(rep) ?? 0) + 1);
    }
  });

  const numberStats: NumberFrequencyStat[] = [];
  for (let n = 1; n <= 60; n++) {
    const drought = totalConcursos === 0 ? 0 : lastSeenIdx[n] === -1 ? totalConcursos : totalConcursos - 1 - lastSeenIdx[n];
    numberStats.push({
      dezena: n,
      total: counts[n],
      last10: c10[n],
      last20: c20[n],
      last50: c50[n],
      last100: c100[n],
      drought,
      percentage: totalConcursos > 0 ? (counts[n] / totalConcursos) * 100 : 0,
    });
  }

  const mostFrequent = [...numberStats].sort((a, b) => b.total - a.total || a.dezena - b.dezena);
  const leastFrequent = [...numberStats].sort((a, b) => a.total - b.total || a.dezena - b.dezena);
  const longestDrought = [...numberStats].sort((a, b) => b.drought - a.drought || a.dezena - b.dezena);

  const parityDistribution = [0, 1, 2, 3, 4, 5, 6].map((evens) => {
    const count = parityMap.get(evens) ?? 0;
    return {
      label: `${evens}P / ${6 - evens}Í`,
      evens,
      odds: 6 - evens,
      count,
      percentage: totalConcursos > 0 ? (count / totalConcursos) * 100 : 0,
    };
  });

  const totalBalls = totalConcursos * 6;
  const rangeLabels = ['01–10', '11–20', '21–30', '31–40', '41–50', '51–60'];
  const rangeDistribution = rangeLabels.map((range, i) => ({
    label: `Faixa ${i + 1}`,
    range,
    count: rangeCounts[i],
    percentage: totalBalls > 0 ? (rangeCounts[i] / totalBalls) * 100 : 0,
  }));

  const byPattern = [0, 1, 2, 3, 4, 5, 6].map((lows) => {
    const label = `${lows}B / ${6 - lows}A`;
    const count = lowHighPatterns.get(label) ?? 0;
    return {
      label,
      count,
      percentage: totalConcursos > 0 ? (count / totalConcursos) * 100 : 0,
    };
  });

  const sortedSums = [...sums].sort((a, b) => a - b);
  const minSum = sortedSums[0] ?? 0;
  const maxSum = sortedSums[sortedSums.length - 1] ?? 0;
  const averageSum = sums.length > 0 ? sums.reduce((acc, v) => acc + v, 0) / sums.length : 0;
  const medianSum =
    sortedSums.length === 0
      ? 0
      : sortedSums.length % 2 === 1
      ? sortedSums[Math.floor(sortedSums.length / 2)]
      : (sortedSums[sortedSums.length / 2 - 1] + sortedSums[sortedSums.length / 2]) / 2;

  const bucketDefs = [
    { label: '21–120', min: 21, max: 120 },
    { label: '121–150', min: 121, max: 150 },
    { label: '151–180', min: 151, max: 180 },
    { label: '181–210', min: 181, max: 210 },
    { label: '211–240', min: 211, max: 240 },
    { label: '241–345', min: 241, max: 345 },
  ];
  const buckets = bucketDefs.map((b) => ({
    label: b.label,
    count: sums.filter((s) => s >= b.min && s <= b.max).length,
  }));

  const transitions = Math.max(0, totalConcursos - 1);
  const consecutiveDistribution = [0, 1, 2, 3, 4, 5, 6].map((r) => {
    const occurrences = repeatDistMap.get(r) ?? 0;
    return {
      repeatedCount: r,
      occurrences,
      percentage: transitions > 0 ? (occurrences / transitions) * 100 : 0,
    };
  });

  return {
    totalConcursos,
    numberStats,
    mostFrequent,
    leastFrequent,
    longestDrought,
    parityDistribution,
    rangeDistribution,
    lowHighDistribution: {
      lowCount: totalLowNums,
      highCount: totalHighNums,
      lowPct: totalBalls > 0 ? (totalLowNums / totalBalls) * 100 : 0,
      highPct: totalBalls > 0 ? (totalHighNums / totalBalls) * 100 : 0,
      byPattern,
    },
    sumStats: {
      min: minSum,
      max: maxSum,
      average: averageSum,
      median: medianSum,
      buckets,
    },
    consecutiveRepeats: {
      averageRepeats: transitions > 0 ? repeatTotalSum / transitions : 0,
      distribution: consecutiveDistribution,
    },
  };
}

export function analyzeFrequentCombinations(
  draws: MegaSenaDraw[],
  size: 2 | 3 | 4 | 5,
  options?: { lastN?: number; startDate?: string; endDate?: string; topLimit?: number }
): FrequentCombinationItem[] {
  let filtered = draws.filter((d) => d.status === 'validado').sort((a, b) => a.concurso - b.concurso);

  if (options?.startDate) {
    filtered = filtered.filter((d) => d.data >= options.startDate!);
  }
  if (options?.endDate) {
    filtered = filtered.filter((d) => d.data <= options.endDate!);
  }
  if (options?.lastN && options.lastN > 0) {
    filtered = filtered.slice(-options.lastN);
  }

  const map = new Map<number, { numbers: number[]; concursos: number[] }>();

  for (const draw of filtered) {
    const d = draw.dezenas;
    if (size === 2) {
      for (let i = 0; i < 5; i++) {
        for (let j = i + 1; j < 6; j++) {
          const key = d[i] * 64 + d[j];
          let entry = map.get(key);
          if (!entry) {
            entry = { numbers: [d[i], d[j]], concursos: [] };
            map.set(key, entry);
          }
          entry.concursos.push(draw.concurso);
        }
      }
    } else if (size === 3) {
      for (let i = 0; i < 4; i++) {
        for (let j = i + 1; j < 5; j++) {
          for (let k = j + 1; k < 6; k++) {
            const key = (d[i] * 64 + d[j]) * 64 + d[k];
            let entry = map.get(key);
            if (!entry) {
              entry = { numbers: [d[i], d[j], d[k]], concursos: [] };
              map.set(key, entry);
            }
            entry.concursos.push(draw.concurso);
          }
        }
      }
    } else if (size === 4) {
      for (let a = 0; a < 3; a++) {
        for (let b = a + 1; b < 4; b++) {
          for (let c = b + 1; c < 5; c++) {
            for (let e = c + 1; e < 6; e++) {
              const key = ((d[a] * 64 + d[b]) * 64 + d[c]) * 64 + d[e];
              let entry = map.get(key);
              if (!entry) {
                entry = { numbers: [d[a], d[b], d[c], d[e]], concursos: [] };
                map.set(key, entry);
              }
              entry.concursos.push(draw.concurso);
            }
          }
        }
      }
    } else {
      for (let skip = 0; skip < 6; skip++) {
        const sub = d.filter((_, idx) => idx !== skip);
        const key = (((sub[0] * 64 + sub[1]) * 64 + sub[2]) * 64 + sub[3]) * 64 + sub[4];
        let entry = map.get(key);
        if (!entry) {
          entry = { numbers: sub, concursos: [] };
          map.set(key, entry);
        }
        entry.concursos.push(draw.concurso);
      }
    }
  }

  const limit = options?.topLimit ?? 30;
  return Array.from(map.values())
    .sort((a, b) => b.concursos.length - a.concursos.length || a.numbers[0] - b.numbers[0])
    .slice(0, limit)
    .map((item) => ({
      numbers: item.numbers,
      count: item.concursos.length,
      concursos: item.concursos,
    }));
}

export function ticketContainsHistoricalDraw(dezenas: number[], index: HistoricalIndex): boolean {
  if (dezenas.length === 6) {
    return index.rankSet.has(getCombinatorialRank(dezenas));
  }
  const ticketMask = buildBitMask(dezenas);
  for (const item of index.drawMasks) {
    if ((item.mask & ticketMask) === item.mask) {
      return true;
    }
  }
  return false;
}

export function generateSmartGames(
  config: GeneratorConfig,
  draws: MegaSenaDraw[],
  index: HistoricalIndex
): { games: GeneratedGame[]; warnings: string[] } {
  const k = Math.max(6, Math.min(20, Math.floor(config.dezenasPerGame)));
  const targetQty = Math.max(1, Math.min(200, Math.floor(config.quantity)));
  const stats = computeStatistics(draws);
  const warnings: string[] = [];

  // Build sampling weights for numbers 1..60
  const weights = new Array<number>(61).fill(1);
  if (stats.totalConcursos > 0 && config.mode !== 'INEDITAS') {
    const maxFreq = Math.max(...stats.numberStats.map((s) => s.total), 1);
    const minFreq = Math.min(...stats.numberStats.map((s) => s.total));
    const span = Math.max(1, maxFreq - minFreq);

    if (config.frequencyBias === 'MAIS_SORTEADAS') {
      for (const s of stats.numberStats) {
        weights[s.dezena] = 1 + ((s.total - minFreq) / span) * 4;
      }
    } else if (config.frequencyBias === 'MENOS_SORTEADAS') {
      for (const s of stats.numberStats) {
        weights[s.dezena] = 1 + ((maxFreq - s.total) / span) * 4;
      }
    } else if (config.frequencyBias === 'MISTO') {
      const topHalf = new Set(stats.mostFrequent.slice(0, 20).map((s) => s.dezena));
      const bottomHalf = new Set(stats.leastFrequent.slice(0, 20).map((s) => s.dezena));
      for (let n = 1; n <= 60; n++) {
        weights[n] = topHalf.has(n) || bottomHalf.has(n) ? 2.8 : 1.0;
      }
    }
  }

  const mustAvoidHistorical = config.mode === 'INEDITAS' || config.avoidAlreadyDrawn;
  const generated: GeneratedGame[] = [];
  const batchKeys = new Set<string>();
  const batchSets: Set<number>[] = [];

  const maxAttempts = targetQty * 160;
  let attempts = 0;

  while (generated.length < targetQty && attempts < maxAttempts) {
    attempts++;
    const candidate = sampleWeightedUnique(k, weights);

    // 1. Parity filter
    if (config.balancedParity) {
      const evens = candidate.filter((n) => n % 2 === 0).length;
      const idealMin = Math.floor(k * 0.3);
      const idealMax = Math.ceil(k * 0.7);
      if (evens < idealMin || evens > idealMax) continue;
    }

    // 2. Range balance filter
    if (config.balancedRanges) {
      const rangesHit = new Set(candidate.map((n) => Math.min(5, Math.floor((n - 1) / 10))));
      const minRanges = k >= 6 ? Math.min(6, Math.max(4, Math.floor(k * 0.6))) : 3;
      if (rangesHit.size < minRanges) continue;
    }

    // 3. Sum filter (scaled proportionally if k > 6, or exact for k === 6)
    const sum = candidate.reduce((a, b) => a + b, 0);
    if (config.useSumRange) {
      const scaledMin = Math.round((config.minSum / 6) * k);
      const scaledMax = Math.round((config.maxSum / 6) * k);
      if (sum < scaledMin || sum > scaledMax) continue;
    }

    // 4. Batch duplicate filter
    const key = formatCanonicalKey(candidate);
    if (config.avoidDuplicatesInBatch && batchKeys.has(key)) continue;

    // 5. Max overlap control across generated games in batch
    if (config.maxRepeatedBetweenGames < k && batchSets.length > 0) {
      let exceedsOverlap = false;
      for (const prevSet of batchSets) {
        let overlap = 0;
        for (const n of candidate) {
          if (prevSet.has(n)) overlap++;
        }
        if (overlap > config.maxRepeatedBetweenGames) {
          exceedsOverlap = true;
          break;
        }
      }
      if (exceedsOverlap) continue;
    }

    // 6. Historical exclusion check
    const alreadyDrawn = ticketContainsHistoricalDraw(candidate, index);
    if (mustAvoidHistorical && alreadyDrawn) continue;

    batchKeys.add(key);
    batchSets.push(new Set(candidate));
    const evens = candidate.filter((n) => n % 2 === 0).length;
    generated.push({
      id: `${Date.now()}-${generated.length}-${key}`,
      dezenas: candidate,
      sum,
      evens,
      odds: k - evens,
      isNeverDrawn: !alreadyDrawn,
      mode: config.mode,
    });
  }

  if (generated.length < targetQty) {
    warnings.push(
      `Foram gerados ${generated.length} de ${targetQty} jogos solicitados devido às restrições combinatórias dos filtros aplicados.`
    );
  }

  return { games: generated, warnings };
}

function sampleWeightedUnique(count: number, weights: number[]): number[] {
  const pool: Array<{ num: number; w: number }> = [];
  for (let n = 1; n <= 60; n++) {
    pool.push({ num: n, w: weights[n] || 1 });
  }
  const chosen: number[] = [];
  for (let i = 0; i < count; i++) {
    let totalW = 0;
    for (const item of pool) totalW += item.w;
    let r = Math.random() * totalW;
    let pickedIdx = pool.length - 1;
    for (let j = 0; j < pool.length; j++) {
      r -= pool[j].w;
      if (r <= 0) {
        pickedIdx = j;
        break;
      }
    }
    chosen.push(pool[pickedIdx].num);
    pool.splice(pickedIdx, 1);
  }
  return chosen.sort((a, b) => a - b);
}

export function parseUserGamesInput(text: string): { games: number[][]; invalidLines: Array<{ line: number; raw: string; reason: string }> } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const games: number[][] = [];
  const invalidLines: Array<{ line: number; raw: string; reason: string }> = [];

  lines.forEach((raw, idx) => {
    const tokens = raw
      .replace(/[;\t|]+/g, ' ')
      .split(/[\s,\-]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (tokens.length < 6 || tokens.length > 20) {
      invalidLines.push({ line: idx + 1, raw, reason: `Informe entre 6 e 20 dezenas (encontradas: ${tokens.length})` });
      return;
    }

    const nums: number[] = [];
    const seen = new Set<number>();
    let err = '';
    for (const tok of tokens) {
      const n = Number(tok);
      if (!Number.isInteger(n) || n < 1 || n > 60) {
        err = `Dezena inválida: "${tok}"`;
        break;
      }
      if (seen.has(n)) {
        err = `Dezena repetida: ${pad2(n)}`;
        break;
      }
      seen.add(n);
      nums.push(n);
    }

    if (err) {
      invalidLines.push({ line: idx + 1, raw, reason: err });
      return;
    }

    games.push(nums.sort((a, b) => a - b));
  });

  return { games, invalidLines };
}

export function checkGamesAgainstDraws(games: number[][], targetDraws: MegaSenaDraw[]): CheckedGameResult[] {
  const validDraws = targetDraws.filter((d) => d.status === 'validado');
  return games.map((gameDezenas, gameIndex) => {
    const gameSet = new Set(gameDezenas);
    let bestHits = 0;
    let quadras = 0;
    let quinas = 0;
    let senas = 0;
    const matches: CheckedGameResult['matches'] = [];

    for (const draw of validDraws) {
      const matchedNumbers: number[] = [];
      for (const n of draw.dezenas) {
        if (gameSet.has(n)) matchedNumbers.push(n);
      }
      const hits = matchedNumbers.length;
      if (hits > bestHits) bestHits = hits;
      if (hits === 4) quadras++;
      if (hits === 5) quinas++;
      if (hits === 6) senas++;

      if (hits >= 4 || validDraws.length === 1) {
        matches.push({
          concurso: draw.concurso,
          data: draw.data,
          drawDezenas: draw.dezenas,
          hits,
          matchedNumbers,
          tier: hits === 6 ? 'SENA' : hits === 5 ? 'QUINA' : hits === 4 ? 'QUADRA' : 'OUTRO',
        });
      }
    }

    matches.sort((a, b) => b.hits - a.hits || b.concurso - a.concurso);

    return {
      gameIndex: gameIndex + 1,
      gameDezenas,
      bestHits,
      matches,
      quadras,
      quinas,
      senas,
    };
  });
}

export function buildGamesTxtContent(games: number[][]): string {
  return games.map((g) => formatDezenasLine(g, ', ')).join('\n');
}

export function buildGamesCsvContent(games: number[][]): string {
  const header = 'Jogo;Quantidade_Dezenas;Dezenas';
  const rows = games.map((g, i) => `${i + 1};${g.length};"${formatDezenasLine(g, ', ')}"`);
  return '\uFEFF' + [header, ...rows].join('\n');
}

export function buildGamesExcelBuffer(games: number[][]): Uint8Array<ArrayBuffer> {
  const maxCols = Math.max(6, ...games.map((g) => g.length));
  const header = ['Jogo', 'Qtd_Dezenas', ...Array.from({ length: maxCols }, (_, i) => `Dezena_${i + 1}`), 'Combinacao'];
  const data = games.map((g, idx) => {
    const padded = g.map(pad2);
    while (padded.length < maxCols) padded.push('');
    return [idx + 1, g.length, ...padded, formatDezenasLine(g, ', ')];
  });
  const ws = XLSX.utils.aoa_to_sheet([header, ...data]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Jogos_Mega_Sena');
  const raw = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayLike<number>;
  return new Uint8Array(raw);
}

export function buildDrawsExcelBuffer(draws: MegaSenaDraw[]): Uint8Array<ArrayBuffer> {
  const header = ['Concurso', 'Data', 'Bola1', 'Bola2', 'Bola3', 'Bola4', 'Bola5', 'Bola6', 'Fonte', 'Status'];
  const data = draws.map((d) => [
    d.concurso,
    d.data,
    pad2(d.dezenas[0]),
    pad2(d.dezenas[1]),
    pad2(d.dezenas[2]),
    pad2(d.dezenas[3]),
    pad2(d.dezenas[4]),
    pad2(d.dezenas[5]),
    d.fonte,
    d.status,
  ]);
  const ws = XLSX.utils.aoa_to_sheet([header, ...data]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Historico_Mega_Sena');
  const raw = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayLike<number>;
  return new Uint8Array(raw);
}
