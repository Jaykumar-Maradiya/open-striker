# OPERATION STRIKE - Development Checklist

- [x] Phase 1: Initialize monorepo (`shared`, `server`, `client`), configs, and dependencies
- [x] Phase 2: Shared data models (12 characters, 5 weapons, 4 maps, network types, shared raycast/AABB collision)
- [x] Phase 3: Backend server (Express, Socket.IO, authoritative GameRoom, RoomManager, matchmaking, rate limiting, auth, PostgreSQL + local JSON fallback)
- [x] Phase 4: Client 3D core engine (Three.js scene, renderer, graphics presets, Rapier3D physics, InputManager)
- [x] Phase 5: Player controller, FPS/TPS camera switching (`V`), weapon system (5 weapons), shooting, effects
- [x] Phase 6: Character system (12 selectable operators, GLB/Mixamo loader hook + articulated tactical 3D models & animations)
- [x] Phase 7: 4 playable 3D maps (Military Base, Desert Battlefield, Forest Outpost, Urban Combat) + AI bots + Audio synthesizer
- [x] Phase 8: Tactical military UI menus, HUD, minimap, kill feed, scoreboard, settings, profile, mobile touch controls
- [x] Phase 9: Build, typecheck, automated backend tests, live browser & multiplayer verification, README documentation
