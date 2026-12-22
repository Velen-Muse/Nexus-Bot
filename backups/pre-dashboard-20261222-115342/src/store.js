import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve('data');
const DB_FILE = path.join(DATA_DIR, 'nexus-v3.json');
const LEGACY_FILE = path.join(DATA_DIR, 'nexus-data.json');

export const defaults = () => ({
  version: 3,
  guilds: {},
  migratedLegacy: false,
  cases: {},
  counters: {}
});

export function makeGuildData() {
  return {
    settings: {
      prefix: 'n!',
      modRoles: [],
      modUsers: [],
      channels: {
        welcome: null, goodbye: null, modLog: null, automodLog: null,
        suggestions: null, announcements: null, levels: null,
        starboard: null, reports: null
      },
      welcomeMessage: 'Welcome {user} to **{server}**!',
      goodbyeMessage: '{username} has left the server.',
      automod: {
        enabled: false,
        spam: true, duplicate: true, mentions: true, caps: true,
        invites: true, links: false, blockedWords: [],
        exemptChannels: [], exemptRoles: [], exemptUsers: [],
        maxMessages: 5, intervalSeconds: 7, maxMentions: 5,
        capsPercent: 75, minCapsLength: 12, punishment: 'warn',
        warnThreshold: 3, timeoutMinutes: 10
      },
      xpEnabled: true,
      economyEnabled: true,
      levelRewards: {},
      tempVoice: {
        creatorChannelId: null,
        categoryId: null
      },
      ticketCategoryId: null,
      starboardThreshold: 3,
      ticketLogChannelId: null,
      eventReminderMinutes: 30
    },
    users: {},
    warnings: {},
    daily: {},
    work: {},
    inventory: {},
    suggestions: {},
    polls: {},
    starboard: {},
    reactionRoles: {},
    tempVoiceChannels: {},
    cases: [],
    messageHistory: {},
    tickets: {},
    customCommands: {},
    giveaways: {},
    events: {},
    achievements: {},
    bank: {},
    moderationNotes: {},
    xpBoosts: {}
  };
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function mergeDefaults(defaultValue, existingValue) {
  if (Array.isArray(defaultValue)) {
    return Array.isArray(existingValue) ? existingValue : [...defaultValue];
  }

  if (isRecord(defaultValue)) {
    const existing = isRecord(existingValue) ? existingValue : {};
    const merged = { ...existing };

    for (const [key, value] of Object.entries(defaultValue)) {
      merged[key] = mergeDefaults(value, existing[key]);
    }

    return merged;
  }

  return existingValue === undefined ? defaultValue : existingValue;
}

mkdirSync(DATA_DIR, { recursive: true });
let db = defaults();
if (existsSync(DB_FILE)) {
  try { db = { ...defaults(), ...JSON.parse(readFileSync(DB_FILE, 'utf8')) }; }
  catch (error) { throw new Error(`Cannot read ${DB_FILE}: ${error.message}`); }
}
export function saveDB() {
  const tmp = `${DB_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(db, null, 2));
  renameSync(tmp, DB_FILE);
}
export function getDB() { return db; }
export function getGuild(guildId) {
  if (!guildId) return null;
  const guild = mergeDefaults(makeGuildData(), db.guilds[guildId]);
  db.guilds[guildId] = guild;

  // Preserve the legacy global moderator allowlist.
  const legacyModerators = (process.env.MODERATOR_IDS || '')
    .split(',')
    .map(id => id.trim())
    .filter(Boolean);

  for (const id of legacyModerators) {
    if (!guild.settings.modUsers.includes(id)) {
      guild.settings.modUsers.push(id);
    }
  }

  return guild;
}
export function getUser(guild, userId, username = 'Unknown') {
  if (!guild.users[userId]) guild.users[userId] = {
    username, coins: 100, xp: 0, lastXP: 0, lastDaily: 0, dailyStreak: 0
  };
  if (username && username !== 'Unknown') guild.users[userId].username = username;
  return guild.users[userId];
}
export function nextCase(guildId) {
  db.counters[guildId] = (db.counters[guildId] || 0) + 1;
  return db.counters[guildId];
}
export function migrateLegacy(guildId) {
  if (db.migratedLegacy || !existsSync(LEGACY_FILE)) return false;
  let old;
  try { old = JSON.parse(readFileSync(LEGACY_FILE, 'utf8')); } catch { return false; }
  if (!old || !old.users) return false;
  const guild = getGuild(guildId);
  for (const [id, user] of Object.entries(old.users)) {
    guild.users[id] = {
      username: user.username || id,
      coins: Number(user.coins ?? 100),
      xp: Number(user.xp ?? 0),
      lastXP: Number(user.lastXP ?? 0),
      lastDaily: Number(old.daily?.[id] ?? 0),
      dailyStreak: 0
    };
  }
  guild.warnings = old.warnings || {};
  guild.work = old.work || {};
  db.migratedLegacy = true;
  saveDB();
  return true;
}
