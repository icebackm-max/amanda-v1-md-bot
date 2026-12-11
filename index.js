import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import { create, all } from 'mathjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import sharp from 'sharp';
import { registerExtraCommands } from './commands-extra.js';

const math = create(all, { number: 'number', precision: 14 });
const BOT_NAME = process.env.BOT_NAME || 'AMANDA-V1-MD';
const PREFIX = process.env.BOT_PREFIX || '!';
const AUTH_DIR = process.env.AUTH_DIR || './auth_info';
const DATA_DIR = process.env.DATA_DIR || './data';
const OWNER_NUMBER = (process.env.OWNER_NUMBER || '').replace(/\D/g, '');
const PAIRING_NUMBER = (process.env.PAIRING_NUMBER || '').replace(/\D/g, '');
const AI_API_KEY = process.env.AI_API_KEY || process.env.OPENAI_API_KEY || '';
const AI_MODEL = process.env.AI_MODEL || process.env.OPENAI_MODEL || 'gpt-4.1-mini';
const AI_AUTO_REPLY = process.env.AI_AUTO_REPLY === 'true';
const ALLOW_GROUP_AI = process.env.ALLOW_GROUP_AI === 'true';

await fs.mkdir(AUTH_DIR, { recursive: true });
await fs.mkdir(DATA_DIR, { recursive: true });

const DB_FILE = path.join(DATA_DIR, 'amanda-data.json');
let db = { warnings: {}, antiLink: {}, afk: {}, counters: {} };

async function loadDb() {
  try {
    const parsed = JSON.parse(await fs.readFile(DB_FILE, 'utf8'));
    db = { ...db, ...parsed };
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('[DB] Could not load data:', error);
  }
}
async function saveDb() {
  const temp = `${DB_FILE}.tmp`;
  await fs.writeFile(temp, JSON.stringify(db, null, 2));
  await fs.rename(temp, DB_FILE);
}
await loadDb();

const startedAt = Date.now();
const lastAiAt = new Map();
const quotes = [
  'Small steps every day create remarkable change.',
  'Discipline makes progress repeatable.',
  'A calm mind makes better decisions.',
  'Start where you are. Improve as you go.'
];
const jokes = [
  'Why did the developer go broke? Because they used up all their cache.',
  'There are 10 kinds of people: those who understand binary and those who do not.',
  'Why do JavaScript developers wear glasses? Because they do not C#.'
];

const ROADMAP = [
  { name: 'AI & Intelligence', count: 50, areas: 'chat, ask, summarize, explain, rewrite, translate, classify, brainstorm, code help, image prompts, speech-to-text, text-to-speech, memory controls, document Q&A, sentiment, moderation, tutoring, quiz generation, prompt tools, response styles' },
  { name: 'Downloads & Search', count: 50, areas: 'web search, video metadata, audio metadata, image search, link preview, public file fetch, RSS, source lookup, Wikipedia, dictionary, package lookup, GitHub lookup, maps lookup, weather lookup, sports lookup, news lookup, fact checks, URL checks, QR reading, safe link inspection' },
  { name: 'Fun & Entertainment', count: 50, areas: 'jokes, quotes, riddles, trivia, quizzes, word games, number games, dice, coin flips, 8-ball, would-you-rather, truth-or-dare, polls, leaderboard, daily challenge, random facts, compliments, roasts, captions, emoji games' },
  { name: 'Group Management', count: 50, areas: 'welcome, goodbye, rules, group info, admin list, tag all, hidden tag, promote, demote, remove, add, invite link, revoke link, mute, unmute, slow mode, anti-link, anti-spam, anti-flood, warnings, member notes' },
  { name: 'Media & Editing', count: 50, areas: 'sticker creation, sticker conversion, image resize, image crop, image compress, image filters, meme maker, text art, thumbnail, audio trim, audio convert, video trim, video compress, GIF tools, EXIF cleanup, QR generation, QR decode, color tools, PDF utilities, file metadata' },
  { name: 'Owner & Developer', count: 50, areas: 'owner panel, bot status, restart, shutdown, diagnostics, logs, uptime, memory, CPU, disk, environment checks, command stats, usage stats, feature flags, plugin manager, custom commands, backup, restore, safe eval alternatives, update checks' },
  { name: 'Utilities', count: 50, areas: 'calculator, unit conversion, currency, weather, time zones, calendar, reminders, stopwatch, timer, date math, password generator, UUID, barcode, QR, notes, checklist, dictionary, spelling, word count, timezone planner' },
  { name: 'Security & Privacy', count: 50, areas: 'permission checks, privacy settings, anti-link, anti-scam, anti-phishing, spam throttling, flood detection, block list, allow list, audit log, redaction, data export, data deletion, session status, secret checks, admin verification, safe mode, rate limits, abuse reports, consent notices' },
  { name: 'Advanced Automation', count: 50, areas: 'scheduled messages, opt-in reminders, recurring tasks, auto replies, keyword triggers, custom workflows, webhook events, API integrations, queue status, retry controls, analytics, dashboards, multi-language routing, per-group settings, user preferences, command aliases, feature discovery, health checks, backup rotation, automation templates' }
];

