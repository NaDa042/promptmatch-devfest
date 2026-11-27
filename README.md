# PromptMatch — GDG DevFest 2026

A React + TypeScript two-player image-description game. The frontend is a static Vite site for GitHub Pages; Supabase provides authentication, room state, persistence and Realtime; the host browser performs local CLIP inference.

## Important implementation notes

This repository is a working starter implementation, not a claim that a live Supabase project or a real two-laptop deployment has already been configured or tested. You must create the Supabase project, apply the SQL, set environment secrets, and run the end-to-end checks below before using it at the booth.

**AI scoring note:** The scoring module uses the documented Transformers.js CLIP model classes to extract independent image and text projection embeddings, computes cosine similarity, and calibrates against per-image weak/strong reference descriptions. It does not use a two-player softmax. This API path is based on Hugging Face's Transformers.js CLIP model documentation, but must still be executed and benchmarked with the actual model files and host laptop before the event. Do not describe the Match Score as scientific accuracy.

## Stack

- React 18, TypeScript, Vite
- React Router HashRouter-compatible navigation (hash URLs)
- Supabase anonymous auth, Postgres RPCs, RLS and Realtime
- Transformers.js with `Xenova/clip-vit-base-patch32`, WASM / quantized configuration
- GitHub Actions + GitHub Pages

## 1. Run locally

Requirements: Node.js 20+ and npm.

```bash
npm install
cp .env.example .env
```

Create a Supabase project, then fill `.env`:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
VITE_BASE_PATH=/
```

The browser key is the Supabase publishable/anon key only. **Never put a service-role key in `.env` or frontend code.**

In Supabase:
1. Enable **Anonymous Sign-Ins** under Authentication → Providers.
2. Open SQL Editor and run `supabase/migrations/001_initial_schema.sql`.
3. Run `supabase/seed.sql`.
4. In Database → Replication / Publications, confirm `rooms`, `room_players`, `submissions`, and `scores` are in `supabase_realtime` (the migration attempts to add them).
5. Check that anonymous users can authenticate and that RLS policies are enabled.

Then:

```bash
npm run dev
```

Open the local URL in two separate browser profiles/devices to test.

## 2. GitHub Pages deployment

1. Push this project to a GitHub repository; the default branch should be `main`.
2. In repository Settings → Secrets and variables → Actions, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. In Settings → Pages, set **Build and deployment** to **GitHub Actions**.
4. Push to `main` or run the Deploy workflow manually.
5. Your site will be published at `https://YOUR_USERNAME.github.io/YOUR_REPOSITORY/`.

The workflow sets `VITE_BASE_PATH` to the repository subpath. Hash-based URLs avoid server-side route rewrites.

## 3. Add or replace challenge photographs

Edit both:
- `src/lib/challenges.ts` (host challenge picker)
- `supabase/seed.sql` (database challenge rows and judging metadata)

For reliable event use, add your own properly licensed images under `public/challenges/` and use paths such as `/YOUR_REPOSITORY/challenges/photo-01.jpg` only if you intentionally account for the GitHub Pages base path. A safer pattern is to use a relative path resolved with `import.meta.env.BASE_URL`.

For every photograph, tune the matching row in `challenge_judging`:
- `reference_description`
- `weak_description`
- `strong_description`
- `features`: array of `{ "key", "label", "weight", "terms" }`

The weights should sum to 100. Add accepted synonyms. Check every feature term against the actual photograph. The starter metadata is illustrative and must be reviewed against the actual chosen image.

## 4. Game operation

1. Host opens the site and selects Create a room.
2. Player 2 opens the same site and joins with the six-character code.
3. Host selects a challenge and starts the round.
4. Both players submit separately. Their prompts are private until reveal.
5. Host reveals once both submissions are in (or the deadline has passed).
6. On the host laptop, select **Run AI scoring on host laptop**. If CLIP inference fails, use **Manual score** and enter a score plus a reason.
7. Use the lobby controls to reset the duel and invite the next opponent.

## 5. Before DevFest: required verification

- [ ] Run `npm run typecheck` and `npm run build`.
- [ ] Test two independent devices/browser profiles against the deployed URL.
- [ ] Verify a full room lifecycle, including both players, refresh/reconnect and repeated duels.
- [ ] Verify RLS: an unrelated anonymous user cannot read room details, prompts or scores.
- [ ] Verify prompt privacy before reveal with a second account.
- [ ] Verify timer deadline enforcement on the database, not only the client.
- [ ] Confirm manual judging audit rows are written.
- [ ] Confirm leaderboard results are recorded. The host must call the `record_promptmatch_result` RPC after both scores are saved; integrate this into the event's scoring/reveal flow before production use.
- [ ] Test CLIP model download, exact API output, calibrated scores, CPU/WASM speed and memory on the Intel i5-10210U / 8 GB laptop.
- [ ] Verify all 10 challenge photos and their private judging rubrics are correct.
- [ ] Test brief network loss and recovery.

## Known limitations to address before public event use

- The included starter SQL contains the room, player, prompt, scoring, audit and leaderboard structures, but the leaderboard requires the host to call `record_promptmatch_result` after both player scores are present. Wire that call into the host scoring flow for production.
- Reusable-duel lifecycle is intentionally conservative: reset retains the host and removes Player 2. The next opponent must rejoin.
- Presence is used for channel tracking in the helper, while the room UI currently shows realtime connection state rather than a robust per-player heartbeat. Add a presence roster/heartbeat before relying on it as an exact player-online indicator.
- The initial challenge photos use remote Unsplash image URLs for easy replacement. Download and store licensed final event images locally for predictable booth connectivity.
- The rubric matcher is a transparent keyword/synonym baseline with simple negation handling, not a language model. Review terms per image and expand synonym coverage. Do not rely on it as a perfect semantic judge.
- The scoring path now uses `CLIPVisionModelWithProjection` and `CLIPTextModelWithProjection` for independent image/text embeddings, caches the image embedding per challenge, and computes cosine similarity. Verify the model's ONNX weight variant and actual CPU/WASM performance on the host laptop before event use.

## Security

- No service-role secret is used in the frontend.
- Room state and prompt submissions are written through security-definer RPCs.
- Room reads are member-scoped; challenge judging metadata is host-only.
- Before a public event, perform a dedicated RLS review and test anonymous-user edge cases. Security-definer functions should be reviewed by a Supabase/Postgres developer before production.
