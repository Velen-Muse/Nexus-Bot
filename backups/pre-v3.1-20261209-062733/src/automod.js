import { createCase } from './moderation.js';
import { saveDB } from './store.js';

const recent = new Map();
const duplicate = new Map();

export async function runAutomod(message, guildData) {
  const cfg = guildData.settings.automod;
  if (!cfg.enabled || !message.guildId || message.author.bot) return false;
  if (cfg.exemptUsers.includes(message.author.id)) return false;
  if (cfg.exemptChannels.includes(message.channelId)) return false;
  const member = message.member;
  if (member && cfg.exemptRoles.some(id => member.roles?.has?.(id))) return false;
  if (member && (member.id === message.guild?.ownerId ||
      member.permissions?.has?.('Administrator') ||
      member.permissions?.has?.('ManageGuild'))) return false;

  const content = String(message.content || '');
  const now = Date.now();
  const key = `${message.guildId}:${message.author.id}`;
  const entries = (recent.get(key) || []).filter(t => now - t < cfg.intervalSeconds * 1000);
  entries.push(now);
  recent.set(key, entries);

  let reason = null;
  if (cfg.spam && entries.length > cfg.maxMessages) reason = 'Message spam';
  if (!reason && cfg.duplicate && content.length > 3) {
    const old = duplicate.get(key);
    if (old && old.content === content && now - old.at < 30000) reason = 'Repeated message';
    duplicate.set(key, { content, at: now });
  }
  if (!reason && cfg.mentions && (message.mentions?.length || 0) > cfg.maxMentions) reason = 'Excessive mentions';
  if (!reason && cfg.caps && content.length >= cfg.minCapsLength) {
    const letters = content.replace(/[^a-z]/gi, '');
    const caps = letters.replace(/[^A-Z]/g, '').length;
    if (letters.length && (caps / letters.length) * 100 >= cfg.capsPercent) reason = 'Excessive capital letters';
  }
  if (!reason && cfg.invites && /(?:https?:\/\/)?(?:www\.)?(?:fluxer\.gg|discord\.gg|discord(?:app)?\.com\/invite)\/[a-z0-9-]+/i.test(content)) reason = 'Invite link';
  if (!reason && cfg.links && /https?:\/\/\S+/i.test(content)) reason = 'Links are not allowed';
  if (!reason && cfg.blockedWords.some(word => word && content.toLowerCase().includes(word.toLowerCase()))) reason = 'Blocked word or phrase';
  if (!reason) return false;

  try { await message.delete(); } catch (error) {
    console.warn('[NEXUS] Could not remove automod message:', error.message);
  }

  const userWarnings = guildData.warnings[message.author.id] ||= [];
  userWarnings.push({ at: now, reason: `Automod: ${reason}`, moderator: 'NEXUS Automod' });
  saveDB();

  const action = cfg.punishment;
  let punished = 'Message removed';
  try {
    if (action === 'timeout' && member?.moderatable) {
      await member.timeout(cfg.timeoutMinutes * 60000, `Automod: ${reason}`);
      punished = `Timed out for ${cfg.timeoutMinutes} minutes`;
    } else if (action === 'kick' && member?.kickable) {
      await member.kick(`Automod: ${reason}`);
      punished = 'Kicked';
    } else if (action === 'ban' && member?.bannable) {
      await member.ban({ reason: `Automod: ${reason}` });
      punished = 'Banned';
    } else if (action === 'warn') punished = 'Warned';
  } catch (error) { punished = `Action failed: ${error.message}`; }

  await createCase(message.guildId, guildData, {
    action: `Automod - ${reason}`,
    targetId: message.author.id,
    targetName: message.author.username,
    moderatorName: 'NEXUS Automod',
    reason: `${reason}. ${punished}`
  }, message.client);

  const logId = guildData.settings.channels.automodLog;
  if (logId) {
    try {
      const channel = await message.client.channels.fetch(logId);
      await channel.send(`Automod: **${reason}** — ${message.author.username}. ${punished}.`);
    } catch {}
  }
  return true;
}
