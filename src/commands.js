import { handleReactionRoleCommand } from './reactionRoles.js';
import { handleTempVoiceCommand } from './tempVoice.js';
import { saveDB, getUser } from './store.js';
import { canModerate, createCase, isStaff } from './moderation.js';
import { handleCommunityCommand } from './community.js';
import { handleV4Command } from './v4.js';

const BRAND = 0x7c5cfc;
const embed = (title, description, color = BRAND) => ({
  embeds: [{ title, description, color, timestamp: new Date().toISOString(), footer: { text: 'NEXUS Bot v3.0.0' } }]
});
const reply = (m, title, description, color) => m.reply(embed(title, description, color));
const mentionId = value => value?.match(/^<@!?(\d+)>$/)?.[1] || value;

export async function handleCommand(message, guildData, guildId, client) {
  if (await handleV4Command(message, guildData, guildId, client)) return;
  if (await handleCommunityCommand(message, guildData, guildId, client)) return;
  if (await handleReactionRoleCommand(message, guildData, guildId, client)) return;
  if (await handleTempVoiceCommand(message, guildData, guildId, client)) return;

  const prefix = guildData.settings.prefix;
  const raw = message.content.slice(prefix.length).trim();
  if (!raw) return;
  const [commandRaw, ...args] = raw.split(/\s+/);
  const command = commandRaw.toLowerCase();
  const userId = message.author.id;
  const user = getUser(guildData, userId, message.author.username);
  const argText = args.join(' ');

  switch (command) {
    case 'help': {
      const fields = [
        {
          name: '🌐 General',
          value:
            `\`${prefix}help\` — Show this command menu\n` +
            `\`${prefix}ping\` — Check bot response\n` +
            `\`${prefix}server\` — Server information\n` +
            `\`${prefix}profile\` — View your profile\n` +
            `\`${prefix}rank\` — View your XP and level`
        },
        {
          name: '🛡️ Moderation',
          value:
            `\`${prefix}warn @user [reason]\` — Warn a member\n` +
            `\`${prefix}warnings @user\` — View warning history\n` +
            `\`${prefix}clearwarnings @user\` — Clear warnings\n` +
            `\`${prefix}kick @user [reason]\` — Kick a member\n` +
            `\`${prefix}ban @user [reason]\` — Ban a member\n` +
            `\`${prefix}unban userID [reason]\` — Unban a user\n` +
            `\`${prefix}timeout @user [minutes] [reason]\` — Timeout\n` +
            `\`${prefix}untimeout @user [reason]\` — Remove timeout\n` +
            `\`${prefix}purge [amount]\` — Delete recent messages\n` +
            `\`${prefix}cases\` — View recent moderation cases`
        },
        {
          name: '⚙️ Configuration',
          value:
            `\`${prefix}config\` — View server configuration\n` +
            `\`${prefix}settings\` — View server settings\n` +
            `\`${prefix}setprefix <prefix>\` — Change server prefix\n` +
            `\`${prefix}setchannel <type> #channel\` — Configure channels\n` +
            `\`${prefix}setmodrole <role>\` — Add a moderator role\n` +
            `\`${prefix}automod on|off|status\` — Manage automod\n` +
            `\`${prefix}automod punishment <type>\` — Set punishment\n` +
            `\`${prefix}automod blockword <phrase>\` — Block a phrase\n` +
            `\`${prefix}automod exemptchannel #channel\` — Exempt a channel`
        },
        {
          name: '💰 Economy',
          value:
            `\`${prefix}balance\` — Check your coins\n` +
            `\`${prefix}daily\` — Claim your daily reward\n` +
            `\`${prefix}work\` — Earn coins\n` +
            `\`${prefix}pay @user <amount>\` — Send coins\n` +
            `\`${prefix}leaderboard\` — View the richest members\n` +
            `\`${prefix}shop\` — Browse the shop\n` +
            `\`${prefix}inventory\` — View your items\n` +
            `\`${prefix}buy <item>\` — Purchase an item`
        },
        {
          name: '🎮 Fun',
          value:
            `\`${prefix}coinflip\` — Flip a coin\n` +
            `\`${prefix}dice\` — Roll a dice`
        },
        {
          name: '💬 Community',
          value:
            `\`${prefix}suggest <message>\` — Submit a suggestion\n` +
            `\`${prefix}poll Question | Option 1 | Option 2\` — Create a poll\n` +
            `\`${prefix}report <details>\` — Report an issue\n` +
            `\`${prefix}announce <message>\` — Post an announcement`
        }
,
        {
          name: '✨ NEXUS Community',
          value:
            `\`${prefix}ticket open|close|list\` — Private support tickets\n` +
            `\`${prefix}custom add|remove|list\` — Custom commands\n` +
            `\`${prefix}giveaway create|enter|end|reroll|list\` — Giveaways\n` +
            `\`${prefix}event create|join|leave|list|cancel\` — Community events\n` +
            `\`${prefix}starboard setup|add\` — Starboard management\n` +
            `\`${prefix}poll vote <id> <option>\` — Vote in a poll\n` +
            `\`${prefix}achievements [@user]\` — View achievements\n` +
            `\`${prefix}xpleaderboard\` — XP rankings`
        },
      ];

      return message.reply({
        embeds: [{
          title: '✦ NEXUS — Command Centre',
          description:
            'Welcome to **NEXUS**! Your server companion for moderation, ' +
            'community management and fun.\\n\\n' +
            `Use \`${prefix}help\` whenever you need a reminder of my commands.\\n` +
            'Commands and settings are stored separately for each server.',
          color: BRAND,
          fields,
          footer: {
            text: `NEXUS Bot v3.0.0 • Prefix: ${prefix}`
          },
          timestamp: new Date().toISOString()
        }]
      });
    }
    case 'ping': return reply(message, 'Pong!', 'NEXUS is responding.');
    case 'server': return reply(message, message.guild?.name || 'Server', `Server ID: \`${guildId}\`\nMembers and settings are isolated to this server.`);
    case 'profile':
    case 'rank':
      return reply(message, `${user.username}'s profile`, `**Coins:** ${user.coins}\n**XP:** ${user.xp}\n**Level:** ${Math.floor(Math.sqrt(user.xp / 100))}\n**Messages:** ${user.messages || 0}\n**Achievements:** ${(user.achievements || []).length}`);
    case 'balance':
    case 'bal': return reply(message, 'Wallet', `${user.username}: **${user.coins}** coins`);
    case 'daily': {
      const now = Date.now(), day = 86400000;
      if (now - (user.lastDaily || 0) < day) return reply(message, 'Daily reward', `Come back in ${Math.ceil((day - (now - user.lastDaily)) / 3600000)} hour(s).`);
      user.dailyStreak = now - (user.lastDaily || 0) < day * 2 ? (user.dailyStreak || 0) + 1 : 1;
      const amount = 100 + Math.min(user.dailyStreak - 1, 10) * 10;
      user.coins += amount; user.lastDaily = now; saveDB();
      return reply(message, 'Daily reward claimed!', `You received **${amount}** coins. Streak: **${user.dailyStreak}** day(s).`);
    }
    case 'work': {
      const now = Date.now(), last = guildData.work[userId] || 0;
      if (now - last < 3600000) return reply(message, 'Work cooldown', 'You can work again in about an hour.');
      const amount = 40 + Math.floor(Math.random() * 61);
      user.coins += amount; guildData.work[userId] = now; saveDB();
      return reply(message, 'Work complete', `You earned **${amount}** coins.`);
    }
    case 'pay': {
      const target = mentionId(args[0]), amount = Math.floor(Number(args[1]));
      if (!target || target === userId || !Number.isFinite(amount) || amount < 1 || amount > user.coins) return reply(message, 'Usage', `${prefix}pay @user amount`);
      const recipient = getUser(guildData, target, target);
      user.coins -= amount; recipient.coins += amount; saveDB();
      return reply(message, 'Transfer complete', `Transferred **${amount}** coins to <@${target}>.`);
    }
    case 'leaderboard': {
      const top = Object.entries(guildData.users).sort((a,b) => b[1].coins - a[1].coins).slice(0,10);
      return reply(message, 'Server Economy Leaderboard', top.length ? top.map(([id,u],i) => `**${i+1}.** ${u.username || id} — ${u.coins} coins`).join('\n') : 'No users yet.');
    }
    case 'coinflip': {
      const result = Math.random() < .5 ? 'Heads' : 'Tails';
      return reply(message, 'Coin flip', `🪙 ${result}`);
    }
    case 'dice': return reply(message, 'Dice roll', `🎲 You rolled **${1 + Math.floor(Math.random() * 6)}**.`);
    case 'shop': return reply(message, 'Shop', '**Starter badge** — 250 coins\n**XP boost** — 500 coins\n(Items are server-specific; more shop items can be added in the next module update.)');
    case 'inventory': return reply(message, 'Inventory', (guildData.inventory[userId] || []).join('\n') || 'Your inventory is empty.');
    case 'buy': {
      const item = args.join(' ').toLowerCase();
      const prices = { 'starter badge': 250, 'xp boost': 500 };
      if (!prices[item]) return reply(message, 'Shop item not found', `Try: ${prefix}shop`);
      if (user.coins < prices[item]) return reply(message, 'Not enough coins', `You need ${prices[item]} coins.`);
      if ((guildData.inventory[userId] || []).includes(item)) return reply(message, 'Already owned', `You already own **${item}**.`);
      user.coins -= prices[item]; (guildData.inventory[userId] ||= []).push(item); saveDB();
      return reply(message, 'Purchase complete', `You bought **${item}**.`);
    }
    case 'config':
    case 'settings': {
      const s = guildData.settings;
      return reply(message, 'Server configuration',
`**Prefix:** ${s.prefix}
**Moderator roles:** ${s.modRoles.length ? s.modRoles.map(x => `<@&${x}>`).join(', ') : 'None configured'}
**Automod:** ${s.automod.enabled ? 'Enabled' : 'Disabled'}
**Channels:**\n${Object.entries(s.channels).map(([k,v]) => `• ${k}: ${v ? `<#${v}>` : 'Not set'}`).join('\n')}`);
    }
    case 'setprefix': {
      if (!await canModerate(message, guildData)) return;
      const p = args[0];
      if (!p || p.length > 4 || /\s/.test(p)) return reply(message, 'Usage', `${prefix}setprefix <prefix>`);
      guildData.settings.prefix = p; saveDB();
      return reply(message, 'Prefix updated', `This server's prefix is now \`${p}\`.`);
    }
    case 'setchannel': {
      if (!await canModerate(message, guildData)) return;
      const requestedKey = args[0] || '';
      const key = Object.keys(guildData.settings.channels)
        .find(name => name.toLowerCase() === requestedKey.toLowerCase());

      const channelMention = args[1]?.match(/^<#(\d+)>$/)?.[1];
      const id = channelMention || (args[1] && /^\d+$/.test(args[1]) ? args[1] : null);

      if (!key || !id) {
        return reply(
          message,
          'Usage',
          `${prefix}setchannel <${Object.keys(guildData.settings.channels).join('|')}> #channel`
        );
      }

      guildData.settings.channels[key] = id;
      saveDB();

      return reply(message, 'Channel configured', `${key} channel set to <#${id}>.`);
    }
    case 'setmodrole': {
      if (!await canModerate(message, guildData)) return;
      const id = args[0]?.match(/^<@&(\d+)>$/)?.[1] || args[0];
      if (!id) return reply(message, 'Usage', `${prefix}setmodrole <role ID or mention>`);
      if (!guildData.settings.modRoles.includes(id)) guildData.settings.modRoles.push(id);
      saveDB(); return reply(message, 'Moderator role added', `<@&${id}> can now use NEXUS moderation commands.`);
    }
    case 'automod': {
      if (!await canModerate(message, guildData)) return;
      const sub = (args[0] || '').toLowerCase(), cfg = guildData.settings.automod;
      if (sub === 'on' || sub === 'off') { cfg.enabled = sub === 'on'; saveDB(); return reply(message, 'Automod updated', `Automod is now **${sub}**.`); }
      if (sub === 'status') return reply(message, 'Automod settings', `Enabled: ${cfg.enabled}\nSpam: ${cfg.spam}\nDuplicate: ${cfg.duplicate}\nMentions: ${cfg.mentions}\nCaps: ${cfg.caps}\nInvites: ${cfg.invites}\nLinks: ${cfg.links}\nPunishment: ${cfg.punishment}`);
      if (sub === 'punishment' && ['warn','timeout','kick','ban'].includes(args[1])) { cfg.punishment = args[1]; saveDB(); return reply(message, 'Automod punishment', `Punishment set to ${args[1]}.`); }
      if (sub === 'blockword' && args.slice(1).join(' ')) { cfg.blockedWords.push(args.slice(1).join(' ').toLowerCase()); saveDB(); return reply(message, 'Blocked phrase added', `Added: ${args.slice(1).join(' ')}`); }
      if (sub === 'exemptchannel') { const id = mentionId(args[1]); if (!id) return reply(message,'Usage',`${prefix}automod exemptchannel #channel`); cfg.exemptChannels.push(id); saveDB(); return reply(message,'Automod exemption',`Exempted <#${id}>.`); }
      return reply(message, 'Automod help', `${prefix}automod on|off|status\n${prefix}automod punishment warn|timeout|kick|ban\n${prefix}automod blockword <phrase>\n${prefix}automod exemptchannel #channel`);
    }
    case 'warn':
    case 'warnings':
    case 'clearwarnings':
    case 'kick':
    case 'ban':
    case 'unban':
    case 'timeout':
    case 'untimeout':
    case 'purge':
    case 'cases':
    case 'case':
    case 'reason': {
      if (!await canModerate(message, guildData)) return;
      const targetId = mentionId(args[0]);
      if (command === 'purge') {
        const count = Math.max(1, Math.min(100, Number(args[0]) || 10));
        const channel = await message.resolveChannel();
        const deleted = await channel.bulkDelete(count);
        return reply(message, 'Purge complete', `Deleted ${deleted.length} message(s).`);
      }
      if (command === 'cases') {
        const filterId = args[0] ? mentionId(args[0]) : null;
        const cases = guildData.cases
          .filter(c => !filterId || c.targetId === filterId)
          .slice(-10)
          .reverse();

        return reply(
          message,
          'Moderation cases',
          cases.length
            ? cases.map(c => `**#${c.id}** ${c.action} — ${c.targetName || c.targetId}`).join('\n')
            : 'No matching cases found.'
        );
      }

      if (command === 'case') {
        const caseId = Number(args[0]);
        if (!Number.isInteger(caseId) || caseId < 1) {
          return reply(message, 'Usage', `${prefix}case <case ID>`);
        }

        const entry = guildData.cases.find(c => Number(c.id) === caseId);
        if (!entry) return reply(message, 'Case not found', `No moderation case #${caseId} exists.`);

        return reply(
          message,
          `Moderation case #${entry.id}`,
          [
            `**Action:** ${entry.action}`,
            `**Target:** ${entry.targetName || 'Unknown'} (${entry.targetId || 'Unknown'})`,
            `**Moderator:** ${entry.moderatorName || entry.moderatorId || 'Unknown'}`,
            `**Reason:** ${entry.reason || 'No reason supplied'}`,
            `**Date:** ${new Date(entry.at).toLocaleString()}`,
            entry.reasonUpdatedAt ? `**Reason last updated:** ${new Date(entry.reasonUpdatedAt).toLocaleString()}` : null
          ].filter(Boolean).join('\n')
        );
      }

      if (command === 'reason') {
        const caseId = Number(args[0]);
        const newReason = args.slice(1).join(' ').trim();

        if (!Number.isInteger(caseId) || caseId < 1 || !newReason) {
          return reply(message, 'Usage', `${prefix}reason <case ID> <new reason>`);
        }

        const entry = guildData.cases.find(c => Number(c.id) === caseId);
        if (!entry) return reply(message, 'Case not found', `No moderation case #${caseId} exists.`);

        entry.reason = newReason;
        entry.reasonUpdatedAt = Date.now();
        entry.reasonUpdatedBy = userId;
        saveDB();

        return reply(message, 'Case reason updated', `Updated the reason for moderation case **#${caseId}**.`);
      }
      if (!targetId) return reply(message, 'Missing user', `Usage: ${prefix}${command} @user [reason]`);
      const reason = args.slice(1).join(' ') || 'No reason supplied';
      if (command === 'warnings') {
        const list = guildData.warnings[targetId] || [];
        return reply(message, 'Warning history', list.length ? list.map((w,i) => `**${i+1}.** ${w.reason} — ${new Date(w.at).toLocaleString()}`).join('\n') : 'No warnings found.');
      }
      if (command === 'clearwarnings') {
        delete guildData.warnings[targetId]; saveDB();
        return reply(message, 'Warnings cleared', `Cleared warnings for <@${targetId}>.`);
      }
      const guild = await message.resolveGuild();
      const member = await guild.members.resolve(targetId).catch(() => null);
      const actor = message.member || await guild.members.resolve(userId).catch(() => null);

      if (member?.id === guild.ownerId) {
        return reply(message, 'Action blocked', 'The server owner cannot be targeted by moderation commands.');
      }

      const actorCanManageStaff =
        userId === guild.ownerId ||
        actor?.permissions?.has?.('Administrator') ||
        actor?.permissions?.has?.('ManageGuild');

      if (member && isStaff(member, guildData) && !actorCanManageStaff) {
        return reply(message, 'Action blocked', 'You cannot moderate another staff member.');
      }
      let action = command;
      if (command === 'warn') {
        (guildData.warnings[targetId] ||= []).push({ at: Date.now(), reason, moderator: message.author.id });
      } else if (command === 'kick') {
        if (!member?.kickable) return reply(message, 'Cannot kick', 'The member is not kickable or the bot lacks permission.');
        await member.kick(reason);
      } else if (command === 'ban') {
        if (member ? !member.bannable : false) return reply(message, 'Cannot ban', 'The member is not bannable.');
        await guild.ban(targetId, { reason });
      } else if (command === 'unban') {
        await guild.unban(targetId, reason);
      } else if (command === 'timeout') {
        const minutes = Math.max(1, Math.min(40320, Number(args[1]) || 10));
        const why = args.slice(2).join(' ') || 'No reason supplied';
        if (!member?.moderatable) return reply(message, 'Cannot timeout', 'The member is not moderatable.');
        await member.timeout(minutes * 60000, why); action = `timeout (${minutes}m)`;
      } else if (command === 'untimeout') {
        if (!member?.moderatable) return reply(message, 'Cannot remove timeout', 'The member is not moderatable.');
        await member.timeout(null, reason);
      }
      await createCase(guildId, guildData, { action, targetId, targetName: member?.displayName || targetId, moderatorId: userId, moderatorName: message.author.username, reason }, message.client);
      saveDB();
      return reply(message, 'Moderation action complete', `**${action}** recorded for <@${targetId}>.\nReason: ${reason}`);
    }
    case 'suggest': {
      if (!argText) return reply(message, 'Usage', `${prefix}suggest <your suggestion>`);
      const id = `${Date.now()}`;
      guildData.suggestions[id] = { author: userId, text: argText, votes: { up: [], down: [] }, at: Date.now() };
      saveDB();
      const channelId = guildData.settings.channels.suggestions;
      if (channelId) {
        const ch = await message.client.channels.fetch(channelId);
        await ch.send({ embeds: [{ title: `Suggestion #${id.slice(-6)}`, description: argText, color: BRAND, footer: { text: `Submitted by ${message.author.username}` } }] });
      }
      return reply(message, 'Suggestion submitted', 'Your suggestion has been recorded.');
    }
    case 'poll': {
      if (!await canModerate(message, guildData)) return;
      const [question, ...options] = argText.split('|').map(x => x.trim());
      if (!question || options.length < 2) return reply(message, 'Usage', `${prefix}poll Question | Option 1 | Option 2`);
      const id = `${Date.now()}`;
      guildData.polls[id] = { question, options, votes: {}, at: Date.now() }; saveDB();
      return reply(message, 'Poll created', `**${question}**\n${options.map((o,i) => `${i+1}. ${o}`).join('\n')}\n\nPoll ID: \`${id}\`\nVoting command support can be enabled in a follow-up module update.`);
    }
    case 'report': {
      if (!argText) return reply(message, 'Usage', `${prefix}report <details>`);
      const id = `${Date.now()}`;
      const channelId = guildData.settings.channels.reports;
      if (channelId) {
        const ch = await message.client.channels.fetch(channelId);
        await ch.send({ embeds: [{ title: `User report #${id.slice(-6)}`, description: argText, color: 0xe0a030, footer: { text: `Reported by ${message.author.username} (${userId})` } }] });
      }
      return reply(message, 'Report submitted', 'Your report has been sent to the server staff.');
    }
    case 'announce': {
      if (!await canModerate(message, guildData)) return;
      const channelId = guildData.settings.channels.announcements;
      if (!channelId || !argText) return reply(message, 'Usage', `${prefix}announce <message> (configure announcements with setchannel first)`);
      const ch = await message.client.channels.fetch(channelId);
      await ch.send({ embeds: [{ title: 'Announcement', description: argText, color: BRAND }] });
      return reply(message, 'Announcement sent', `Posted in <#${channelId}>.`);
    }
    default: return;
  }
}
