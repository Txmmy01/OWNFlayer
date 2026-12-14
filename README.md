# Ownflayer

A lightweight Minecraft Java client focused on stable connections and console chat. Designed to run as a Node.js process in a Pelican Panel container.

## Current scope (0.1.0)

- Microsoft account authentication (device-code flow handled by the protocol auth library)
- Join / leave events
- Automatic reconnect with exponential backoff
- Chat output in the process console
- Send chat messages and slash commands from the console
- Graceful shutdown on SIGINT / SIGTERM

## Requirements

- Node.js 22–26
- A Minecraft Java Edition account
- Minecraft Java Edition 1.21.x through 26.3 (protocol coverage depends on the pinned protocol/data packages; live-server testing is still required)
- A server that accepts the account and client version

## Install

```bash
npm install
```

Set these environment variables in Pelican:

| Variable | Required | Default | Description |
|---|---|---|---|
| `MC_HOST` | yes | — | Minecraft server address |
| `MC_PORT` | no | `25565` | Minecraft server port |
| `MC_USERNAME` | yes | — | Microsoft account email |
| `MC_VERSION` | no | auto | Protocol version, e.g. `1.21.4`; auto-detected when unset or `auto` |
| `AUTH_CACHE_DIR` | no | `.auth` | Persistent directory for Microsoft auth cache |
| `AUTO_RECONNECT` | no | `true` | `false`, `0`, `no` or `off` disable reconnect |

Start:

```bash
npm start
```

Pelican startup command:

```bash
if [ ! -d node_modules ]; then npm install --omit=dev || exit 1; fi
node src/index.js
```

The bot keeps running when the console has no stdin (EOF). Stop it with the panel's stop button (SIGTERM) or `:quit`.

On first Microsoft login, follow the device-code instructions printed by the authentication flow. Keep `.auth/` on persistent storage in Pelican so you do not need to authenticate every restart. Never publish or share this folder.

## Console commands

- Type a message to send it to Minecraft chat.
- Type `/spawn`, `/home`, or another slash command to send it as a server command.
- `:status` — show connection state.
- `:reconnect` — reconnect manually.
- `:help` — show help.
- `:quit` — stop the bot.

Messages over 256 characters and messages containing `§` or control characters are refused locally. Vanilla commands with message arguments (`/msg`, `/tell`, `/w`, `/say`, `/me`, `/teammsg`, `/tm`) use the signed-command packet family on 1.20.5+.

## Notes

Ownflayer does not depend on Mineflayer. It uses `minecraft-protocol` for packet encoding, encryption, and Microsoft authentication. Ownflayer owns the bot lifecycle, console interface, event handling, chat output, and reconnect policy.

The protocol and data dependencies use the `@wp2508` compatibility forks (`minecraft-protocol` 1.69.9 and `minecraft-data` 3.111.8) because the official package releases do not yet include all of 26.2/26.3. These are third-party forks, not official PrismarineJS releases, and the protocol fork handles Microsoft authentication. Review their source before use. The fork's 1.21.7 schema is stale; Ownflayer selects the 1.21.8 serializer for 1.21.7, which shares protocol ID 772. Commit `package-lock.json` before production deployment so transitive dependencies are pinned.

Chat signing is disabled (`disableChatSigning`), so servers with `enforce-secure-profile=true` will refuse chat messages from this client. Bedrock is not supported.
