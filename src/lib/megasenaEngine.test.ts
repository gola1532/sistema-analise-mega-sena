import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import {
  TOTAL_POSSIBLE_COMBINATIONS,
  analyzeFrequentCombinations,
  browseNeverDrawnPage,
  buildDrawsExcelBuffer,
  buildGamesCsvContent,
  buildGamesExcelBuffer,
  buildGamesTxtContent,
  buildHistoricalIndex,
  checkCombinationStatus,
  checkGamesAgainstDraws,
  comb,
  computeStatistics,
  formatCanonicalKey,
  generateSmartGames,
  getCombinatorialRank,
  mergeAndValidateDraws,
  parseImportFileBuffer,
  parseUserGamesInput,
  runDatabaseAudit,
  ticketContainsHistoricalDraw,
  unrankCombination,
  validateDrawInput,
} from './megasenaEngine';
import type { MegaSenaDraw } from '../types/megasena';

const SAMPLE_OFFICIAL_DRAWS: MegaSenaDraw[] = [
  {
    concurso: 1,
    data: '1996-03-11',
    dezenas: [4, 5, 30, 33, 41, 52],
    fonte: 'Caixa Oficial',
    status: 'validado',
    canonicalKey: '04-05-30-33-41-52',
  },
  {
    concurso: 2,
    data: '1996-03-18',
    dezenas: [9, 37, 39, 41, 43, 49],
    fonte: 'Caixa Oficial',
    status: 'validado',
    canonicalKey: '09-37-39-41-43-49',
  },
  {
    concurso: 3,
    data: '1996-03-25',
    dezenas: [10, 11, 29, 30, 36, 47],
    fonte: 'Caixa Oficial',
    status: 'validado',
    canonicalKey: '10-11-29-30-36-47',
  },
  {
    concurso: 4,
    data: '1996-04-01',
    dezenas: [1, 5, 6, 27, 42, 59],
    fonte: 'Caixa Oficial',
    status: 'validado',
    canonicalKey: '01-05-06-27-42-59',
  },
  {
    concurso: 5,
    data: '1996-04-08',
    dezenas: [1, 2, 6, 16, 19, 46],
    fonte: 'Caixa Oficial',
    status: 'validado',
    canonicalKey: '01-02-06-16-19-46',
  },
];

