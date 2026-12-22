import { nextCase, saveDB } from './store.js';

export async function logTo(client, guild, key, payload) {
  const id = guild.settings.channels[key];
  if (!id) return;
  try {
    const channel = await client.channels.fetch(id);
    await channel.send(payload);
  } catch (error) {
    console.error(`[NEXUS] Could not send ${key} log:`, error.message);
  }
}

export async function createCase(guildId, guild, data, client) {
  const number = nextCase(guildId);
  const entry = { id: number, at: Date.now(), ...data };
  guild.cases.push(entry);
  saveDB();
  const channelId = guild.settings.channels.modLog;
  if (channelId) {
    try {
      const channel = await client.channels.fetch(channelId);
      await channel.send({
        embeds: [{
          title: `Moderation case #${number}`,
          description: [
            `**Action:** ${data.action}`,
            `**Target:** ${data.targetName || data.targetId || 'Unknown'} (${data.targetId || 'unknown'})`,
            `**Moderator:** ${data.moderatorName || data.moderatorId || 'Automod'}`,
            `**Reason:** ${data.reason || 'No reason supplied'}`
          ].join('\n'),
          color: 0x7c5cfc,
          timestamp: new Date().toISOString()
        }]
      });
    } catch (error) { console.error('[NEXUS] Mod log failed:', error.message); }
  }
  return entry;
}

export function isStaff(member, guildData) {
  if (!member) return false;
  if (member.id === member.guild?.ownerId) return true;
  if (member.permissions?.has?.('Administrator') || member.permissions?.has?.('ManageGuild')) return true;
  return (
    guildData.settings.modUsers?.includes(member.id) ||
    guildData.settings.modRoles.some(roleId => member.roles?.has?.(roleId))
  );
}

export async function canModerate(message, guildData) {
  const member = message.member || await message.guild?.members?.resolve(message.author.id).catch(() => null);
  if (!isStaff(member, guildData)) {
    await message.reply('You do not have permission to use that moderation command.');
    return false;
  }
  return true;
}