const COMMANDS = new Map();
function command(names, description, handler, options = {}) {
  for (const name of names.split(/\s+/).filter(Boolean)) {
    COMMANDS.set(name, { description, handler, ...options });
  }
}
const isOwnerJid = jid => OWNER_NUMBER && jid?.split('@')[0].replace(/\D/g, '') === OWNER_NUMBER;
const jidNumber = jid => (jid || '').split('@')[0].replace(/\D/g, '');
const isGroupJid = jid => jid?.endsWith('@g.us');
const fmtDuration = ms => {
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${d}d ${h}h ${m}m ${sec}s`;
};
const argText = args => args.join(' ').trim();

function helpText() {
  const lines = [...COMMANDS.entries()]
    .map(([name, item]) => `${PREFIX}${name} — ${item.description}`)
    .filter((line, index, all) => all.indexOf(line) === index);
  return `*${BOT_NAME}*\nPrefix: ${PREFIX}\n\n*Working commands (${lines.length} aliases included)*\n${lines.join('\n')}\n\nAI: ${PREFIX}ai <question>\nRoadmap: 450 planned command slots across 9 categories. Planned items are not advertised as active until implemented.`;
}

async function askAI(prompt, context = 'private chat') {
  if (!AI_API_KEY) return 'AI is not configured yet. Add AI_API_KEY in Render Environment.';
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${AI_API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: AI_MODEL,
      temperature: 0.7,
      max_tokens: 700,
      messages: [
        { role: 'system', content: `You are ${BOT_NAME}, a helpful WhatsApp assistant. Be concise, accurate, safe, and friendly. Context: ${context}. If uncertain, say so.` },
        { role: 'user', content: prompt.slice(0, 6000) }
      ]
    }),
    signal: AbortSignal.timeout(30000)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || `AI request failed (${response.status})`);
  return data.choices?.[0]?.message?.content?.trim() || 'I could not generate a response.';
}

command('menu help commands', 'Show the visual command menu', async ({ sock, chat, message, reply }) => {
  try {
    const artwork = await fs.readFile(path.join(process.cwd(), 'assets', 'menu.svg'));
    const image = await sharp(artwork).png().toBuffer();
    await sock.sendMessage(chat, { image, caption: helpText() }, { quoted: message });
  } catch (error) {
    console.error('[MENU] Could not render menu image:', error);
    await reply(helpText());
  }
});
command('ping', 'Check bot response time', async ({ reply, started }) => reply(`Pong! ${Date.now() - started} ms`));
command('alive', 'Check whether the bot is online', async ({ reply }) => reply(`${BOT_NAME} is online and listening.`));
command('info about', 'Show bot information', async ({ reply }) => reply(`*${BOT_NAME}*\nEngine: Baileys\nNode: ${process.version}\nHost: ${os.platform()} ${os.arch()}\nPrefix: ${PREFIX}\nActive commands: ${new Set([...COMMANDS.keys()]).size}`));
command('uptime runtime', 'Show process uptime', async ({ reply }) => reply(`Uptime: ${fmtDuration(Date.now() - startedAt)}`));
command('date', 'Show today’s date', async ({ reply }) => reply(new Date().toLocaleDateString('en-US', { dateStyle: 'full', timeZone: 'Africa/Harare' })));
command('time', 'Show Harare local time', async ({ reply }) => reply(new Date().toLocaleTimeString('en-US', { timeStyle: 'long', timeZone: 'Africa/Harare' })));
command('quote', 'Get a motivational quote', async ({ reply }) => reply(quotes[Math.floor(Math.random() * quotes.length)]));
command('joke', 'Get a programming joke', async ({ reply }) => reply(jokes[Math.floor(Math.random() * jokes.length)]));
command('8ball', 'Ask the magic 8-ball a question', async ({ reply }) => reply(['Yes.', 'No.', 'Maybe.', 'Ask again later.', 'The outlook is good.', 'Unclear for now.'][Math.floor(Math.random() * 6)]));
command('flip coin', 'Flip a coin', async ({ reply }) => reply(Math.random() < 0.5 ? 'Heads' : 'Tails'));
command('roll dice', 'Roll a six-sided die', async ({ reply, args }) => {
  const sides = Math.max(2, Math.min(100, Number(args[0]) || 6));
  reply(`🎲 ${1 + Math.floor(Math.random() * sides)} (d${sides})`);
});
command('choose', 'Choose randomly from options separated by |', async ({ reply, text }) => {
  const choices = text.split('|').map(x => x.trim()).filter(Boolean);
  if (choices.length < 2) return reply(`Use: ${PREFIX}choose tea | coffee | water`);
  reply(`I choose: ${choices[Math.floor(Math.random() * choices.length)]}`);
});
command('calc math', 'Calculate a basic arithmetic expression', async ({ reply, text }) => {
  if (!text || !/^[0-9+\-*/().%^ \t]+$/.test(text)) return reply(`Use numbers and arithmetic operators only. Example: ${PREFIX}calc (12 + 8) * 3`);
  try {
    const result = math.evaluate(text);
    if (typeof result !== 'number' || !Number.isFinite(result)) throw new Error('Invalid result');
    reply(`Result: ${result}`);
  } catch { reply('I could not calculate that expression.'); }
});
command('weather', 'Get current weather for a city', async ({ reply, text }) => {
  if (!text) return reply(`Use: ${PREFIX}weather Harare`);
  try {
    const url = `https://wttr.in/${encodeURIComponent(text)}?format=j1`;
    const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error('Weather service unavailable');
    const j = await r.json(), c = j.current_condition?.[0], area = j.nearest_area?.[0];
    reply(`*Weather: ${area?.areaName?.[0]?.value || text}*\n${c?.weatherDesc?.[0]?.value || 'Unknown'}\nTemperature: ${c?.temp_C ?? '?'}°C\nFeels like: ${c?.FeelsLikeC ?? '?'}°C\nHumidity: ${c?.humidity ?? '?'}%`);
  } catch { reply('Weather lookup failed. Try again later.'); }
});
command('define', 'Look up an English word', async ({ reply, text }) => {
  if (!text) return reply(`Use: ${PREFIX}define resilient`);
  try {
    const r = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(text)}`, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('Not found');
    const j = await r.json(), meaning = j[0]?.meanings?.[0], def = meaning?.definitions?.[0]?.definition;
    reply(`*${j[0]?.word || text}* (${meaning?.partOfSpeech || 'word'})\n${def || 'No definition found.'}`);
  } catch { reply('I could not find that word.'); }
});
command('ai ask', 'Ask the AI assistant a question', async ({ reply, text, isGroup }) => {
  if (!text) return reply(`Use: ${PREFIX}ai explain how solar panels work`);
  if (isGroup && !ALLOW_GROUP_AI) return reply('AI commands are disabled in groups. Ask me in a private chat.');
  try { reply(await askAI(text, isGroup ? 'WhatsApp group' : 'private chat')); }
  catch (e) { reply(`AI error: ${e.message}`); }
});

command('groupinfo', 'Show group details', async ({ reply, metadata, isGroup }) => {
  if (!isGroup) return reply('This command works in groups only.');
  reply(`*${metadata.subject}*\nMembers: ${metadata.participants.length}\nDescription: ${metadata.desc || 'No description'}`);
});
command('admins', 'List group administrators', async ({ reply, metadata, isGroup }) => {
  if (!isGroup) return reply('This command works in groups only.');
  const admins = metadata.participants.filter(p => p.admin).map(p => `@${jidNumber(p.id)}`);
  reply(`*Group admins*\n${admins.join('\n') || 'No admins found.'}`, admins.map((_, i) => metadata.participants.filter(p => p.admin)[i].id));
});
command('tagall', 'Mention all group members (use respectfully)', async ({ reply, metadata, isGroup, isAdmin, isOwner, chat }) => {
  if (!isGroup) return reply('This command works in groups only.');
  if (!isAdmin && !isOwner) return reply('Only group admins can use this command.');
  const ids = metadata.participants.map(p => p.id);
  reply(`*Attention everyone*\n${ids.map(id => `@${jidNumber(id)}`).join(' ')}`, ids);
});
command('hidetag', 'Notify all group members without visible mention list', async ({ reply, metadata, isGroup, isAdmin, isOwner, text }) => {
  if (!isGroup) return reply('This command works in groups only.');
  if (!isAdmin && !isOwner) return reply('Only group admins can use this command.');
  reply(text || 'Group announcement', metadata.participants.map(p => p.id));
});
command('kick remove', 'Remove a mentioned/replied member (admin)', async ({ sock, chat, sender, message, metadata, isGroup, isAdmin, isOwner, reply }) => {
  if (!isGroup) return reply('Groups only.');
  if (!isAdmin && !isOwner) return reply('Only admins can use this command.');
  const target = message.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || message.message?.extendedTextMessage?.contextInfo?.participant;
  if (!target) return reply(`Mention or reply to a member. Example: ${PREFIX}kick @member`);
  if (!metadata.participants.some(p => p.id === target)) return reply('That user is not in this group.');
  await sock.groupParticipantsUpdate(chat, [target], 'remove');
  reply('Member removal requested.');
});
command('promote', 'Promote a mentioned/replied member to admin', async ({ sock, chat, message, isGroup, isAdmin, isOwner, reply }) => {
  if (!isGroup) return reply('Groups only.');
  if (!isAdmin && !isOwner) return reply('Only admins can use this command.');
  const target = message.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || message.message?.extendedTextMessage?.contextInfo?.participant;
  if (!target) return reply(`Mention or reply to a member. Example: ${PREFIX}promote @member`);
  await sock.groupParticipantsUpdate(chat, [target], 'promote');
  reply('Promotion requested.');
});
command('demote', 'Remove admin status from a mentioned/replied member', async ({ sock, chat, message, isGroup, isAdmin, isOwner, reply }) => {
  if (!isGroup) return reply('Groups only.');
  if (!isAdmin && !isOwner) return reply('Only admins can use this command.');
  const target = message.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || message.message?.extendedTextMessage?.contextInfo?.participant;
  if (!target) return reply(`Mention or reply to an admin. Example: ${PREFIX}demote @member`);
  await sock.groupParticipantsUpdate(chat, [target], 'demote');
  reply('Demotion requested.');
});
command('mute', 'Set group to admins-only messaging', async ({ sock, chat, isGroup, isAdmin, isOwner, reply }) => {
  if (!isGroup) return reply('Groups only.');
  if (!isAdmin && !isOwner) return reply('Only admins can use this command.');
  await sock.groupSettingUpdate(chat, 'announcement');
  reply('Group is now admins-only.');
});
command('unmute', 'Allow all members to send messages', async ({ sock, chat, isGroup, isAdmin, isOwner, reply }) => {
  if (!isGroup) return reply('Groups only.');
  if (!isAdmin && !isOwner) return reply('Only admins can use this command.');
  await sock.groupSettingUpdate(chat, 'not_announcement');
  reply('All members can now send messages.');
});
command('setname', 'Change the group name', async ({ sock, chat, text, isGroup, isAdmin, isOwner, reply }) => {
  if (!isGroup) return reply('Groups only.');
  if (!isAdmin && !isOwner) return reply('Only admins can use this command.');
  if (!text) return reply(`Use: ${PREFIX}setname New group name`);
  await sock.groupUpdateSubject(chat, text.slice(0, 100));
  reply('Group name updated.');
});
command('setdesc', 'Change the group description', async ({ sock, chat, text, isGroup, isAdmin, isOwner, reply }) => {
  if (!isGroup) return reply('Groups only.');
  if (!isAdmin && !isOwner) return reply('Only admins can use this command.');
  if (!text) return reply(`Use: ${PREFIX}setdesc New description`);
  await sock.groupUpdateDescription(chat, text.slice(0, 2000));
  reply('Group description updated.');
});
command('link grouplink', 'Get the group invite link', async ({ sock, chat, isGroup, isAdmin, isOwner, reply }) => {
  if (!isGroup) return reply('Groups only.');
  if (!isAdmin && !isOwner) return reply('Only admins can use this command.');
  const code = await sock.groupInviteCode(chat);
  reply(`https://chat.whatsapp.com/${code}`);
});
command('revoke', 'Revoke the current group invite link', async ({ sock, chat, isGroup, isAdmin, isOwner, reply }) => {
  if (!isGroup) return reply('Groups only.');
  if (!isAdmin && !isOwner) return reply('Only admins can use this command.');
  await sock.groupRevokeInvite(chat);
  reply('Group invite link has been reset.');
});
command('warn', 'Warn a mentioned/replied member', async ({ chat, message, isGroup, isAdmin, isOwner, reply }) => {
  if (!isGroup) return reply('Groups only.');
  if (!isAdmin && !isOwner) return reply('Only admins can use this command.');
  const target = message.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || message.message?.extendedTextMessage?.contextInfo?.participant;
  if (!target) return reply(`Mention or reply to a member. Example: ${PREFIX}warn @member`);
  const key = `${chat}:${target}`;
  db.warnings[key] = (db.warnings[key] || 0) + 1;
  await saveDb();
  reply(`Warning recorded. Total warnings: ${db.warnings[key]}`, [target]);
});
command('warnings', 'Check warnings for a mentioned/replied member', async ({ chat, message, isGroup, reply }) => {
  if (!isGroup) return reply('Groups only.');
  const target = message.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || message.message?.extendedTextMessage?.contextInfo?.participant;
  if (!target) return reply(`Mention or reply to a member. Example: ${PREFIX}warnings @member`);
  reply(`Warnings: ${db.warnings[`${chat}:${target}`] || 0}`);
});
command('clearwarns', 'Clear warnings for a mentioned/replied member (admin)', async ({ chat, message, isGroup, isAdmin, isOwner, reply }) => {
  if (!isGroup) return reply('Groups only.');
  if (!isAdmin && !isOwner) return reply('Only admins can use this command.');
  const target = message.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0] || message.message?.extendedTextMessage?.contextInfo?.participant;
  if (!target) return reply(`Mention or reply to a member. Example: ${PREFIX}clearwarns @member`);
  delete db.warnings[`${chat}:${target}`];
  await saveDb();
  reply('Warnings cleared.');
});
command('antilink', 'Turn group link filtering on/off (admin)', async ({ chat, text, isGroup, isAdmin, isOwner, reply }) => {
  if (!isGroup) return reply('Groups only.');
  if (!isAdmin && !isOwner) return reply('Only admins can use this command.');
  const mode = text.toLowerCase();
  if (!['on', 'off'].includes(mode)) return reply(`Use: ${PREFIX}antilink on OR ${PREFIX}antilink off`);
  db.antiLink[chat] = mode === 'on';
  await saveDb();
  reply(`Anti-link is ${mode}. The bot must be a group admin to delete messages.`);
});
command('afk', 'Set your AFK status', async ({ sender, text, reply }) => {
  db.afk[sender] = text || 'AFK';
  await saveDb();
  reply(`AFK enabled: ${db.afk[sender]}`);
});
command('back', 'Clear your AFK status', async ({ sender, reply }) => {
  delete db.afk[sender];
  await saveDb();
  reply('Welcome back. AFK status cleared.');
});
command('owner', 'Show the configured bot owner', async ({ reply }) => reply(OWNER_NUMBER ? `Owner: +${OWNER_NUMBER}` : 'No owner number configured yet.'));
command('stats', 'Show basic bot statistics', async ({ reply }) => reply(`Messages processed: ${Object.values(db.counters).reduce((a, b) => a + b, 0)}\nActive command names: ${COMMANDS.size}\nUptime: ${fmtDuration(Date.now() - startedAt)}`));
command('ai-auto', 'Explain how to enable/disable automatic private AI replies', async ({ reply }) => reply(`Set AI_AUTO_REPLY=true in Render Environment to enable private-chat auto replies. Keep it false to require ${PREFIX}ai. Set ALLOW_GROUP_AI=true only if you want AI commands in groups.`));

