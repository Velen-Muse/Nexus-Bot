import { saveDB, getGuild } from './store.js';
import { canModerate } from './moderation.js';

const voiceUsers = new Map();
const creatingRooms = new Set();

function value(state, camel, snake) {
  return state?.[camel] ?? state?.[snake] ?? null;
}

function getConfig(data) {
  data.settings.tempVoice ||= { creatorChannelId: null, categoryId: null };
  data.tempVoiceChannels ||= {};
  return data.settings.tempVoice;
}

function occupants(guildId, channelId) {
  return [...voiceUsers.entries()]
    .filter(([key, channel]) => key.startsWith(`${guildId}:`) && channel === channelId)
    .map(([key]) => key.slice(guildId.length + 1));
}

async function fetchChannel(guild, channelId) {
  const channels = await guild.fetchChannels();
  return channels.find(channel => channel.id === channelId) || null;
}

async function deleteIfEmpty(guild, guildId, channelId, data) {
  const room = data.tempVoiceChannels[channelId];
  if (!room) return;

  const members = occupants(guildId, channelId);

  // Keep rooms available for manual joining after a failed automatic move.
  if (!members.length && room.manualJoinUntil && room.manualJoinUntil > Date.now()) {
    return;
  }

  // Once somebody joins, normal empty-room cleanup can resume.
  if (members.length && room.manualJoinUntil) {
    delete room.manualJoinUntil;
    saveDB();
  }

  if (members.length && !members.includes(room.ownerId)) {
    if (room.ownerId !== null) {
      room.ownerId = null;
      saveDB();
      console.log(`[NEXUS] Room ${channelId} is now available to claim.`);
    }
    return;
  }

  if (members.length) return;

  try {
    const channel = await fetchChannel(guild, channelId);
    if (channel) await channel.delete();

    delete data.tempVoiceChannels[channelId];
    saveDB();
    console.log(`[NEXUS] Removed empty temporary voice channel ${channelId}`);
  } catch (error) {
    console.error('[NEXUS] Temporary channel cleanup failed:', error);
  }
}

export function handleVoiceStatesSync(client, payload) {
  try {
    const guildId = value(payload, 'guildId', 'guild_id');
    const states = payload?.voiceStates || payload?.voice_states || [];

    if (guildId) {
      for (const key of voiceUsers.keys()) {
        if (key.startsWith(`${guildId}:`)) voiceUsers.delete(key);
      }
    }

    for (const state of states) {
      const stateGuild = value(state, 'guildId', 'guild_id') || guildId;
      const userId = value(state, 'userId', 'user_id');
      const channelId = value(state, 'channelId', 'channel_id');

      if (stateGuild && userId && channelId) {
        voiceUsers.set(`${stateGuild}:${userId}`, channelId);
      }
    }

    console.log('[NEXUS] Voice-state tracking synchronised.');
  } catch (error) {
    console.error('[NEXUS] Voice-state synchronisation failed:', error);
  }
}


const ROOM_CONTROLS = [
  ['🔒', 'Lock the room'],
  ['🔓', 'Unlock the room'],
  ['✏️', 'Rename the room'],
  ['👥', 'Change the user limit'],
  ['➕', 'Allow a member'],
  ['➖', 'Deny a member'],
  ['👑', 'Claim an abandoned room'],
  ['🗑️', 'Delete the room']
];

function roomPanelEmbed(room, channel) {
  return {
    title: 'NEXUS | Voice Room Controls',
    description:
      `Manage **${channel.name || 'your room'}** using the reactions below.\n\n` +
      `**Owner:** <@${room.ownerId}>\n` +
      `**Status:** ${room.locked ? '🔒 Locked' : '🔓 Unlocked'}\n` +
      `**User limit:** ${room.userLimit || 'Unlimited'}`,
    fields: [{
      name: 'Available controls',
      value: ROOM_CONTROLS.map(([emoji, label]) => `${emoji} ${label}`).join('\n')
    }],
    color: 0x7565e8,
    footer: { text: 'NEXUS • Remove your reaction to use that control again' },
    timestamp: new Date().toISOString()
  };
}

