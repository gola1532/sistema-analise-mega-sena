export type DrawValidationStatus = 'validado' | 'invalido' | 'duplicado' | 'divergente';

export interface MegaSenaDraw {
  concurso: number;
  data: string; // YYYY-MM-DD
  dezenas: number[]; // 6 sorted distinct ints 1..60
  fonte: string;
  status: DrawValidationStatus;
  canonicalKey: string; // "04-12-23-35-47-58"
}

export interface InvalidDrawRecord {
  rowNumber: number;
  concursoRaw?: string | number;
  dataRaw?: string;
  dezenasRaw?: string;
  reason: string;
  source: string;
  timestamp: string;
}

export interface DivergentDrawRecord {
  concurso: number;
  existingDezenas: number[];
  incomingDezenas: number[];
  existingFonte: string;
  incomingFonte: string;
  existingData: string;
  incomingData: string;
}

export interface MergeDrawsResult {
  mergedDraws: MegaSenaDraw[];
  addedCount: number;
  duplicateCount: number;
  invalidCount: number;
  divergentCount: number;
  invalidRecords: InvalidDrawRecord[];
  divergentRecords: DivergentDrawRecord[];
}

export interface DatabaseAuditReport {
  totalDraws: number;
  validDraws: number;
  errorCount: number;
  duplicateCount: number;
  divergentCount: number;
  missingConcursos: number[];
  minConcurso: number;
  maxConcurso: number;
  status: 'INTEGRO' | 'ALERTA' | 'ERRO';
  issues: string[];
  auditedAt: string;
}

export interface CombinationLookupResult {
  dezenas: number[];
  canonicalKey: string;
  rankIndex: number;
  alreadyDrawn: boolean;
  matches: Array<{ concurso: number; data: string; fonte: string }>;
  totalNeverDrawn: number;
  totalPossible: number;
}

export interface NumberFrequencyStat {
  dezena: number;
  total: number;
  last10: number;
  last20: number;
  last50: number;
  last100: number;
  drought: number; // concursos sem aparecer desde o último sorteio
  percentage: number;
}

export interface MegaSenaStatistics {
  totalConcursos: number;
  numberStats: NumberFrequencyStat[];
  mostFrequent: NumberFrequencyStat[];
  leastFrequent: NumberFrequencyStat[];
  longestDrought: NumberFrequencyStat[];
  parityDistribution: Array<{ label: string; evens: number; odds: number; count: number; percentage: number }>;
  rangeDistribution: Array<{ label: string; range: string; count: number; percentage: number }>;
  lowHighDistribution: {
    lowCount: number; // 01..30
    highCount: number; // 31..60
    lowPct: number;
    highPct: number;
    byPattern: Array<{ label: string; count: number; percentage: number }>;
  };
  sumStats: {
    min: number;
    max: number;
    average: number;
    median: number;
    buckets: Array<{ label: string; count: number }>;
  };
  consecutiveRepeats: {
    averageRepeats: number;
    distribution: Array<{ repeatedCount: number; occurrences: number; percentage: number }>;
  };
}

export interface FrequentCombinationItem {
  numbers: number[];
  count: number;
  concursos: number[];
}

export type GeneratorMode = 'ESTATISTICO' | 'INEDITAS' | 'PERSONALIZADO';
export type FrequencyBias = 'MAIS_SORTEADAS' | 'MENOS_SORTEADAS' | 'MISTO' | 'NEUTRO';

export interface GeneratorConfig {
  mode: GeneratorMode;
  quantity: number; // 1..200
  dezenasPerGame: number; // 6..20
  frequencyBias: FrequencyBias;
  balancedParity: boolean;
  balancedRanges: boolean;
  useSumRange: boolean;
  minSum: number;
  maxSum: number;
  avoidAlreadyDrawn: boolean;
  avoidDuplicatesInBatch: boolean;
  maxRepeatedBetweenGames: number; // 0..20 (e.g., 3 means max 3 shared nums with any previous game in batch)
}

export interface GeneratedGame {
  id: string;
  dezenas: number[];
  sum: number;
  evens: number;
  odds: number;
  isNeverDrawn: boolean;
  mode: GeneratorMode;
}

export interface CheckMatchDetail {
  concurso: number;
  data: string;
  drawDezenas: number[];
  hits: number;
  matchedNumbers: number[];
  tier: 'SENA' | 'QUINA' | 'QUADRA' | 'OUTRO';
}

export interface CheckedGameResult {
  gameIndex: number;
  gameDezenas: number[];
  bestHits: number;
  matches: CheckMatchDetail[];
  quadras: number;
  quinas: number;
  senas: number;
}

export interface FavoriteGame {
  id: string;
  ownerId: string;
  label: string;
  dezenas: number[];
  mode: 'ESTATISTICO' | 'INEDITAS' | 'PERSONALIZADO' | 'MANUAL';
  notes: string;
  createdAt: string;
}

export interface ImportLogEntry {
  id: string;
  ownerId: string;
  source: string;
  totalProcessed: number;
  addedCount: number;
  duplicateCount: number;
  invalidCount: number;
  divergentCount: number;
  message: string;
  createdAt: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'client' | 'admin';
  createdAt?: string;
  updatedAt?: string;
}
