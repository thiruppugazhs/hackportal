export type DifficultyLevel = 'very_easy' | 'easy' | 'moderate' | 'hard' | 'very_hard';
export type FeedbackCategoryKey = 'problem_rating' | 'judge_rating' | 'hackathon_rating' | 'platform_rating';

export type RoundFeedbackRow = {
  id: string;
  round_id: string;
  team_id: string;
  submitted_by?: string;
  problem_rating: number;
  difficulty_level: DifficultyLevel;
  judge_rating: number;
  hackathon_rating: number;
  platform_rating: number;
  comments: string;
  created_at: string;
};

export type FeedbackSubmissionInput = {
  roundId: string;
  problem_rating: number;
  difficulty_level: DifficultyLevel;
  judge_rating: number;
  hackathon_rating: number;
  platform_rating: number;
  comments?: string;
};

export type CategoryStats = {
  key: FeedbackCategoryKey;
  label: string;
  short: string;
  average: number;
  positiveRate: number;
  counts: number[];
};

export type DifficultyStats = {
  key: DifficultyLevel;
  label: string;
  count: number;
  percent: number;
};

export type RoundFeedbackSummary = {
  roundId: string;
  roundName: string;
  count: number;
  average: number;
  problemAvg: number;
  judgeAvg: number;
  hackathonAvg: number;
  platformAvg: number;
};

export type FeedbackAnalysis = {
  totalResponses: number;
  overallAverage: number;
  sentiment: string;
  categories: CategoryStats[];
  strongestCategory: CategoryStats | null;
  weakestCategory: CategoryStats | null;
  difficulty: DifficultyStats[];
  dominantDifficulty: DifficultyStats | null;
  byRound: RoundFeedbackSummary[];
  highlights: string[];
};

export const DIFFICULTY_OPTIONS: {key: DifficultyLevel; label: string; short: string}[];
export const DIFFICULTY_KEYS: DifficultyLevel[];
export const FEEDBACK_CATEGORIES: {key: FeedbackCategoryKey; label: string; short: string}[];
export const RATING_LABELS: Record<number, string>;
export function difficultyLabel(key: string): string;
export function validateFeedbackSubmission(input: unknown):
  | {ok: true; data: Required<FeedbackSubmissionInput>}
  | {ok: false; error: string};
export function sentimentFromScore(score: number | null | undefined): string;
export function analyzeFeedbacks(
  feedbacks: Partial<RoundFeedbackRow>[],
  rounds?: {id: string; name?: string; position?: number}[],
): FeedbackAnalysis;
