import { saveDB, getGuild } from './store.js';
import { canModerate } from './moderation.js';

function normaliseEmoji(value) {
  const custom = value.match(/^<a?:([^:]+):(\d+)>$/);
  if (custom) return `${value.startsWith('<a:') ? 'a:' : ''}${custom[1]}:${custom[2]}`;
  return value;
}

function eventEmoji(payload) {
  const emoji = payload.emoji;
  if (!emoji) return '';
  if (emoji.id) return `${emoji.animated ? 'a:' : ''}${emoji.name}:${emoji.id}`;
  return emoji.name || '';
}

export async function handleReaction(client, payload, adding) {
  try {
    const guildId = payload.guildId || payload.guild_id || payload.channel?.guildId || payload.channel?.guild?.id || payload.member?.guild?.id;
    if (!guildId || !payload.userId && !payload.user_id) return;

    const userId = payload.userId || payload.user_id;
    if (userId === client.user?.id) return;

    const guild = client.guilds.get(guildId);
    if (!guild) return;

    const dbGuild = getGuild(guildId);
    const messageId = payload.messageId || payload.message_id;
    const emoji = eventEmoji(payload);
    const entry = dbGuild.reactionRoles?.[messageId]?.[emoji];
    if (!entry) return;

    const member = payload.member || await guild.fetchMember(userId);
    if (adding) await member.roles.add(entry.roleId);
    else await member.roles.remove(entry.roleId);
  } catch (error) {
    console.error('[NEXUS] Reaction role error:', error.message);
  }
}

export async function handleReactionRoleCommand(message, guildData, guildId, client) {
  const prefix = guildData.settings.prefix || 'n!';
  const parts = message.content.slice(prefix.length).trim().split(/\s+/);
  if (parts[0]?.toLowerCase() !== 'reactionrole') return false;

  const sub = parts[1]?.toLowerCase();
  const args = parts.slice(2);
  guildData.reactionRoles ||= {};

  if (['add', 'remove', 'clear'].includes(sub) && !(await canModerate(message, guildData))) return true;

  if (sub === 'add') {
    const [channelId, messageId, rawEmoji, rawRole] = args;
    if (!channelId || !messageId || !rawEmoji || !rawRole) {
      await message.reply('Usage: `n!reactionrole add <channel ID> <message ID> <emoji> <role ID>`');
      return true;
    }

    const emoji = normaliseEmoji(rawEmoji);
    const roleId = rawRole.match(/^<@&(\d+)>$/)?.[1] || rawRole;
    try {
      const channel = await client.channels.fetch(channelId);
      if (!channel) throw new Error('Channel not found');
      const target = await channel.messages.fetch(messageId);
      if (!target) throw new Error('Message not found');

      await target.react(rawEmoji);

      guildData.reactionRoles[messageId] ||= {};
      guildData.reactionRoles[messageId][emoji] = { channelId, roleId };
      saveDB();
      await message.reply(`Reaction role saved for ${emoji}. I've added the reaction to the target message — members can now select it.`);
    } catch (error) {
      await message.reply(`Couldn't find that channel or message: ${error.message}`);
    }
    return true;
  }

  if (sub === 'remove') {
    const [messageId, rawEmoji] = args;
    const emoji = rawEmoji ? normaliseEmoji(rawEmoji) : '';
    if (!messageId || !emoji || !guildData.reactionRoles[messageId]?.[emoji]) {
      await message.reply('Usage: `n!reactionrole remove <message ID> <emoji>`');
      return true;
    }
    delete guildData.reactionRoles[messageId][emoji];
    if (!Object.keys(guildData.reactionRoles[messageId]).length) delete guildData.reactionRoles[messageId];
    saveDB();
    await message.reply(`Removed the reaction role for ${emoji}.`);
    return true;
  }

  if (sub === 'list') {
    const entries = Object.entries(guildData.reactionRoles);
    if (!entries.length) await message.reply('There are no reaction roles configured.');
    else {
      const lines = entries.flatMap(([id, roles]) =>
        Object.entries(roles).map(([emoji, value]) => `• ${emoji} → <@&${value.roleId}> (message \`${id}\`)`)
      );
      await message.reply(`**Configured reaction roles**\n${lines.join('\n').slice(0, 1800)}`);
    }
    return true;
  }

  if (sub === 'clear') {
    const [messageId] = args;
    if (!messageId || !guildData.reactionRoles[messageId]) {
      await message.reply('Usage: `n!reactionrole clear <message ID>`');
      return true;
    }
    delete guildData.reactionRoles[messageId];
    saveDB();
    await message.reply('All reaction roles for that message have been removed.');
    return true;
  }

  await message.reply(
    '**Reaction Roles**\n' +
    '`n!reactionrole add <channel ID> <message ID> <emoji> <role ID>`\n' +
    '`n!reactionrole remove <message ID> <emoji>`\n' +
    '`n!reactionrole list`\n' +
    '`n!reactionrole clear <message ID>`'
  );
  return true;
}
