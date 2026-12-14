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

- Node.js 22+
- A Minecraft Java Edition account
- Minecraft Java Edition 1.21.x through 26.3 (protocol coverage follows the pinned PrismarineJS protocol/data commits)\n- A server that accepts the account and client version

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
| `MC_VERSION` | no | auto | Protocol version; auto-detected when unset |
| `AUTH_CACHE_DIR` | no | `.auth` | Persistent directory for Microsoft auth cache |
| `AUTO_RECONNECT` | no | `true` | Set to `false` to disable reconnect |

Start:

```bash
npm start
```

On first Microsoft login, follow the device-code instructions printed by the authentication flow. Keep `.auth/` on persistent storage in Pelican so you do not need to authenticate every restart. Never publish or share this folder.

## Console commands

- Type a message to send it to Minecraft chat.
- Type `/spawn`, `/home`, or another slash command to send it as a server command.
- `:status` — show connection state.
- `:reconnect` — reconnect manually.
- `:help` — show help.
- `:quit` — stop the bot.

## Notes

Ownflayer does not depend on Mineflayer. Version 0.1 uses the maintained `minecraft-protocol` package for packet encoding, encryption, and Microsoft authentication instead of reimplementing the Minecraft wire protocol and account authentication from scratch. Ownflayer owns the bot lifecycle, console interface, event handling, and reconnect policy.

The first release targets Java Edition. The protocol dependency and minecraft-data are pinned to upstream development commits containing 26.3 support because the corresponding changes are not yet available in the published npm release. This is intentionally pinned to exact commits for reproducible installs; update both pins together after upstream releases. Bedrock is not supported.
