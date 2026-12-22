import 'dotenv/config';
import { Client, Events } from '@fluxerjs/core';
import { getDB, getGuild, getUser, saveDB, migrateLegacy } from './src/store.js';
import { handleCommand } from './src/commands.js';
import { runAutomod } from './src/automod.js';
import { handleReaction } from './src/reactionRoles.js';
import { handleVoiceState, handleVoiceStatesSync, handleTempVoiceReaction } from './src/tempVoice.js';

const instance = process.env.FLUXER_INSTANCE_URL || process.env.FLUXER_INSTANCE || process.env.INSTANCE_URL;
const token = process.env.BOT_TOKEN || process.env.FLUXER_BOT_TOKEN || process.env.TOKEN;
if (!instance || !token) {
  console.error('[NEXUS] Missing instance URL or bot token in .env. Expected FLUXER_INSTANCE and BOT_TOKEN (or existing INSTANCE_URL/TOKEN names).');
  process.exit(1);
}

const client = await Client.fromDiscovery(instance);
const startedAt = Date.now();
const cooldowns = new Map();

client.on(Events.Ready, () => {
  console.log(`[NEXUS] Bot v3.0.0 online as ${client.user?.username || 'unknown'}`);
  console.log(`[NEXUS] Loaded ${Object.keys(getDB().guilds).length} server database(s).`);
});
client.on(Events.Error, error => console.error('[NEXUS] Client error:', error));

client.on(Events.GuildCreate, guild => {
  const data = getGuild(guild.id);
  migrateLegacy(guild.id);
  saveDB();
  console.log(`[NEXUS] Joined server: ${guild.name} (${guild.id})`);
});
client.on(Events.GuildDelete, guild => {
  console.log(`[NEXUS] Left server ${guild.id}; its data has been retained.`);
});

client.on(Events.GuildMemberAdd, async member => {
  const data = getGuild(member.guild.id);
  const channelId = data.settings.channels.welcome;
  if (!channelId) return;
  try {
    const channel = await client.channels.fetch(channelId);
    const text = data.settings.welcomeMessage
      .replaceAll('{user}', `<@${member.id}>`)
      .replaceAll('{username}', member.user.username)
      .replaceAll('{server}', member.guild.name);
    await channel.send({ embeds: [{ title: 'Welcome!', description: text, color: 0x7c5cfc }] });
  } catch (error) { console.error('[NEXUS] Welcome message failed:', error.message); }
});
client.on(Events.GuildMemberRemove, async member => {
  const data = getGuild(member.guild.id);
  const channelId = data.settings.channels.goodbye;
  if (!channelId) return;
  try {
    const channel = await client.channels.fetch(channelId);
    const text = data.settings.goodbyeMessage
      .replaceAll('{username}', member.user?.username || 'A member')
      .replaceAll('{server}', member.guild.name);
    await channel.send({ embeds: [{ title: 'Goodbye', description: text, color: 0x7c5cfc }] });
  } catch (error) { console.error('[NEXUS] Goodbye message failed:', error.message); }
});

client.on(Events.MessageCreate, async message => {
  try {
    if (!message.guildId || message.author.bot) return;
    const guildData = getGuild(message.guildId);
    migrateLegacy(message.guildId);
    const now = Date.now();

    // Check AutoMod before awarding XP.
    if (await runAutomod(message, guildData)) return;

    const user = getUser(guildData, message.author.id, message.author.username);

    user.messages = (user.messages || 0) + 1;
    user.achievements ||= [];
    const milestones = [
      [1, 'First Message'],
      [100, 'Regular'],
      [500, 'Community Regular'],
      [1000, 'NEXUS Veteran']
    ];
    for (const [count, title] of milestones) {
      if (user.messages >= count && !user.achievements.includes(title)) {
        user.achievements.push(title);
      }
    }

    if (guildData.settings.xpEnabled && now - (user.lastXP || 0) >= 60000) {
      const previousLevel = Math.floor(Math.sqrt((user.xp || 0) / 100));
      user.xp += 10 + Math.floor(Math.random() * 11);
      user.lastXP = now;
      const newLevel = Math.floor(Math.sqrt(user.xp / 100));
      if (newLevel > previousLevel && guildData.settings.channels.levels) {
        try {
          const levelChannel = await client.channels.fetch(guildData.settings.channels.levels);
          await levelChannel.send(`🎉 <@${message.author.id}> reached **Level ${newLevel}**!`);
        } catch (error) {
          console.error('[NEXUS] Level announcement failed:', error.message);
        }
      }
      saveDB();
    } else if (user.messages % 25 === 0) {
      saveDB();
    }

    const prefix = guildData.settings.prefix;
    if (!message.content?.startsWith(prefix)) return;
    const first = message.content.slice(prefix.length).trim().split(/\s+/)[0]?.toLowerCase();
    const key = `${message.guildId}:${message.author.id}:${first}`;
    if (cooldowns.has(key) && now - cooldowns.get(key) < 1200) return;
    cooldowns.set(key, now);
    await handleCommand(message, guildData, message.guildId, client);
  } catch (error) {
    console.error('[NEXUS] Message handler error:', error);
    try { await message.reply('NEXUS encountered an error while processing that command. Check the bot logs.'); } catch {}
  }
});


client.on(Events.MessageReactionAdd, payload => {
  handleReaction(client, payload, true);
  handleTempVoiceReaction(client, payload);
});
client.on(Events.MessageReactionRemove, payload => handleReaction(client, payload, false));
if (Events.VoiceStateUpdate) {
  client.on(Events.VoiceStateUpdate, state => handleVoiceState(client, state));
} else {
  console.warn('[NEXUS] VoiceStateUpdate is unavailable; temporary voice automation may not work.');
}

if (Events.VoiceStatesSync) {
  client.on(Events.VoiceStatesSync, payload => handleVoiceStatesSync(client, payload));
}

await client.login(token);
