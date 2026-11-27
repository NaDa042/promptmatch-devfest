export type Player = {
  id: string; user_id: string; name: string; slot: number; is_host: boolean; connected: boolean;
};
export type Room = {
  id: string; code: string; status: "waiting" | "playing" | "results";
  round_number: number; round_duration: number; round_started_at: string | null;
  round_deadline: string | null; challenge_id: string | null; host_user_id: string;
};
export type Challenge = {
  id: string; title: string; image_url: string; difficulty: string | null;
};
export type Submission = {
  id: string; room_id: string; round_number: number; player_id: string;
  prompt: string; submitted_at: string;
};
export type Score = {
  id: string; room_id: string; round_number: number; player_id: string;
  clip_score: number | null; detail_score: number | null; final_score: number | null;
  breakdown: Record<string, boolean> | null; manual_adjustment: number;
};
export type PlayerStats = {
  player_name: string; games_played: number; wins: number; losses: number;
  total_points: number; average_score: number;
};
export type JudgingFeature = {
  key: string; label: string; weight: number; terms: string[];
};
export type JudgingData = {
  reference_description: string; weak_description: string; strong_description: string;
  features: JudgingFeature[];
};