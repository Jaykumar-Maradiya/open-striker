# OPERATION STRIKE

A browser-based 3D military multiplayer tactical shooter built with **TypeScript**, **Three.js**, **Rapier 3D**, **Vite**, **Node.js**, **Socket.IO**, and **PostgreSQL** (with zero-cost local JSON persistence fallback).

## Features

- **Two Dedicated Multiplayer Modes**:
  1. **Online Multiplayer (Play With Friends Anywhere)**: Create private invite-only rooms with unique Room IDs, 6-character invitation codes, and shareable direct join links (`?mode=online&code=XXXX`). Includes real-time Lobby with character selection, team switching, Ready/Not Ready, live host settings (map, mode, max players, duration, score limit, friendly fire ON/OFF, AI bots), player kick, reconnect grace period, and authoritative server-side hit validation.
  2. **Local Multiplayer (Wi-Fi / Mobile Hotspot — Zero Internet Required)**: Dedicated local LAN host server (`npm run host:local`) bound to `0.0.0.0`, automatic LAN IPv4 detection, offline scannable QR code generation, local network discovery, manual IP/port connection with live connectivity diagnostics, and full local host controls.
- **FPS & TPS Camera Switching (`V`)**: Switch seamlessly between First-Person (with animated 3D weapon viewmodel and sniper scope ADS) and over-the-shoulder Third-Person (with wall-collision avoidance and full articulated operator visibility).
- **15 Playable Military Operators (Character Shop)**: Default Soldier (free), Desert Ranger, Shadow Operative, Arctic Warrior, Jungle Commando, Urban Assault, Heavy Gunner, Sniper Elite, Special Forces, Navy SEAL, Ghost Recon, Combat Medic, Demolition Expert, Cyber Soldier, and Legendary Commander — with distinct 3D silhouettes, interactive 3D preview (drag rotate, zoom, victory pose), rarity tiers, Operation Coins unlocking, L1–L5 upgrades, 11-slot cosmetics, separate Character Mastery, and drop-in **Blender GLB/GLTF + Mixamo AnimationMixer** loader hook (`CharacterConfig.modelUrl`).
- **12 Weapons (Weapon Shop & Gunsmith)**: Assault Rifle, SMG, Sniper, Shotgun, LMG, Pistol, Revolver, Grenade Launcher, Rocket Launcher, Energy Rifle, and Special Railgun with L1–L5 upgrades, attachments, skins, and mastery.
- **4 Playable 3D Maps**: FOB Ironridge (Military Base), Kharak Dunes (Desert Battlefield), Pinecrest Outpost (Forest Battlefield), and Sector 7 Downtown (Urban Combat Zone).
- **Desktop & Mobile Controls**: Keyboard/mouse pointer lock plus responsive virtual joystick, touch-drag camera look, and touch-friendly action buttons.
- **Profiles & Leaderboard**: Salted `scrypt` password hashing, HMAC-SHA256 signed tokens, PostgreSQL persistence (`server/src/db/schema.sql`), and zero-cost local JSON fallback.

---

## Project Structure

```text
operation-strike/
├── shared/     # Shared TypeScript types, 12 characters, 5 weapons, 4 maps, shared AABB/raycast collision
├── server/     # Node.js + Express + Socket.IO authoritative game server (Online & Local LAN Host modes)
├── client/     # Vite + Three.js + Rapier 3D frontend, online/local transports, offline QR, Lobby, HUD, mobile controls
├── .env.example
├── package.json
└── TODO.md
```

---

## Setup & Exact Run Commands

### 1. Install Dependencies & Build
```bash
npm install
npm run build
```

### 2. Start ONLINE Multiplayer Server (Development or Production)
- **Development (Online server on `:3001` + Vite client on `:5173`)**:
  ```bash
  npm run dev
  ```
- **Production (serves built game + Online multiplayer on `:3001`)**:
  ```bash
  npm run build
  npm start
  ```
Open **http://localhost:5173** (dev) or **http://localhost:3001** (production) → **Multiplayer → Online Multiplayer → Create Private Room**, then copy the Invitation Code or Shareable Link for friends!

### 3. Start LOCAL Multiplayer Host Server (Wi-Fi / Mobile Hotspot)
To play with friends on the same Wi-Fi network or mobile hotspot **without needing internet access**:

1. Make sure the client is built once (`npm run build`).
2. Start the Local LAN Host Server on the host computer:
   ```bash
   # Production local host (default port 3002, binds to 0.0.0.0)
   npm run host:local

   # Or development watch mode
   npm run dev:local
   ```