async function createRoomPanel(channel, room) {
  const panel = await channel.send({
    embeds: [roomPanelEmbed(room, channel)]
  });

  room.panelMessageId = panel.id;
  saveDB();

  for (const [emoji] of ROOM_CONTROLS) {
    await panel.react(emoji);
  }

  return panel;
}

async function refreshRoomPanel(channel, room) {
  if (!room.panelMessageId) return;

  try {
    const panel = await channel.messages.fetch(room.panelMessageId);
    await panel.edit({ embeds: [roomPanelEmbed(room, channel)] });
  } catch (error) {
    console.error('[NEXUS] Could not refresh room panel:', error.message);
  }
}

async function askRoomOwner(channel, userId, question) {
  await channel.send(`<@${userId}> ${question}\nYou have 60 seconds to reply.`);

  const messages = await channel.awaitMessages({
    filter: message => message.author.id === userId && !message.author.bot,
    max: 1,
    time: 60000,
    errors: ['time']
  });

  return messages.first()?.content?.trim() || '';
}

export async function handleVoiceState(client, state) {
  try {
    const guildId = value(state, 'guildId', 'guild_id');
    const userId = value(state, 'userId', 'user_id');
    const newChannelId = value(state, 'channelId', 'channel_id');

    if (!guildId || !userId || userId === client.user?.id) return;

    const key = `${guildId}:${userId}`;
    const oldChannelId = voiceUsers.get(key) || null;

    if (newChannelId) voiceUsers.set(key, newChannelId);
    else voiceUsers.delete(key);

    const guild = client.guilds.get(guildId);
    if (!guild) return;

    const data = getGuild(guildId);
    const config = getConfig(data);

    // A manual join confirms the room is in use.
    if (newChannelId && data.tempVoiceChannels[newChannelId]?.manualJoinUntil) {
      delete data.tempVoiceChannels[newChannelId].manualJoinUntil;
      saveDB();
    }

    // Create a room only when the member actually enters the creator channel.
    if (
      newChannelId &&
      newChannelId === config.creatorChannelId &&
      oldChannelId !== newChannelId &&
      !creatingRooms.has(key)
    ) {
      creatingRooms.add(key);

      let channel;

      try {
        const member = await guild.fetchMember(userId);
        const username = member.user?.username || 'Member';

        channel = await guild.createChannel({
          name: `${username}'s room`.slice(0, 100),
          type: 2,
          parentId: config.categoryId || undefined
        });

        data.tempVoiceChannels[channel.id] = {
          ownerId: userId,
          createdAt: Date.now(),
          locked: false,
          userLimit: 0
        };
        saveDB();

        // Keep the room available for the member to join manually.
        data.tempVoiceChannels[channel.id].manualJoinUntil = Date.now() + 10 * 60 * 1000;
        saveDB();

        try {
          await createRoomPanel(channel, data.tempVoiceChannels[channel.id]);
        } catch (error) {
          console.error('[NEXUS] Could not create room control panel:', error.message);
        }

        // Tell the member where their room is, without attempting an API voice move.
        try {
          const creatorChannel = await fetchChannel(guild, config.creatorChannelId);
          if (creatorChannel) {
            await creatorChannel.send(
              `<@${userId}> your temporary voice room is ready: <#${channel.id}>. Join it manually within 10 minutes.`
            );
          }
        } catch (error) {
          console.error('[NEXUS] Could not announce the temporary room:', error.message);
        }

        // Delete the room after 10 minutes if nobody has joined it.
        const expiry = setTimeout(async () => {
          try {
            await deleteIfEmpty(guild, guildId, channel.id, data);
          } catch (error) {
            console.error('[NEXUS] Temporary room expiry failed:', error.message);
          }
        }, 10 * 60 * 1000);
        expiry.unref?.();

        console.log(`[NEXUS] Created temporary voice channel ${channel.id} for ${username}. Manual joining is enabled.`);
      } catch (error) {
        console.error('[NEXUS] Room creation/move failed:', error);

        if (channel && error.code === 'MISSING_PERMISSIONS') {
          data.tempVoiceChannels[channel.id].manualJoinUntil = Date.now() + 10 * 60 * 1000;
          saveDB();
          console.log(`[NEXUS] Room ${channel.id} was created. It will be kept for 10 minutes for manual joining.`);
          voiceUsers.set(key, newChannelId);
        } else {
          if (channel) {
            try {
              await channel.delete();
            } catch {}

            delete data.tempVoiceChannels[channel.id];
            saveDB();
          }

          voiceUsers.set(key, newChannelId);
        }
      } finally {
        creatingRooms.delete(key);
      }
    }

    // Handle ownership becoming available and empty-room cleanup.
    if (
      oldChannelId &&
      oldChannelId !== newChannelId &&
      data.tempVoiceChannels[oldChannelId]
    ) {
      await deleteIfEmpty(guild, guildId, oldChannelId, data);
    }
  } catch (error) {
    console.error('[NEXUS] Temporary voice event error:', error);
  }
}

