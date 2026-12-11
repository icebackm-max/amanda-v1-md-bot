# AMANDA-V1-MD WhatsApp Bot

A Node.js WhatsApp automation bot built with Baileys. It includes an illustrated menu, AI chat integration, group administration, utility tools, and persistent data storage.

## Current implementation

- WhatsApp pairing through a phone-number pairing code or QR (depending on environment configuration).
- Automatic reconnection and persistent authentication on the Render disk.
- Visual `!menu` image with the active command list.
- AI assistant through `!ai <question>`.
- Group administration: member moderation, group settings, invite links, warnings, anti-link, AFK.
- Utility commands: calculator, weather, dictionary, text transforms, encoding, converters, random tools, date helpers, and more.
- Commands not yet implemented are not shown as active.

The 450-command target is the project roadmap, not a claim that all 450 commands are already implemented. Integrations requiring external credentials are enabled only when configured.

## Commands

Use `!menu` to see the current visual menu. Default prefix: `!`.

## Deploy on Render

1. Create a new Blueprint from this repository, or connect the existing Render service to the repository.
2. Ensure the service is a **Background Worker** (not a web service).
3. Keep the persistent disk mounted at `/var/data`.
4. Set the required environment variables below.
5. Deploy and open the worker logs to retrieve the WhatsApp pairing code.
6. On the phone that will link the bot, open WhatsApp → Linked devices → Link with phone number and enter the code.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `OWNER_NUMBER` | Yes | Bot owner's number in international format, digits only |
| `PAIRING_NUMBER` | Yes for pairing-code login | WhatsApp number to link, digits only |
| `AI_API_KEY` | Optional | API key for AI responses |
| `AI_MODEL` | Optional | Model name; default is `gpt-4.1-mini` |
| `BOT_PREFIX` | No | Command prefix; default `!` |
| `BOT_NAME` | No | Display name |
| `AI_AUTO_REPLY` | No | Set `true` to enable private-chat auto replies; default `false` |
| `ALLOW_GROUP_AI` | No | Set `true` to allow AI commands in groups; default `false` |
| `AUTH_DIR` | No | Session directory; Render default is `/var/data/auth` |
| `DATA_DIR` | No | Data directory; Render default is `/var/data/data` |

Legacy `OPENAI_API_KEY` and `OPENAI_MODEL` are still accepted as fallback names.

**Never commit API keys or WhatsApp session files.** Keep the Render disk persistent; deleting it requires pairing again.

## Local development

Requires Node.js 20 or newer.

```bash
npm install
npm start
```

Run syntax checks:

```bash
npm run check
node --check commands-extra.js
```

## Notes

- The bot uses Baileys, which connects through WhatsApp Web. It is an unofficial integration and WhatsApp may change compatibility or restrict accounts using automated clients. Use responsibly and do not send unsolicited bulk messages.
- Group moderation commands require the bot to have the appropriate admin permissions.
- AI requests require a valid API key and may incur provider charges.
- Render's free instances do not provide the same always-on guarantees or persistent-disk features as paid configurations. Select a plan that supports the persistent disk configured in `render.yaml`.