3. The terminal prints all detected LAN IPv4 addresses, for example:
   ```text
   Local Browser : http://localhost:3002
   Friends on same Wi-Fi / Hotspot connect to:
     -> http://192.168.43.10:3002
   ```
4. The host opens `http://localhost:3002` (or their LAN URL) → **Multiplayer → Local Multiplayer → Host Local Game**, configures the map/rules, and clicks **Create Local Room**.
5. Friends connected to the same Wi-Fi or hotspot either:
   - **Scan the offline QR code** shown in the host's Lobby, OR
   - Open `http://<HOST_LAN_IP>:3002` in their browser, OR
   - Go to **Multiplayer → Local Multiplayer → Join Using IP Address** and enter `<HOST_LAN_IP>:3002`.

> **Firewall Tip (Windows/macOS/Linux)**: If friends cannot reach `http://<HOST_LAN_IP>:3002`, allow inbound TCP port `3002` (Node.js) in your OS firewall for Private/Local networks.

### 4. Mobile Hotspot Technical Limitations
Normal web browsers (Chrome, Safari, Firefox on Android/iOS) **cannot** open raw TCP/UDP listening sockets, run a Node.js server in the background, or freely scan arbitrary LAN subnets. Therefore:
- **Recommended Hotspot Setup**: Turn on your phone's Mobile Hotspot, connect a laptop/PC to that hotspot, run `npm run host:local` on the laptop/PC, and have the hotspot phone + all other phones/PCs join using the printed LAN IP or QR code.
- **Android Power-User Alternative**: On Android, you can run `npm run host:local` inside **Termux** (with Node.js installed) directly on the hotspot phone, then open `http://localhost:3002` in the phone's browser while friends connect to the phone's hotspot gateway IP (commonly `192.168.43.1:3002`).
- Local gameplay is **never** silently routed through an internet server; the Local transport connects directly to the host's LAN IP and verifies `/api/local/info` reports `scope: "local"`.

### 5. Run Automated Tests
```bash
npm test
```

---

## Environment Variables

Copy `.env.example` to `.env`:

| Variable | Default | Description |
| --- | --- | --- |
| `SERVER_SCOPE` | `online` | `online` for public/private online server, `local` for LAN host |
| `PORT` | `3001` (`3002` for local) | HTTP & Socket.IO server port |
| `LOCAL_PORT` | `3002` | Port used by `npm run host:local` |
| `HOST` | `0.0.0.0` | Network interface to bind (`0.0.0.0` exposes to LAN) |
| `CLIENT_ORIGIN` | `*` | Allowed CORS origin |
| `AUTH_SECRET` | dev fallback | Strong random secret for signing auth tokens |
| `DATABASE_URL` | *(empty)* | Optional PostgreSQL connection string (blank = zero-cost local JSON) |
| `VITE_SERVER_URL` | *(auto)* | Optional explicit Online backend URL for Vite client |

---

## Controls

### Desktop
- **W / A / S / D**: Move • **Shift**: Sprint • **Space**: Jump • **C / Ctrl**: Crouch
- **Mouse**: Aim • **Left Click**: Shoot • **Right Click**: ADS • **R**: Reload
- **1 / 2 / 3 / Scroll**: Switch Weapons • **V**: Toggle FPS/TPS • **Tab**: Scoreboard • **Esc**: Pause

### Mobile
- **Left Virtual Joystick**: Move & Sprint • **Right Screen Drag**: Look / Aim
- **Touch Buttons**: `FIRE`, `ADS`, `JUMP`, `CRCH`, `RLD`, `FPS/TPS`, `WPN`, `MENU`


---

## Player Progression, Operation Coins (OC) Economy, Weapon Shop & Gunsmith

### 1. Player Level, XP & Career Progression
- Unlimited progressive XP leveling (`xpRequiredForNextLevel()` in `shared/src/data/economy.ts`) with military rank titles and milestone coin rewards.
- Authoritative XP awards per match: Normal Kill (`100 XP`), Headshot Kill (`150 XP`), Assist (`40 XP`), Match Victory (`250 XP`), Match Participation (`50 XP`), MVP Award (`300 XP`), Objective Capture (`100 XP`), Objective Defense (`75 XP`).
- Persistent career statistics: kills, deaths, headshots, assists, wins/losses, MVP awards, accuracy, best kill streak, 8-axis Skill Ratings, weapon mastery, and match history.

