import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Check, CircleHelp, Copy, Crown, Image as ImageIcon, LoaderCircle, LogOut, Play, RefreshCw, Trophy, Wifi, WifiOff } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { challengeSeed } from "./lib/challenges";
import { isSupabaseConfigured, supabase } from "./lib/supabase";
import { combineScores, loadClip, scoreDetails, scoreWithClip } from "./lib/scoring";
import * as game from "./lib/game";
import type { Challenge, JudgingData, Player, Room } from "./lib/types";

type Session = { roomId: string; userId: string; code?: string };
const SESSION_KEY = "promptmatch-session";
function readSession(): Session | null { try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null"); } catch { return null; } }
function saveSession(s: Session | null) { if (s) sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)); else sessionStorage.removeItem(SESSION_KEY); }
function ErrorLine({ message }: { message: string }) { return <div className="notice error">{message}</div>; }
function Header() { return <header className="topbar"><Link to="/" className="brand"><span className="brand-mark">P</span><span><b>PromptMatch</b><small>GDG DevFest 2026</small></span></Link><span className="event-label">GDG on Campus · Arab American University</span></header>; }
function Shell({ children }: { children: React.ReactNode }) { return <><Header/><main className="shell">{children}</main><footer>Made for curious minds · GDG on Campus, Arab American University</footer></>; }

function Landing() {
  const [session, setSession] = useState(readSession());
  return <Shell><section className="hero"><div className="eyebrow">A TWO-PLAYER AI CHALLENGE</div><h1>One image.<br/>Two descriptions.<br/><span>One winner.</span></h1><p className="lead">Can you describe an image better than your opponent? Look closely, write your prompt, and let AI judge how closely your description matches the picture.</p><div className="hero-actions"><Link className="button primary" to="/create">Create a room <Play size={16}/></Link><Link className="button secondary" to="/join">Join a room</Link></div><div className="trust-row"><span><Check size={15}/> Free to play</span><span><Check size={15}/> No image generation</span><span><Check size={15}/> Two players</span></div></section><section className="how"><div><div className="eyebrow">HOW TO PLAY</div><h2>Simple rules. Sharp eyes.</h2></div><div className="steps"><article><b>01</b><h3>Look</h3><p>Both players get the exact same photograph.</p></article><article><b>02</b><h3>Describe</h3><p>Write the clearest description you can before time runs out.</p></article><article><b>03</b><h3>Win</h3><p>AI scores each prompt against the original image. Highest score wins.</p></article></div></section>{!isSupabaseConfigured && <ErrorLine message="Setup required: configure Supabase in .env before creating or joining an online room."/>}{session && <div className="resume"><span>You have a saved room session.</span><Link to={`/room/${session.roomId}`}>Return to room →</Link></div>}</Shell>;
}