registerExtraCommands(command, PREFIX);

let currentSocket;
let reconnecting = false;

async function connect() {
  if (reconnecting) return;
  reconnecting = true;
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const sock = makeWASocket({
    auth: state,
    browser: [BOT_NAME, 'Chrome', '1.0.0'],
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    generateHighQualityLinkPreview: false
  });
  currentSocket = sock;
  reconnecting = false;

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && !PAIRING_NUMBER) {
      console.log('\nScan this QR code with WhatsApp > Linked devices:\n');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'open') console.log(`[${BOT_NAME}] Connected to WhatsApp.`);
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.error('WhatsApp session logged out. Remove the saved auth folder and pair again.');
        return;
      }
      console.error('Connection closed; reconnecting shortly...', code || '');
      setTimeout(() => connect().catch(err => console.error('Reconnect failed:', err)), 5000);
    }
  });

  if (PAIRING_NUMBER && !state.creds.registered) {
    try {
      const code = await sock.requestPairingCode(PAIRING_NUMBER);
      console.log(`\nWhatsApp pairing code for +${PAIRING_NUMBER}: ${code}\n`);
      console.log('Enter this code on your phone under WhatsApp > Linked devices > Link with phone number.');
    } catch (error) {
      console.error('Could not request pairing code:', error.message);
    }
  }

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const message of messages) {
      try { await handleMessage(sock, message); }
      catch (error) { console.error('Message handler error:', error); }
    }
  });
}

