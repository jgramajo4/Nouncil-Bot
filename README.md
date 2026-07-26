# Nouncil Bot

Handles Nouncilor onboarding (wallet capture + attestation + role grant) and
automatic role removal based on the participation stats from
https://nouncil.up.railway.app.

## Setup

1. Create a Discord application + bot at https://discord.com/developers/applications
   - Enable it, invite it to your server with `Manage Roles`, `Send Messages`,
     and permission to DM users. Its role must sit **above** the Nouncilor
     role in Server Settings > Roles.
2. `cp .env.example .env` and fill in:
   - `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_GUILD_ID`
   - `NOUNCILOR_ROLE_ID`, `ADMIN_ROLE_ID`, optionally `LOG_CHANNEL_ID`,
     `NOUNCIL_APPLY_CHANNEL_ID`
3. Register the slash command (one-time, or after changing it):
   `npm install && npm run deploy-commands`

## Deploy — pick one

### Option A: Self-hosted with Docker (recommended if you already run a homelab/VPS)

```
docker compose up -d --build
```

This builds the image, mounts a named volume at `/app/data` so the SQLite
file survives restarts and rebuilds, and sets `restart: unless-stopped` so it
comes back after a host reboot. Logs: `docker compose logs -f`.

### Option B: Railway

1. Push this repo to GitHub, then in Railway: **New Project → Deploy from
   GitHub repo**. Railway detects the `Dockerfile` automatically.
2. Add all the variables from `.env.example` under the service's **Variables** tab.
3. Attach a **Volume** mounted at `/app/data` (Railway dashboard → your
   service → Settings → Volumes) — without this the SQLite file resets on
   every redeploy.
4. Deploy. Railway restarts the service automatically on crash per `railway.json`.

## Usage

- A mod runs `/onboard-nouncilor @user` after a poll passes.
- The bot DMs the user a "Start Onboarding" button.
- The user clicks it, submits their preferred ETH address in a modal (this is
  just where a future on-chain Nouncil membership NFT would be sent — no
  signature or ownership proof is collected), then confirms the 70%
  participation attestation via a button. The Nouncilor role is granted
  on confirmation.
- Every day at 09:00 (configurable via `CHECK_CRON`), the bot checks
  `/api/public/v1/nouncil/members` for every active Nouncilor:
  - Skips anyone with fewer than `MIN_ELIGIBLE_POLLS` (default 10) eligible polls.
  - Below `PARTICIPATION_REMOVE_THRESHOLD` (default 70%): removes the role,
    DMs them, and marks them `removed` in the DB — no automatic re-add; they
    need a new vote to regain the role.
  - Below `PARTICIPATION_WARN_THRESHOLD` (default 75%) but above the remove
    line: sends a one-time warning DM.

## Data

SQLite file (`nouncil.db` by default) with one table, `nouncilors`, tracking
wallet address, attestation/grant timestamps, and removal history.

## Contributing

GPL-3.0 licensed — PRs and forks welcome. If you pick this up, the main things
to know are in `src/index.js` (onboarding flow) and `src/cron.js`
(participation enforcement); both are intentionally small and dependency-light.