function Create() {
  const nav = useNavigate(); const [name, setName] = useState(""); const [duration, setDuration] = useState(90); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit(e: React.FormEvent) { e.preventDefault(); setError(""); setBusy(true); try { const r = await game.createRoom(name, duration); saveSession({ roomId: r.roomId, userId: r.userId, code: r.code }); nav(`/room/${r.roomId}`); } catch (e: any) { setError(e.message || "Could not create room."); } finally { setBusy(false); } }
  return <Shell><Link to="/" className="back"><ArrowLeft size={16}/> Back</Link><div className="form-page"><div className="eyebrow">NEW GAME</div><h1>Create a room</h1><p className="muted">You'll be the host and Player 1. Share the room code with your opponent.</p><form className="panel form" onSubmit={submit}><label>Your player name<input required maxLength={24} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Alex"/></label><label>Round timer<div className="choice-row">{[60,90,120].map(n=><button type="button" className={`choice ${duration===n?"selected":""}`} onClick={()=>setDuration(n)} key={n}>{n} seconds</button>)}</div></label>{error && <ErrorLine message={error}/>}<button className="button primary full" disabled={busy || !name.trim()}>{busy?<><LoaderCircle className="spin" size={16}/> Creating...</>:"Create room"}</button></form></div></Shell>;
}
function Join() {
  const nav = useNavigate(); const [searchParams] = useSearchParams(); const [code,setCode]=useState(searchParams.get("code")?.toUpperCase() || ""); const [name,setName]=useState(""); const [busy,setBusy]=useState(false); const [error,setError]=useState("");
  async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");try{const r=await game.joinRoom(code,name);saveSession({roomId:r.roomId,userId:r.userId});nav(`/room/${r.roomId}`);}catch(e:any){setError(e.message||"Could not join room.");}finally{setBusy(false);}}
  return <Shell><Link to="/" className="back"><ArrowLeft size={16}/> Back</Link><div className="form-page"><div className="eyebrow">JOIN A GAME</div><h1>Enter the room</h1><p className="muted">Ask the host for the six-character room code.</p><form className="panel form" onSubmit={submit}><label>Room code<input required maxLength={6} className="code-input" value={code} onChange={e=>setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,""))} placeholder="ABC123"/></label><label>Your player name<input required maxLength={24} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Sam"/></label>{error && <ErrorLine message={error}/>}<button className="button primary full" disabled={busy || code.length!==6 || !name.trim()}>{busy?<><LoaderCircle className="spin" size={16}/> Joining...</>:"Join room"}</button></form></div></Shell>;
}