describe('Mega-Sena Inteligência 360 — Motor Matemático e Validação', () => {
  it('1. Calcula exatamente 50.063.860 combinações e bijeção rank/unrank exata', () => {
    expect(comb(60, 6)).toBe(50_063_860);
    expect(TOTAL_POSSIBLE_COMBINATIONS).toBe(50_063_860);

    const min = [1, 2, 3, 4, 5, 6];
    expect(getCombinatorialRank(min)).toBe(0);
    expect(unrankCombination(0)).toEqual(min);

    const max = [55, 56, 57, 58, 59, 60];
    expect(getCombinatorialRank(max)).toBe(TOTAL_POSSIBLE_COMBINATIONS - 1);
    expect(unrankCombination(TOTAL_POSSIBLE_COMBINATIONS - 1)).toEqual(max);

    // Order independence
    const unordered = [52, 4, 41, 30, 33, 5];
    const ordered = [4, 5, 30, 33, 41, 52];
    expect(getCombinatorialRank(unordered)).toBe(getCombinatorialRank(ordered));
    expect(unrankCombination(getCombinatorialRank(ordered))).toEqual(ordered);
    expect(formatCanonicalKey(unordered)).toBe('04-05-30-33-41-52');
  });

  it('2. Rejeita dezenas repetidas, fora do intervalo 01–60 e registros incompletos', () => {
    const repeated = validateDrawInput({
      concurso: 10,
      data: '2024-01-10',
      dezenas: [4, 4, 15, 22, 35, 50],
    });
    expect(repeated.valid).toBe(false);
    expect(repeated.reason).toContain('repetida');

    const outLow = validateDrawInput({
      concurso: 11,
      data: '2024-01-11',
      dezenas: [0, 5, 15, 22, 35, 50],
    });
    expect(outLow.valid).toBe(false);

    const outHigh = validateDrawInput({
      concurso: 12,
      data: '2024-01-12',
      dezenas: [1, 5, 15, 22, 35, 61],
    });
    expect(outHigh.valid).toBe(false);

    const incomplete = validateDrawInput({
      concurso: 13,
      data: '2024-01-13',
      dezenas: [1, 5, 15, 22, 35],
    });
    expect(incomplete.valid).toBe(false);
  });

  it('3. Detecta duplicidades, divergências e importa CSV/TXT/Excel validando integridade', () => {
    const csvText = [
      'Concurso;Data;Bola1;Bola2;Bola3;Bola4;Bola5;Bola6',
      '1;11/03/1996;04;05;30;33;41;52', // duplicado idêntico
      '2;18/03/1996;01;02;03;04;05;06', // divergente (concurso 2 diferente)
      '6;15/04/1996;07;13;19;22;40;47', // novo válido
      '7;22/04/1996;07;07;19;22;40;47', // inválido (repetido)
      '8;29/04/1996;03;11;25;38;44', // inválido (incompleto)
    ].join('\n');

    const buf = new TextEncoder().encode(csvText).buffer;
    const parsedRows = parseImportFileBuffer('teste.csv', buf);
    expect(parsedRows.length).toBe(5);

    const merge = mergeAndValidateDraws(SAMPLE_OFFICIAL_DRAWS, parsedRows, 'CSV Teste');
    expect(merge.addedCount).toBe(1);
    expect(merge.duplicateCount).toBe(1);
    expect(merge.divergentCount).toBe(1);
    expect(merge.invalidCount).toBe(2);
    expect(merge.mergedDraws.length).toBe(6);

    const audit = runDatabaseAudit(merge.mergedDraws, merge.invalidCount, merge.divergentCount);
    expect(audit.validDraws).toBe(6);
    expect(audit.errorCount).toBe(2);
    expect(audit.divergentCount).toBe(1);
    expect(audit.status).toBe('ERRO');

    // Excel roundtrip import
    const xlsxBytes = buildDrawsExcelBuffer(SAMPLE_OFFICIAL_DRAWS);
    const xlsxParsed = parseImportFileBuffer('historico.xlsx', xlsxBytes);
    expect(xlsxParsed.length).toBe(5);
    const xlsxMerge = mergeAndValidateDraws([], xlsxParsed, 'Excel');
    expect(xlsxMerge.addedCount).toBe(5);
    expect(xlsxMerge.invalidCount).toBe(0);
  });

  it('4. Identifica corretamente combinações já sorteadas (em qualquer ordem) e inéditas', () => {
    const idx = buildHistoricalIndex(SAMPLE_OFFICIAL_DRAWS);
    expect(idx.distinctCount).toBe(5);
    expect(idx.neverDrawnCount).toBe(TOTAL_POSSIBLE_COMBINATIONS - 5);

    const drawnCheck = checkCombinationStatus([52, 41, 33, 30, 5, 4], idx);
    expect(drawnCheck.alreadyDrawn).toBe(true);
    expect(drawnCheck.matches[0].concurso).toBe(1);
    expect(drawnCheck.matches[0].data).toBe('1996-03-11');

    const neverCheck = checkCombinationStatus([1, 2, 3, 4, 5, 6], idx);
    expect(neverCheck.alreadyDrawn).toBe(false);
    expect(neverCheck.matches.length).toBe(0);

    const page = browseNeverDrawnPage(idx, 0, 10);
    expect(page.length).toBe(10);
    for (const item of page) {
      expect(idx.rankSet.has(item.rankIndex)).toBe(false);
    }
  });

  it('5. Calcula estatísticas reais e analisador de pares/trios/quartetos/quintetos', () => {
    const stats = computeStatistics(SAMPLE_OFFICIAL_DRAWS);
    expect(stats.totalConcursos).toBe(5);
    // Dezena 05 appears in concursos 1 and 4 -> 2x
    const d5 = stats.numberStats.find((s) => s.dezena === 5)!;
    expect(d5.total).toBe(2);
    // Dezena 01 appears in concursos 4 and 5 -> drought 0
    const d1 = stats.numberStats.find((s) => s.dezena === 1)!;
    expect(d1.drought).toBe(0);

    const pairs = analyzeFrequentCombinations(SAMPLE_OFFICIAL_DRAWS, 2);
    // Pair (1, 6) appears in concursos 4 and 5
    const pair16 = pairs.find((p) => p.numbers[0] === 1 && p.numbers[1] === 6);
    expect(pair16).toBeDefined();
    expect(pair16!.count).toBe(2);
    expect(pair16!.concursos).toEqual([4, 5]);
  });

  it('6. Gera jogos válidos (6 a 20 dezenas), sem duplicidade e respeitando filtro inédito', () => {
    const idx = buildHistoricalIndex(SAMPLE_OFFICIAL_DRAWS);
    const res = generateSmartGames(
      {
        mode: 'INEDITAS',
        quantity: 12,
        dezenasPerGame: 8,
        frequencyBias: 'NEUTRO',
        balancedParity: true,
        balancedRanges: true,
        useSumRange: false,
        minSum: 130,
        maxSum: 230,
        avoidAlreadyDrawn: true,
        avoidDuplicatesInBatch: true,
        maxRepeatedBetweenGames: 5,
      },
      SAMPLE_OFFICIAL_DRAWS,
      idx
    );

    expect(res.games.length).toBe(12);
    const seenKeys = new Set<string>();
    for (const g of res.games) {
      expect(g.dezenas.length).toBe(8);
      expect(new Set(g.dezenas).size).toBe(8);
      expect(g.isNeverDrawn).toBe(true);
      expect(ticketContainsHistoricalDraw(g.dezenas, idx)).toBe(false);
      const key = formatCanonicalKey(g.dezenas);
      expect(seenKeys.has(key)).toBe(false);
      seenKeys.add(key);
    }
  });

  it('7. Confere jogos corretamente (Quadra, Quina, Sena) e exporta TXT, CSV e Excel com 2 dígitos', () => {
    const input = parseUserGamesInput('04, 05, 30, 33, 41, 52\n04, 05, 30, 33, 41, 60\n09, 37, 39, 41, 01, 02');
    expect(input.invalidLines.length).toBe(0);
    expect(input.games.length).toBe(3);

    const checked = checkGamesAgainstDraws(input.games, SAMPLE_OFFICIAL_DRAWS);
    expect(checked[0].senas).toBe(1);
    expect(checked[1].quinas).toBe(1);
    expect(checked[2].quadras).toBe(1);

    const txt = buildGamesTxtContent(input.games);
    expect(txt).toContain('04, 05, 30, 33, 41, 52');

    const csv = buildGamesCsvContent(input.games);
    expect(csv).toContain('04, 05, 30, 33, 41, 52');

    const xlsxBuf = buildGamesExcelBuffer(input.games);
    const wb = XLSX.read(xlsxBuf, { type: 'array' });
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1 });
    expect(rows.length).toBe(4); // header + 3 games
  });
});