### 2. Operation Coins (OC) & Authoritative MVP 1.5x Multiplier
- New accounts start with **500 OC** and the starter **M9A3 Sidearm** (`pistol`).
- Match OC rules: Normal Kill = `10 OC`, Headshot Bonus = `+5 OC` (`15 OC` total), Assist = `3 OC`, Match Victory = `50 OC`, Match Participation = `10 OC`, Objective Capture = `15 OC`, Objective Defense = `10 OC`.
- **MVP Bonus**: The single match MVP receives a **1.5× multiplier** on their eligible base kill earnings (rounded to a whole number, applied once per match).
- All coins, purchases, upgrades, and match rewards are server-authoritative with idempotency protection (`matchId:userId` uniqueness) and non-negative balance validation. Local LAN/Hotspot matches compute and display match summaries without crediting unverified coins to online accounts.

### 3. Weapon Shop (12 Weapons), Gunsmith Upgrades & Mastery
- **12 Weapons** across Assault Rifle, SMG, Sniper, Shotgun, LMG, Pistol, Revolver, Grenade Launcher, Rocket Launcher, Energy Rifle, and Special Railgun classes with live rotating 3D previews.
- **Gunsmith Upgrades (Levels 1–5)** & **Tactical Attachments** (Optic, Muzzle, Barrel, Magazine, Underbarrel) apply real combat stat deltas (`computeEffectiveWeaponStats()`) on both server and client, with Before → After stat comparisons.
- **Cosmetic Weapon Skins** are strictly visual and separate from gameplay stats.
- **Weapon Mastery & Combat Challenges** track per-weapon kills, headshots, accuracy, wins, and claimable OC/XP rewards.

### 4. Character Shop (15 Operators), Upgrades (1–5), Cosmetics (11 Slots) & Character Mastery
- **15 Unique Military Characters** priced in **Operation Coins (OC)** across Default (`Free`), Common (`300 OC`), Rare (`700 OC`), Epic (`1,200 OC`), and Legendary (`2,000 OC`) rarities, with interactive 3D preview (drag/button rotate, zoom, idle/victory pose) and rarity filters.
- **Character Upgrades (Levels 1–5)** across 6 categories (`Ballistic Armor`, `Mobility`, `Sprint Endurance`, `Health Recovery`, `Tactical Handling`, and cosmetic `Special Appearance`) costing `200 / 400 / 700 / 1,000 OC` with strict competitive caps (max 8% armor reduction, max +6% mobility, zero weapon damage bonus) and standardized ranked mode support.
- **Character Customization (11 Cosmetic Slots)**: Helmet, Headgear, Vest, Uniform, Gloves, Boots, Backpack, Shoulder, Face, Skin, and Emblem — saved per character, previewed live in 3D, and synchronized across multiplayer clients.
- **Separate Character Mastery & Challenges**: Character XP (`+50` participation, `+20` kill, `+30` headshot, `+100` victory, `+40` objective) is tracked independently from Player XP, Weapon XP, and OC.
- **Database Schema**: 8 dedicated PostgreSQL character tables in `server/src/db/schema.sql` (`character_catalog`, `player_characters`, `character_upgrades`, `character_cosmetics`, `player_character_cosmetics`, `character_mastery`, `character_challenges`, `character_transactions`) with per-user concurrency locks preventing duplicate charges and negative balances.

### 5. Graphics Settings, Auto Device Detection, Adaptive Performance & Controls
- **Auto Device Detection**: Defaults new players to **Auto** graphics, scoring WebGL version, max texture size, MSAA/float extensions, optional CPU/RAM/GPU tier, and touch vs fine-pointer capabilities to recommend Low, Medium, or High without relying on user-agent detection alone.
- **Real Rendering & Optimization**: Low/Medium/High presets and 16 Advanced Graphics options control render resolution scaling (50–100%), dynamic shadow maps (Off/512/1024/2048), lighting & fill lights, procedural texture resolution (64/128/256px + anisotropy), instanced vegetation density, view distance/fog, pooled impact sparks, post-processing/bloom, and FPS limit pacing (30/45/60/90/120/Unlimited).
- **Adaptive Graphics & Live FPS Monitor**: Optional combat-safe Adaptive Graphics with 10s cooldown & gradual step-down plus a lightweight real-time Performance Monitor overlay (Current/Avg/Min FPS, Frame Time ms, Profile, Resolution %).
- **Controls, Aim, Movement & Drag-and-Drop Mobile HUD**: Full 20-action PC key remapping with conflict detection, Gamepad API support, Hold/Toggle Sprint/Crouch/Aim, Auto Sprint, Prone (`Z`), Melee (`V`), Grenade (`G`), Auto-Vault, separate PC/Touch/Gamepad sensitivities, FPS/TPS FOV, Accessibility filters, and an interactive **Customize HUD** drag-and-drop touch editor (with Left-Handed & Floating Joystick modes). Portable control/aim/HUD preferences sync to player accounts while keeping graphics profiles device-adaptive.