function RoomPage() {
  const {id=""}=useParams(); const nav=useNavigate(); const [session]=useState(readSession()); const [room,setRoom]=useState<Room|null>(null); const [players,setPlayers]=useState<Player[]>([]); const [challenge,setChallenge]=useState<Challenge|null>(null); const [error,setError]=useState(""); const [busy,setBusy]=useState(false); const [duration,setDuration]=useState(90); const [connected,setConnected]=useState(false);
  const me=players.find(p=>p.user_id===session?.userId); const isHost=Boolean(me?.is_host);
  const refresh=useCallback(async()=>{try{const [r,p]=await Promise.all([game.getRoom(id),game.getPlayers(id)]);setRoom(r);setPlayers(p);setDuration(r.round_duration);if(r.challenge_id)setChallenge(await game.getChallenge(r.challenge_id));setError("");}catch(e:any){setError(e.message||"Could not load room.");}},[id]);
useEffect(() => {
  if (!session || session.roomId !== id) {
    setError("This browser does not have a player session for this room. Join using the room code.");
    return;
  }

  refresh();

  if (!supabase) return;

  const client = supabase;

  const channel = client
    .channel(`room-updates:${id}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "rooms", filter: `id=eq.${id}` },
      refresh
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "room_players", filter: `room_id=eq.${id}` },
      refresh
    )
    .subscribe(s => setConnected(s === "SUBSCRIBED"));

  const timer = setInterval(refresh, 2500);

  return () => {
    clearInterval(timer);
    client.removeChannel(channel);
  };
}, [id, session, refresh]);
  async function start(challengeId:string){setBusy(true);setError("");try{await game.startRound(id,challengeId,duration);await refresh();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
  async function reset(){setBusy(true);try{await game.resetRoom(id);await refresh();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
  const joinUrl=`${location.origin}${location.pathname}#/join`;
  return <Shell><Link to="/" className="back"><ArrowLeft size={16}/> Home</Link>{error&&<ErrorLine message={error}/>}<div className="room-head"><div><div className="eyebrow">GAME ROOM</div><h1>{room?.status==="waiting"?"Waiting lobby":room?.status==="playing"?"Round in progress":"Room results"}</h1></div><div className="connection">{connected?<><Wifi size={15}/> Connected</>:<><WifiOff size={15}/> Connecting…</>}</div></div>{room&&<div className="room-code panel"><div><span className="muted small">ROOM CODE</span><strong>{room.code}</strong><button className="text-button" onClick={()=>navigator.clipboard.writeText(room.code)}><Copy size={14}/> Copy code</button></div><div className="qr"><QRCodeSVG value={`${joinUrl}?code=${room.code}`} size={76}/><small>Scan to join</small></div></div>}<div className="panel players-panel"><div className="panel-title"><h2>Players</h2><span className="muted small">{players.length}/2 connected accounts</span></div><div className="player-grid">{[1,2].map(slot=>{const p=players.find(x=>x.slot===slot);return <div className="player-slot" key={slot}><div className="avatar">{p?.name?.[0]?.toUpperCase()||"?"}</div><div><b>{p?.name||"Waiting for player…"}</b><small>{p?(p.is_host?"Host · Player 1":"Player 2"):"Invite your opponent"}</small></div>{p&&<span className="online-dot"/>}</div>;})}</div></div>{room?.status==="waiting"&&<div className="panel host-panel"><div className="panel-title"><div><h2>Round settings</h2><p className="muted small">Choose a challenge and start when both players are here.</p></div>{isHost&&<Crown size={18}/>}</div>{isHost?<><label className="inline-label">Timer <select value={duration} onChange={e=>setDuration(Number(e.target.value))}><option value={60}>60 seconds</option><option value={90}>90 seconds</option><option value={120}>120 seconds</option></select></label><div className="challenge-grid">{challengeSeed.map(c=><button key={c.id} className="challenge-card" onClick={()=>start(c.id)} disabled={busy||players.length!==2}><img src={c.image_url} alt=""/><span>{c.title}</span><small>{c.difficulty}</small></button>)}</div>{players.length!==2&&<p className="muted small">Waiting for Player 2 before you can start.</p>}</>:<p className="muted">The host will start the match once both players have joined.</p>}</div>}{room?.status==="playing"&&<div className="panel"><h2>Round {room.round_number} is live</h2><p className="muted">Both players are now in the challenge.</p><Link className="button primary" to={`/play/${id}`}>Open game screen</Link></div>}{room?.status==="results"&&<div className="panel"><h2>Round {room.round_number} complete</h2><Link className="button primary" to={`/play/${id}`}>View results</Link>{isHost&&<button className="button secondary" onClick={reset}>New duel / reset room</button>}</div>}<div className="room-foot"><Link to="/leaderboard">View booth leaderboard →</Link>{isHost&&<button className="text-button danger-text" onClick={reset} disabled={busy}><RefreshCw size={14}/> Reset room</button>}<button className="text-button" onClick={()=>{saveSession(null);nav("/");}}><LogOut size={14}/> Leave this browser</button></div></Shell>;
}

function PlayPage(){
  const {id=""}=useParams();const session=readSession();const [room,setRoom]=useState<Room|null>(null);const [players,setPlayers]=useState<Player[]>([]);const [challenge,setChallenge]=useState<Challenge|null>(null);const [prompt,setPrompt]=useState("");const [submitted,setSubmitted]=useState(false);const [submissions,setSubmissions]=useState<any[]>([]);const [scores,setScores]=useState<any[]>([]);const [seconds,setSeconds]=useState(90);const [error,setError]=useState("");const [busy,setBusy]=useState(false);const [modelStatus,setModelStatus]=useState("AI model not loaded");const [modelReady,setModelReady]=useState(false);const [judging,setJudging]=useState<JudgingData|null>(null);
  const me=players.find(p=>p.user_id===session?.userId);const isHost=Boolean(me?.is_host);
  const refresh=useCallback(async()=>{if(!session)return;try{const r=await game.getRoom(id);setRoom(r);const p=await game.getPlayers(id);setPlayers(p);if(r.challenge_id){const c=await game.getChallenge(r.challenge_id);setChallenge(c);const host=p.some(x=>x.user_id===session.userId&&x.is_host);if(host)setJudging(await game.getJudging(r.challenge_id));}if(r.status==="results"){const [s,sc]=await Promise.all([game.getSubmissions(id,r.round_number),game.getScores(id,r.round_number)]);setSubmissions(s);setScores(sc);}else{const s=await game.getSubmissions(id,r.round_number);setSubmissions(s);setSubmitted(s.some(x=>x.player_id===session.userId));}}catch(e:any){setError(e.message||"Could not refresh game.");}},[id,session?.userId]);
  useEffect(()=>{refresh();const t=setInterval(refresh,1500);return()=>clearInterval(t);},[refresh]);
  useEffect(()=>{if(!room?.round_deadline)return;const tick=()=>setSeconds(Math.max(0,Math.ceil((new Date(room.round_deadline!).getTime()-Date.now())/1000)));tick();const t=setInterval(tick,250);return()=>clearInterval(t);},[room?.round_deadline]);
  useEffect(()=>{if(seconds===0&&room?.status==="playing"&&isHost)game.finishRound(id,room.round_number).then(refresh).catch(e=>setError(e.message));},[seconds,room?.status,isHost,id,room?.round_number,refresh]);
  async function submit(){if(!room||!prompt.trim())return;setBusy(true);try{await game.submitPrompt(id,room.round_number,prompt);setSubmitted(true);await refresh();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
  async function runJudging(){if(!room||!challenge||!judging||!isHost)return;setBusy(true);setError("");try{setModelStatus("Loading CLIP…");await loadClip(setModelStatus);setModelReady(true);const all=await game.getSubmissions(id,room.round_number);for(const sub of all){const clip=await scoreWithClip(challenge.image_url,sub.prompt,judging);const detail=scoreDetails(sub.prompt,judging);const final=combineScores(clip,detail.score);await game.saveScore(id,room.round_number,sub.player_id,clip,detail.score,final,detail.breakdown);}if(all.length===2)await game.recordResult(id,room.round_number);await refresh();}catch(e:any){setError(`Automatic scoring failed: ${e.message} Use manual judging below; no score has been invented.`);}finally{setBusy(false);}}
  async function manual(playerId:string){const raw=window.prompt("Enter a fair Match Score from 0 to 100. This will be recorded as a manual adjustment.");if(raw===null)return;const n=Number(raw);if(!Number.isInteger(n)||n<0||n>100){setError("Enter a whole number from 0 to 100.");return;}const reason=window.prompt("Reason for manual score correction (required):");if(!reason?.trim())return;try{await game.manualScore(id,room!.round_number,playerId,n,reason);await game.recordResult(id,room!.round_number);await refresh();}catch(e:any){setError(e.message);}}
  const mySubmission=submissions.find(x=>x.player_id===session?.userId);
  const winner=useMemo(()=>{if(scores.length<2)return null;return scores.reduce((a,b)=>a.final_score>b.final_score?a:b);},[scores]);
  return <Shell><Link to={`/room/${id}`} className="back"><ArrowLeft size={16}/> Room lobby</Link>{error&&<ErrorLine message={error}/>}<div className="game-top"><div><div className="eyebrow">ROUND {room?.round_number||1}</div><h1>{room?.status==="results"?"Round results":"Describe what you see."}</h1></div>{room?.status==="playing"&&<div className={`timer ${seconds<15?"urgent":""}`}><span>{String(Math.floor(seconds/60)).padStart(2,"0")}:{String(seconds%60).padStart(2,"0")}</span><small>TIME LEFT</small></div>}</div>{challenge&&<div className="game-layout"><div className="image-panel"><img src={challenge.image_url} alt="The shared challenge photograph"/><div className="image-caption"><ImageIcon size={15}/> Shared challenge · {challenge.difficulty||"Challenge"}</div></div><div className="prompt-panel panel"><div className="panel-title"><h2>Your description</h2><span className="muted small">{me?.name||"Player"}</span></div>{room?.status==="playing"?<><textarea value={prompt} onChange={e=>setPrompt(e.target.value.slice(0,500))} disabled={submitted||busy} placeholder="Describe this image as accurately as possible..."/><div className="input-meta"><span>{prompt.length}/500 characters</span>{submitted&&<span className="success-text"><Check size={14}/> Submitted</span>}</div><button className="button primary full" onClick={submit} disabled={!prompt.trim()||submitted||busy}>{submitted?"Prompt submitted":busy?"Submitting…":"Submit prompt"}</button><p className="muted small">{submissions.length}/2 players submitted. Your prompt stays private until the reveal.</p></>:room?.status==="results"?<div className="result-prompts">{submissions.map(s=><div key={s.id}><b>{players.find(p=>p.id===s.player_id)?.name||"Player"}</b><p>{s.prompt}</p></div>)}</div>:<p className="muted">Waiting for the host to start.</p>}</div></div>}{room?.status==="playing"&&isHost&&<div className="panel host-review"><b>Host controls</b><p className="muted small">The host laptop runs AI scoring after both prompts are locked.</p>{submissions.length===2&&<button className="button primary" disabled={busy} onClick={async()=>{await game.finishRound(id,room.round_number);await refresh();}}>{busy?"Working…":"Reveal submissions"}</button>}</div>}{room?.status==="results"&&<div className="panel results-panel"><div className="winner"><Trophy size={23}/><div><div className="eyebrow">ROUND WINNER</div><h2>{winner?players.find(p=>p.id===winner.player_id)?.name||"Winner":"Scores pending"}</h2></div></div>{players.map(p=>{const s=scores.find(x=>x.player_id===p.id);const sub=submissions.find(x=>x.player_id===p.id);return <div className="score-row" key={p.id}><div><b>{p.name}</b><p className="muted small">{sub?.prompt||"No prompt submitted"}</p>{s?.breakdown&&<div className="breakdown">{Object.entries(s.breakdown).map(([k,v])=><span className={v?"hit":"miss"} key={k}>{v?"✓":"–"} {k}</span>)}</div>}</div><strong>{s?.final_score??"—"}<small>/100</small></strong>{isHost&&<button className="text-button" onClick={()=>manual(p.id)}>Manual score</button>}</div>;})}{isHost&&<><div className="model-line">{modelReady?<Check size={15}/>:<CircleHelp size={15}/>} {modelStatus}</div><button className="button secondary" onClick={runJudging} disabled={busy||scores.length>0}>{busy?"Scoring…":"Run AI scoring on host laptop"}</button><p className="muted tiny">CLIP calibration is a game heuristic, not a scientific accuracy percentage. Manual scores are logged.</p></>}</div>}</Shell>;
}

function Leaderboard(){const [rows,setRows]=useState<any[]>([]);const [error,setError]=useState("");useEffect(()=>{game.getLeaderboard().then(setRows).catch(e=>setError(e.message));},[]);return <Shell><Link to="/" className="back"><ArrowLeft size={16}/> Home</Link><div className="eyebrow">DEVFEST BOOTH</div><h1>Leaderboard</h1><p className="muted">Ranked by wins, then average Match Score.</p>{error&&<ErrorLine message={error}/>}<div className="panel table-wrap"><table><thead><tr><th>#</th><th>Player</th><th>Games</th><th>Wins</th><th>Losses</th><th>Avg. score</th></tr></thead><tbody>{rows.map((r,i)=><tr key={r.player_name}><td>{i+1}</td><td><b>{r.player_name}</b></td><td>{r.games_played}</td><td>{r.wins}</td><td>{r.losses}</td><td>{Number(r.average_score).toFixed(1)}</td></tr>)}{!rows.length&&<tr><td colSpan={6} className="empty">No completed games yet.</td></tr>}</tbody></table></div></Shell>;}

export default function App(){return <>{/* Routes are intentionally hash-based for GitHub Pages compatibility. */}<AppRoutes/></>}
function AppRoutes(){return <Routes>
  <Route path="/" element={<Landing/>}/>
  <Route path="/create" element={<Create/>}/>
  <Route path="/join" element={<Join/>}/>
  <Route path="/room/:id" element={<RoomPage/>}/>
  <Route path="/play/:id" element={<PlayPage/>}/>
  <Route path="/leaderboard" element={<Leaderboard/>}/>
  <Route path="*" element={<Landing/>}/>
</Routes>;}
