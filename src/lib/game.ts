import { supabase, ensureAnonymousSession } from "./supabase";
import type { Challenge, Room, Player, JudgingData, PlayerStats } from "./types";

function client() {
  if (!supabase) throw new Error("Supabase is not configured. Follow the README setup steps.");
  return supabase;
}
export async function createRoom(name: string, duration: number) {
  const userId = await ensureAnonymousSession();
  const { data, error } = await client().rpc("create_promptmatch_room", {
    p_player_name: name.trim(), p_duration: duration,
  });
  if (error) throw error;
  return { roomId: data.room_id as string, code: data.room_code as string, userId };
}
export async function joinRoom(code: string, name: string) {
  const userId = await ensureAnonymousSession();
  const { data, error } = await client().rpc("join_promptmatch_room", {
    p_room_code: code.trim().toUpperCase(), p_player_name: name.trim(),
  });
  if (error) throw error;
  return { roomId: data.room_id as string, userId };
}
export async function getRoom(roomId: string) {
  const { data, error } = await client().from("rooms").select("*").eq("id", roomId).single();
  if (error) throw error;
  return data as Room;
}
export async function getPlayers(roomId: string) {
  const { data, error } = await client().from("room_players").select("*").eq("room_id", roomId).order("slot");
  if (error) throw error;
  return (data || []) as Player[];
}
export async function getChallenge(id: string) {
  const { data, error } = await client().from("challenges").select("id,title,image_url,difficulty").eq("id", id).single();
  if (error) throw error;
  return data as Challenge;
}
export async function getJudging(id: string) {
  const { data, error } = await client().from("challenge_judging").select("*").eq("challenge_id", id).single();
  if (error) throw error;
  return {
    reference_description: data.reference_description,
    weak_description: data.weak_description,
    strong_description: data.strong_description,
    features: data.features,
  } as JudgingData;
}
export async function startRound(roomId: string, challengeId: string, duration: number) {
  const { error } = await client().rpc("start_promptmatch_round", {
    p_room_id: roomId, p_challenge_id: challengeId, p_duration: duration,
  });
  if (error) throw error;
}
export async function submitPrompt(roomId: string, roundNumber: number, prompt: string) {
  const { error } = await client().rpc("submit_promptmatch_prompt", {
    p_room_id: roomId, p_round_number: roundNumber, p_prompt: prompt.trim(),
  });
  if (error) throw error;
}
export async function finishRound(roomId: string, roundNumber: number) {
  const { error } = await client().rpc("finish_promptmatch_round", { p_room_id: roomId, p_round_number: roundNumber });
  if (error) throw error;
}
export async function saveScore(roomId: string, roundNumber: number, playerId: string, clip: number, details: number, final: number, breakdown: Record<string, boolean>) {
  const { error } = await client().rpc("save_promptmatch_score", {
    p_room_id: roomId, p_round_number: roundNumber, p_player_id: playerId,
    p_clip_score: clip, p_detail_score: details, p_final_score: final, p_breakdown: breakdown,
  });
  if (error) throw error;
}
export async function manualScore(roomId: string, roundNumber: number, playerId: string, final: number, reason: string) {
  const { error } = await client().rpc("manual_promptmatch_score", {
    p_room_id: roomId, p_round_number: roundNumber, p_player_id: playerId,
    p_final_score: final, p_reason: reason,
  });
  if (error) throw error;
}
export async function getSubmissions(roomId: string, roundNumber: number) {
  const { data, error } = await client().from("submissions").select("*").eq("room_id", roomId).eq("round_number", roundNumber);
  if (error) throw error;
  return data || [];
}
export async function getScores(roomId: string, roundNumber: number) {
  const { data, error } = await client().from("scores").select("*").eq("room_id", roomId).eq("round_number", roundNumber);
  if (error) throw error;
  return data || [];
}
export async function getLeaderboard() {
  const { data, error } = await client().from("leaderboard").select("*").order("wins", { ascending: false }).order("average_score", { ascending: false }).limit(100);
  if (error) throw error;
  return (data || []) as PlayerStats[];
}
export async function recordResult(roomId: string, roundNumber: number) {
  const { error } = await client().rpc("record_promptmatch_result", { p_room_id: roomId, p_round_number: roundNumber });
  if (error) throw error;
}
export async function resetRoom(roomId: string) {
  const { error } = await client().rpc("reset_promptmatch_room", { p_room_id: roomId });
  if (error) throw error;
}
export async function setPresence(roomId: string, userId: string, name: string) {
  const channel = client().channel(`room:${roomId}`, { config: { presence: { key: userId } } });
  await channel.subscribe(async (status) => {
    if (status === "SUBSCRIBED") await channel.track({ user_id: userId, name, online_at: new Date().toISOString() });
  });
  return channel;
}
export { client as supabaseClient };