async function handleMessage(sock, message) {
  if (!message.message) return;
  const chat = message.key.remoteJid;
  if (!chat || chat === 'status@broadcast') return;
  const sender = message.key.participant || chat;
  const isGroup = isGroupJid(chat);
  const body =
    message.message.conversation ||
    message.message.extendedTextMessage?.text ||
    message.message.imageMessage?.caption ||
    message.message.videoMessage?.caption ||
    message.message.documentMessage?.caption || '';
  if (!body.trim()) return;
  // Allow the owner to issue prefixed commands from the same WhatsApp account
  // used by the bot, while ignoring its own ordinary outgoing messages.
  if (message.key.fromMe && !body.trim().startsWith(PREFIX)) return;

  db.counters[chat] = (db.counters[chat] || 0) + 1;

  const reply = async (text, mentions = []) =>
    sock.sendMessage(chat, { text: String(text), mentions }, { quoted: message });

  let metadata = { participants: [], subject: '', desc: '' };
  if (isGroup) {
    try { metadata = await sock.groupMetadata(chat); }
    catch { /* metadata can be temporarily unavailable */ }
  }
  const senderInfo = metadata.participants.find(p => p.id === sender);
  const isAdmin = Boolean(senderInfo?.admin);
  const botJid = sock.user?.id?.split(':')[0] + '@s.whatsapp.net';
  const botInfo = metadata.participants.find(p => p.id === botJid || p.id?.startsWith(sock.user?.id?.split(':')[0]));
  const isBotAdmin = Boolean(botInfo?.admin);
  const isOwner = isOwnerJid(sender) || Boolean(message.key.fromMe);

  // Anti-link filter only acts when explicitly enabled and the bot has admin rights.
  if (isGroup && db.antiLink[chat] && isBotAdmin && !isAdmin && !isOwner && /https?:\/\/chat\.whatsapp\.com\/\S+/i.test(body)) {
    try {
      await sock.sendMessage(chat, { delete: message.key });
      await reply('Group invite links are not allowed here.');
    } catch (e) { console.error('Anti-link action failed:', e.message); }
    return;
  }

  if (db.afk[sender] && !body.startsWith(PREFIX)) {
    delete db.afk[sender];
    await saveDb();
    await reply('Welcome back. Your AFK status has been cleared.');
  }

  if (!body.startsWith(PREFIX)) {
    if (!isGroup && AI_AUTO_REPLY && process.env.OPENAI_API_KEY) {
      const now = Date.now(), previous = lastAiAt.get(chat) || 0;
      if (now - previous > 8000) {
        lastAiAt.set(chat, now);
        try { await reply(await askAI(body, 'private WhatsApp chat')); }
        catch (e) { await reply(`AI is temporarily unavailable: ${e.message}`); }
      }
    }
    return;
  }

  const input = body.slice(PREFIX.length).trim();
  if (!input) return;
  const [name, ...args] = input.split(/\s+/);
  const key = name.toLowerCase();
  const entry = COMMANDS.get(key);
  if (!entry) return reply(`Unknown command: ${PREFIX}${key}\nUse ${PREFIX}menu to see active commands.`);
  const started = Date.now();
  try {
    await entry.handler({
      sock, message, chat, sender, args, text: argText(args), reply, metadata,
      isGroup, isAdmin, isBotAdmin, isOwner, started
    });
  } catch (error) {
    console.error(`Command ${key} failed:`, error);
    await reply(`That command failed: ${error.message || 'unknown error'}`);
  }
}

console.log(`Starting ${BOT_NAME}...`);
console.log(`Prefix: ${PREFIX}`);
console.log(`Auth directory: ${AUTH_DIR}`);
console.log(`Roadmap: ${ROADMAP.reduce((n, category) => n + category.count, 0)} planned command slots across ${ROADMAP.length} categories.`);
console.log('Use !menu after pairing to see implemented commands.');

connect().catch(error => {
  console.error('Fatal startup error:', error);
  process.exitCode = 1;
});
