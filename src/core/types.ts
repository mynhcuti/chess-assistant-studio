export type ThinkingStyle =
  | 'balanced'
  | 'aggressive'
  | 'mate_hunt'
  | 'solid_defense'
  | 'human_club';

export type OperationMode = 'suggest' | 'coach' | 'auto';

export type LLMProviderId =
  | 'gemini'
  | 'ollama_web'
  | 'openai'
  | 'deepseek'
  | 'groq'
  | 'openrouter'
  | 'custom';

export type ThemeId = 'staunton' | 'obsidian' | 'ivory';

export type EngineVariant = 'full' | 'lite';

export interface AppConfig {
  enabled: boolean;
  engineVariant: EngineVariant;
  operationMode: OperationMode;
  thinkingStyle: ThinkingStyle;
  depth: number;
  skillLevel: number;
  multiPv: number;
  movetime: number;
  showHud: boolean;
  showArrows: boolean;
  showThreatArrow: boolean;
  showEvalBar: boolean;
  primaryArrowColor: string;
  delayMin: number;
  delayMax: number;
  theme: ThemeId;
  llmProvider: LLMProviderId;
  llmApiKey: string;
  llmEndpoint: string;
  llmModel: string;
}

export interface PVLine {
  multipv: number;
  uci: string;
  san: string;
  pv: string[];
  pvSan: string[];
  /** Điểm centipawn theo góc nhìn bên đang tới lượt */
  sideCp: number | null;
  /** Điểm quy đổi ra đơn vị Tốt theo góc nhìn Trắng (+ là Trắng ưu, - là Đen ưu) */
  whiteEval: number;
  /** Số nước chiếu hết theo góc nhìn bên đang tới lượt (+ mình chiếu hết, - mình bị chiếu hết) */
  sideMateIn: number | null;
  /** Số nước chiếu hết theo góc nhìn Trắng (+ Trắng chiếu hết, - Đen chiếu hết) */
  whiteMateIn: number | null;
  depth: number;
}

export interface AnalysisResult {
  fen: string;
  turn: 'w' | 'b';
  bestMove: string;
  bestMoveSan: string;
  ponder: string | null;
  ponderSan: string | null;
  whiteEval: number;
  whiteMateIn: number | null;
  lines: PVLine[];
  selectionReason: string;
  depthReached: number;
}

export interface TacticalInsight {
  category:
    | 'checkmate'
    | 'fork'
    | 'material_gain'
    | 'sacrifice'
    | 'promotion'
    | 'castling'
    | 'simplify_trade'
    | 'defensive_trade'
    | 'check_pressure'
    | 'defense'
    | 'positional';
  badge: string;
  accentColor: string;
  headline: string;
  explanation: string;
}

export interface MaterialBalance {
  whiteScore: number;
  blackScore: number;
  diff: number;
  summaryText: string;
}

export interface OpeningInfo {
  eco: string;
  name: string;
  viName: string;
  plan: string;
}

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'missed_win'
  | 'book';

export interface MoveReview {
  ply: number;
  moveNumber: number;
  turn: 'w' | 'b';
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  bestMoveSan: string;
  bestMoveUci: string;
  evalBefore: number;
  evalAfter: number;
  mateBefore: number | null;
  mateAfter: number | null;
  winChanceBefore: number;
  winChanceAfter: number;
  classification: MoveClassification;
  explanation: string;
  isSacrifice?: boolean;
}

export interface PlayerReviewStats {
  accuracy: number;
  estimatedElo: number;
  classifications: Record<MoveClassification, number>;
}

export interface GameReviewReport {
  id: string;
  date: string;
  opening: OpeningInfo | null;
  totalPlies: number;
  white: PlayerReviewStats;
  black: PlayerReviewStats;
  moves: MoveReview[];
  evalTimeline: Array<{ ply: number; whiteEval: number; whiteMateIn: number | null }>;
  aiSummary?: string;
}