export async function handleTempVoiceCommand(message, guildData, guildId, client) {
  const prefix = guildData.settings.prefix || 'n!';
  const parts = message.content.slice(prefix.length).trim().split(/\s+/);
  if (parts[0]?.toLowerCase() !== 'tempvoice') return false;

  const sub = parts[1]?.toLowerCase();
  const args = parts.slice(2);
  const config = getConfig(guildData);

  if (sub === 'setup') {
    if (!(await canModerate(message, guildData))) return true;

    const creatorId = args[0]?.match(/^<#(\d+)>$/)?.[1] || args[0];
    const categoryId = args[1]?.match(/^<#(\d+)>$/)?.[1] || args[1];

    if (!creatorId || !categoryId) {
      await message.reply(`Usage: \`${prefix}tempvoice setup <creator voice channel ID> <category ID>\``);
      return true;
    }

    try {
      const guild = client.guilds.get(guildId);
      const channels = await guild.fetchChannels();
      const creator = channels.find(channel => channel.id === creatorId);
      const category = channels.find(channel => channel.id === categoryId);

      if (!creator?.isVoice?.()) throw new Error('The creator channel must be a voice channel.');
      if (!category?.isCategory?.()) throw new Error('The parent must be a category channel.');

      config.creatorChannelId = creatorId;
      config.categoryId = categoryId;
      saveDB();

      await message.reply('Temporary voice channels are configured! Join the creator channel to generate your room.');
    } catch (error) {
      await message.reply(`Setup failed: ${error.message}`);
    }
    return true;
  }

  if (!sub || sub === 'help') {
    await message.reply(
      '**NEXUS Temporary Voice**\n' +
      `\`${prefix}tempvoice setup <creator ID> <category ID>\` — Configure rooms\n` +
      `\`${prefix}tempvoice rename <name>\` — Rename your room\n` +
      `\`${prefix}tempvoice limit <0-99>\` — Set the member limit\n` +
      `\`${prefix}tempvoice lock / unlock\` — Control joining\n` +
      `\`${prefix}tempvoice allow @user\` — Allow a member\n` +
      `\`${prefix}tempvoice deny @user\` — Deny a member\n` +
      `\`${prefix}tempvoice claim\` — Claim an unowned room\n` +
      `\`${prefix}tempvoice delete\` — Delete your room`
    );
    return true;
  }

  const currentChannelId = voiceUsers.get(`${guildId}:${message.author.id}`);
  const room = currentChannelId ? guildData.tempVoiceChannels[currentChannelId] : null;

  if (!room) {
    await message.reply('Join a temporary voice room first to use that command.');
    return true;
  }

  if (sub === 'claim') {
    if (room.ownerId && occupants(guildId, currentChannelId).includes(room.ownerId)) {
      await message.reply('This room already has an owner.');
      return true;
    }

    room.ownerId = message.author.id;
    saveDB();

    try {
      const channel = await fetchChannel(client.guilds.get(guildId), currentChannelId);
      await channel.permissionOverwrites.edit(message.author.id, {
        type: 1,
        allow: ['ViewChannel', 'Connect', 'Speak']
      });
    } catch (error) {
      console.error('[NEXUS] Could not update claimed room permissions:', error);
    }

    await message.reply('You now own this temporary voice channel!');
    return true;
  }

  if (room.ownerId !== message.author.id) {
    await message.reply('Only the room owner can manage it. If the owner has left, use `n!tempvoice claim`.');
    return true;
  }

  try {
    const guild = client.guilds.get(guildId);
    const channel = await fetchChannel(guild, currentChannelId);
    if (!channel) throw new Error('The room could not be found.');

    if (sub === 'rename') {
      const name = args.join(' ').trim();
      if (!name) {
        await message.reply(`Usage: \`${prefix}tempvoice rename <new name>\``);
        return true;
      }

      await channel.edit({ name: name.slice(0, 100) });
      await message.reply('Your voice channel has been renamed.');
    } else if (sub === 'limit') {
      const limit = Number(args[0]);
      if (!Number.isInteger(limit) || limit < 0 || limit > 99) {
        await message.reply(`Usage: \`${prefix}tempvoice limit <0-99>\``);
        return true;
      }

      await channel.edit({ userLimit: limit });
      await message.reply(`Room limit set to ${limit === 0 ? 'unlimited' : limit}.`);
    } else if (sub === 'lock' || sub === 'unlock') {
      if (sub === 'lock') {
        await channel.permissionOverwrites.edit(guildId, {
          type: 0,
          deny: ['Connect']
        });
        room.locked = true;
      } else {
        await channel.permissionOverwrites.edit(guildId, {
          type: 0,
          allow: ['Connect']
        });
        room.locked = false;
      }

      saveDB();
      await message.reply(sub === 'lock' ? 'Your room is now locked.' : 'Your room is now unlocked.');
    } else if (sub === 'allow' || sub === 'deny') {
      const targetId = args[0]?.match(/^<@!?(\d+)>$/)?.[1] || args[0];

      if (!targetId || !/^\d+$/.test(targetId)) {
        await message.reply(`Usage: \`${prefix}tempvoice ${sub} @user\``);
        return true;
      }

      if (targetId === message.author.id) {
        await message.reply('You cannot change your own room access.');
        return true;
      }

      if (sub === 'allow') {
        await channel.permissionOverwrites.edit(targetId, {
          type: 1,
          allow: ['ViewChannel', 'Connect']
        });
      } else {
        await channel.permissionOverwrites.edit(targetId, {
          type: 1,
          deny: ['Connect']
        });
      }

      await message.reply(sub === 'allow'
        ? `<@${targetId}> can now join your room.`
        : `<@${targetId}> can no longer join your room.`);
    } else if (sub === 'delete') {
      await channel.delete();
      delete guildData.tempVoiceChannels[currentChannelId];
      saveDB();
      await message.reply('Your temporary voice channel has been deleted.');
    } else {
      await message.reply(`Unknown subcommand. Use \`${prefix}tempvoice help\`.`);
    }
  } catch (error) {
    await message.reply(`That action failed: ${error.message}`);
  }

  return true;
}


async function handleTempVoiceReactionInternal(client, payload) {
  try {
    const guildId =
      payload.guildId ||
      payload.guild_id ||
      payload.channel?.guildId ||
      payload.message?.guildId ||
      payload.member?.guild?.id;

    const userId = payload.userId || payload.user_id;
    const channelId = payload.channelId || payload.channel_id;
    const messageId = payload.messageId || payload.message_id;
    const emoji = payload.emoji?.name;

    if (!guildId || !userId || !channelId || !messageId || !emoji) return;
    if (userId === client.user?.id) return;

    const guildData = getGuild(guildId);
    const roomEntry = Object.entries(guildData.tempVoiceChannels || {})
      .find(([, room]) => room.panelMessageId === messageId);

    if (!roomEntry) return;

    const [roomId, room] = roomEntry;
    const action = ROOM_CONTROLS.find(([symbol]) => symbol === emoji);
    if (!action) return;

    const channel = await client.channels.fetch(channelId);
    if (!channel) return;

    if (emoji !== '👑' && room.ownerId !== userId) {
      await channel.send(`<@${userId}> Only this room's owner can use its controls.`);
      return;
    }

    if (emoji === '👑') {
      if (room.ownerId && occupants(guildId, roomId).includes(room.ownerId)) {
        await channel.send(`<@${userId}> This room already has an owner.`);
        return;
      }

      room.ownerId = userId;
      await channel.permissionOverwrites.edit(userId, {
        type: 1,
        allow: ['ViewChannel', 'Connect', 'Speak']
      });
      saveDB();
      await refreshRoomPanel(channel, room);
      await channel.send(`<@${userId}> You now own this room!`);
      return;
    }

    if (emoji === '🔒' || emoji === '🔓') {
      const locked = emoji === '🔒';

      await channel.permissionOverwrites.edit(guildId, {
        type: 0,
        ...(locked ? { deny: ['Connect'] } : { allow: ['Connect'] })
      });

      room.locked = locked;
      saveDB();
      await refreshRoomPanel(channel, room);
      await channel.send(locked ? '🔒 Room locked.' : '🔓 Room unlocked.');
      return;
    }

    if (emoji === '✏️') {
      const name = await askRoomOwner(channel, userId, 'What should the new room name be?');
      if (!name) return;
      await channel.edit({ name: name.slice(0, 100) });
      await refreshRoomPanel(channel, room);
      await channel.send('Room name updated.');
      return;
    }

    if (emoji === '👥') {
      const answer = await askRoomOwner(channel, userId, 'Enter a user limit from 0 to 99. Use 0 for unlimited.');
      const limit = Number(answer);
      if (!Number.isInteger(limit) || limit < 0 || limit > 99) {
        await channel.send('Invalid limit. Please use a whole number from 0 to 99.');
        return;
      }

      await channel.edit({ userLimit: limit });
      room.userLimit = limit;
      saveDB();
      await refreshRoomPanel(channel, room);
      await channel.send(`Room limit set to ${limit || 'unlimited'}.`);
      return;
    }

    if (emoji === '➕' || emoji === '➖') {
      const allow = emoji === '➕';
      const answer = await askRoomOwner(
        channel,
        userId,
        `Mention the member or enter their user ID to ${allow ? 'allow' : 'deny'} access.`
      );

      const targetId = answer.match(/^<@!?(\d+)>$/)?.[1] || answer;
      if (!/^\d+$/.test(targetId) || targetId === userId) {
        await channel.send('That member ID is invalid.');
        return;
      }

      await channel.permissionOverwrites.edit(targetId, {
        type: 1,
        ...(allow
          ? { allow: ['ViewChannel', 'Connect'] }
          : { deny: ['Connect'] })
      });

      await channel.send(
        allow ? `<@${targetId}> can now join this room.` : `<@${targetId}> can no longer join this room.`
      );
      return;
    }

    if (emoji === '🗑️') {
      await channel.send('🗑️ Deleting this temporary room...');
      delete guildData.tempVoiceChannels[roomId];
      saveDB();
      await channel.delete();
    }
  } catch (error) {
    console.error('[NEXUS] Room control panel error:', error);
  }
}



// Remove each member's reaction after processing a temporary voice panel action.
export async function handleTempVoiceReaction(client, payload) {
  const channelId = value(payload, 'channelId', 'channel_id');
  const messageId = value(payload, 'messageId', 'message_id');
  const userId = value(payload, 'userId', 'user_id');

  const channel = channelId
    ? client.channels.get(channelId)
    : null;

  const guildId =
    value(payload, 'guildId', 'guild_id') ||
    (channel ? value(channel, 'guildId', 'guild_id') : null);

  const data = guildId ? getGuild(guildId) : null;
  const isTempVoiceRoom = Boolean(
    channelId && data?.tempVoiceChannels?.[channelId]
  );

  try {
    await handleTempVoiceReactionInternal(client, payload);
  } finally {
    if (!isTempVoiceRoom || !messageId || !userId || userId === client.user?.id) {
      return;
    }

    const rawEmoji = payload.emoji ?? payload.reaction?.emoji ?? payload.reaction;
    const emoji = typeof rawEmoji === 'string'
      ? rawEmoji
      : rawEmoji?.id
        ? `${rawEmoji.name ?? ''}:${rawEmoji.id}`
        : rawEmoji?.name;

    if (!emoji) return;

    try {
      const message = await channel.messages.fetch(messageId);
      await message.removeReaction(emoji, userId);
    } catch (error) {
      console.error(
        '[NEXUS] Could not remove temporary voice panel reaction:',
        error.message
      );
    }
  }
}
