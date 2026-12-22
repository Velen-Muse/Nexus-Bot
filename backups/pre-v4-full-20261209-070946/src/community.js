import { saveDB, getUser } from './store.js';
import { canModerate } from './moderation.js';

const BRAND = 0x7c5cfc;
const mentionId = value => value?.match(/^<@!?(\d+)>$/)?.[1] || value;
const send = (message, title, description, color = BRAND) =>
  message.reply({ embeds: [{ title, description, color, timestamp: new Date().toISOString(), footer: { text: 'NEXUS Bot v4.0.0' } }] });

function ensure(data) {
  data.tickets ||= {};
  data.customCommands ||= {};
  data.giveaways ||= {};
  data.events ||= {};
  data.achievements ||= {};
}

function id() { return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`; }

async function customCommand(message, data, prefix, command, args) {
  const entry = data.customCommands?.[command];
  if (!entry) return false;
  const output = String(entry.response || '')
    .replaceAll('{user}', `<@${message.author.id}>`)
    .replaceAll('{username}', message.author.username)
    .replaceAll('{server}', message.guild?.name || 'this server')
    .replaceAll('{args}', args.join(' '));
  await message.reply(output.slice(0, 1900));
  return true;
}

export async function handleCommunityCommand(message, data, guildId, client) {
  const prefix = data.settings.prefix || 'n!';
  const raw = message.content.slice(prefix.length).trim();
  const [root, ...rest] = raw.split(/\s+/);
  const command = (root || '').toLowerCase();
  const args = rest;
  const text = rest.join(' ');
  ensure(data);

  if (await customCommand(message, data, prefix, command, args)) return true;

  if (command === 'custom') {
    const sub = (args[0] || '').toLowerCase();
    if (sub === 'add') {
      if (!(await canModerate(message, data))) return true;
      const rawValue = args.slice(1).join(' ');
      const [name, ...response] = rawValue.split('|');
      const key = (name || '').trim().toLowerCase();
      const value = response.join('|').trim();
      const reserved = ['help','ping','server','profile','rank','balance','bal','daily','work','pay','leaderboard','coinflip','dice','shop','inventory','buy','config','settings','setprefix','setchannel','setmodrole','automod','warn','warnings','clearwarnings','kick','ban','unban','timeout','untimeout','purge','cases','case','reason','suggest','poll','report','announce','ticket','custom','giveaway','event','starboard','tempvoice','reactionrole','xpleaderboard','achievements'];
      if (!/^[a-z0-9_-]{2,24}$/.test(key) || !value || reserved.includes(key)) {
        await send(message, 'Custom command usage', `${prefix}custom add name | response`);
        return true;
      }
      data.customCommands[key] = { response: value.slice(0, 1800), createdBy: message.author.id, createdAt: Date.now() };
      saveDB();
      await send(message, 'Custom command saved', `Use \`${prefix}${key}\` to run it. Placeholders: \`{user}\`, \`{username}\`, \`{server}\`, \`{args}\`.`);
      return true;
    }
    if (sub === 'remove') {
      if (!(await canModerate(message, data))) return true;
      const key = (args[1] || '').toLowerCase();
      if (!data.customCommands[key]) { await send(message, 'Not found', `No custom command named \`${key}\`.`); return true; }
      delete data.customCommands[key]; saveDB();
      await send(message, 'Custom command removed', `Deleted \`${key}\`.`);
      return true;
    }
    if (sub === 'list') {
      const names = Object.keys(data.customCommands);
      await send(message, 'Custom commands', names.length ? names.map(x => `\`${prefix}${x}\``).join(', ') : 'No custom commands have been created.');
      return true;
    }
    await send(message, 'Custom commands', `${prefix}custom add name | response\n${prefix}custom remove name\n${prefix}custom list`);
    return true;
  }

  if (command === 'ticket') {
    const sub = (args[0] || '').toLowerCase();
    if (sub === 'setup') {
      if (!(await canModerate(message, data))) return true;
      const categoryId = args[1]?.match(/^<#(\d+)>$/)?.[1] || args[1];
      if (!categoryId || !/^\d+$/.test(categoryId)) {
        await send(message, 'Ticket setup', `${prefix}ticket setup <category ID>`);
        return true;
      }
      data.settings.ticketCategoryId = categoryId; saveDB();
      await send(message, 'Tickets configured', `New tickets will be created under category \`${categoryId}\`.`);
      return true;
    }
    if (sub === 'open') {
      if (!data.settings.ticketCategoryId) { await send(message, 'Tickets not configured', `A moderator must run \`${prefix}ticket setup <category ID>\` first.`); return true; }
      const existing = Object.values(data.tickets).find(t => t.ownerId === message.author.id && t.status === 'open');
      if (existing) { await send(message, 'You already have a ticket', `Continue here: <#${existing.channelId}>`); return true; }
      try {
        const guild = client.guilds.get(guildId);
        const channel = await guild.createChannel({
          name: `ticket-${message.author.username}`.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 90),
          type: 0,
          parentId: data.settings.ticketCategoryId
        });
        await channel.permissionOverwrites.edit(guildId, { type: 0, deny: ['ViewChannel'] });
        await channel.permissionOverwrites.edit(message.author.id, { type: 1, allow: ['ViewChannel', 'SendMessages', 'ReadMessageHistory'] });
        for (const roleId of data.settings.modRoles || []) {
          await channel.permissionOverwrites.edit(roleId, { type: 0, allow: ['ViewChannel', 'SendMessages', 'ReadMessageHistory'] });
        }
        const ticketId = id();
        data.tickets[ticketId] = { channelId: channel.id, ownerId: message.author.id, status: 'open', reason: text.slice(5).trim(), createdAt: Date.now() };
        saveDB();
        await channel.send({ embeds: [{ title: 'NEXUS Support Ticket', description: `Hello <@${message.author.id}>! Please describe what you need help with.\n\nA member of staff will be with you shortly.\n\nClose this ticket with \`${prefix}ticket close\`.`, color: BRAND }] });
        await send(message, 'Ticket created', `Your private ticket is ready: <#${channel.id}>`);
      } catch (error) {
        console.error('[NEXUS] Ticket creation failed:', error);
        await send(message, 'Ticket creation failed', error.message || 'Check the bot permissions and category ID.', 0xd9534f);
      }
      return true;
    }
    if (sub === 'close') {
      const entry = Object.entries(data.tickets).find(([, t]) => t.channelId === message.channelId && t.status === 'open');
      if (!entry) { await send(message, 'Not a ticket', 'This channel is not an open NEXUS ticket.'); return true; }
      const [ticketId, ticket] = entry;
      if (ticket.ownerId !== message.author.id && !(await canModerate(message, data))) return true;
      ticket.status = 'closed'; ticket.closedAt = Date.now(); ticket.closedBy = message.author.id;
      saveDB();
      try {
        await message.channel.permissionOverwrites.edit(ticket.ownerId, { type: 1, deny: ['SendMessages'] });
        await message.channel.edit({ name: `closed-${message.channel.name}`.slice(0, 100) });
      } catch (error) { console.error('[NEXUS] Ticket close permissions failed:', error.message); }
      await send(message, 'Ticket closed', `Ticket \`${ticketId}\` has been marked closed. Staff can retain or delete this channel manually.`);
      return true;
    }
    if (sub === 'list') {
      if (!(await canModerate(message, data))) return true;
      const open = Object.values(data.tickets).filter(t => t.status === 'open');
      await send(message, 'Open tickets', open.length ? open.map(t => `<#${t.channelId}> — <@${t.ownerId}>`).join('\n') : 'There are no open tickets.');
      return true;
    }
    await send(message, 'Ticket commands', `${prefix}ticket setup <category ID>\n${prefix}ticket open\n${prefix}ticket close\n${prefix}ticket list`);
    return true;
  }

  if (command === 'giveaway') {
    const sub = (args[0] || '').toLowerCase();
    if (sub === 'create') {
      if (!(await canModerate(message, data))) return true;
      const prize = args.slice(1).join(' ').trim();
      if (!prize) { await send(message, 'Usage', `${prefix}giveaway create <prize>`); return true; }
      const giveawayId = id();
      data.giveaways[giveawayId] = { prize, hostId: message.author.id, channelId: message.channelId, entrants: [], status: 'open', createdAt: Date.now() };
      saveDB();
      await send(message, '🎉 Giveaway created', `**Prize:** ${prize}\n**ID:** \`${giveawayId}\`\nEnter with \`${prefix}giveaway enter ${giveawayId}\`.\nA moderator can finish it with \`${prefix}giveaway end ${giveawayId}\`.`);
      return true;
    }
    if (sub === 'enter') {
      const g = data.giveaways[args[1]];
      if (!g || g.status !== 'open') { await send(message, 'Giveaway unavailable', 'That giveaway does not exist or has ended.'); return true; }
      if (!g.entrants.includes(message.author.id)) g.entrants.push(message.author.id);
      saveDB(); await send(message, 'Entry recorded', `You are entered for **${g.prize}**.`);
      return true;
    }
    if (sub === 'end' || sub === 'reroll') {
      if (!(await canModerate(message, data))) return true;
      const g = data.giveaways[args[1]];
      if (!g || (sub === 'end' && g.status !== 'open') || !g.entrants.length) { await send(message, 'Cannot finish giveaway', 'Check the ID, status and entrant list.'); return true; }
      const winner = g.entrants[Math.floor(Math.random() * g.entrants.length)];
      if (sub === 'end') { g.status = 'ended'; g.endedAt = Date.now(); }
      g.winners ||= []; g.winners.push(winner); saveDB();
      await send(message, sub === 'end' ? '🎉 Giveaway ended' : '🎉 Giveaway rerolled', `**${g.prize}** — winner: <@${winner}>`);
      return true;
    }
    if (sub === 'list') {
      const list = Object.entries(data.giveaways).filter(([,g]) => g.status === 'open');
      await send(message, 'Active giveaways', list.length ? list.map(([key,g]) => `\`${key}\` — ${g.prize} (${g.entrants.length} entries)`).join('\n') : 'No active giveaways.');
      return true;
    }
    await send(message, 'Giveaway commands', `${prefix}giveaway create <prize>\n${prefix}giveaway enter <ID>\n${prefix}giveaway end <ID>\n${prefix}giveaway reroll <ID>\n${prefix}giveaway list`);
    return true;
  }

  if (command === 'event') {
    const sub = (args[0] || '').toLowerCase();
    if (sub === 'create') {
      if (!(await canModerate(message, data))) return true;
      const [title, ...description] = args.slice(1).join(' ').split('|');
      if (!title?.trim()) { await send(message, 'Usage', `${prefix}event create title | details`); return true; }
      const eventId = id();
      data.events[eventId] = { title: title.trim(), description: description.join('|').trim(), hostId: message.author.id, attendees: [], status: 'scheduled', createdAt: Date.now() };
      saveDB();
      await send(message, 'Event created', `**${title.trim()}**\n${description.join('|').trim()}\nEvent ID: \`${eventId}\`\nJoin with \`${prefix}event join ${eventId}\`.`);
      return true;
    }
    if (sub === 'join' || sub === 'leave') {
      const e = data.events[args[1]];
      if (!e || e.status !== 'scheduled') { await send(message, 'Event unavailable', 'That event does not exist or is no longer scheduled.'); return true; }
      e.attendees ||= [];
      e.attendees = e.attendees.filter(x => x !== message.author.id);
      if (sub === 'join') e.attendees.push(message.author.id);
      saveDB(); await send(message, sub === 'join' ? 'You are attending' : 'Attendance updated', `**${e.title}** — ${e.attendees.length} attendee(s).`);
      return true;
    }
    if (sub === 'list') {
      const list = Object.entries(data.events).filter(([,e]) => e.status === 'scheduled');
      await send(message, 'Upcoming events', list.length ? list.map(([key,e]) => `\`${key}\` — **${e.title}** (${e.attendees?.length || 0} attending)`).join('\n') : 'No upcoming events.');
      return true;
    }
    if (sub === 'cancel') {
      if (!(await canModerate(message, data))) return true;
      const e = data.events[args[1]];
      if (!e || e.status !== 'scheduled') { await send(message, 'Event unavailable', 'That event does not exist or is already closed.'); return true; }
      e.status = 'cancelled'; e.cancelledAt = Date.now(); saveDB();
      await send(message, 'Event cancelled', `**${e.title}** has been cancelled.`);
      return true;
    }
    await send(message, 'Event commands', `${prefix}event create title | details\n${prefix}event join <ID>\n${prefix}event leave <ID>\n${prefix}event list\n${prefix}event cancel <ID>`);
    return true;
  }

  if (command === 'poll' && (args[0] || '').toLowerCase() === 'vote') {
    const poll = data.polls[args[1]];
    const choice = Number(args[2]);
    if (!poll || !Number.isInteger(choice) || choice < 1 || choice > poll.options.length) {
      await send(message, 'Poll vote usage', `${prefix}poll vote <poll ID> <option number>`);
      return true;
    }
    poll.votes ||= {};
    poll.votes[message.author.id] = choice - 1;
    saveDB();
    await send(message, 'Vote recorded', `Your vote for **${poll.options[choice - 1]}** has been saved.`);
    return true;
  }

  if (command === 'starboard') {
    const sub = (args[0] || '').toLowerCase();
    if (sub === 'setup') {
      if (!(await canModerate(message, data))) return true;
      const channelId = args[1]?.match(/^<#(\d+)>$/)?.[1] || args[1];
      if (!channelId) { await send(message, 'Usage', `${prefix}starboard setup <channel ID>`); return true; }
      data.settings.channels.starboard = channelId; saveDB();
      await send(message, 'Starboard configured', `Starboard posts will go to <#${channelId}>.`);
      return true;
    }
    if (sub === 'add') {
      if (!(await canModerate(message, data))) return true;
      const messageId = args[1];
      const channelId = args[2]?.match(/^<#(\d+)>$/)?.[1] || args[2] || message.channelId;
      const targetChannel = await client.channels.fetch(channelId).catch(() => null);
      const target = await targetChannel?.messages.fetch(messageId).catch(() => null);
      if (!target || !data.settings.channels.starboard) { await send(message, 'Starboard error', 'Check the message ID and configure a starboard channel first.'); return true; }
      const existing = Object.values(data.starboard).find(x => x.messageId === messageId);
      if (existing) { await send(message, 'Already featured', 'That message is already on the starboard.'); return true; }
      const destination = await client.channels.fetch(data.settings.channels.starboard);
      const posted = await destination.send({ embeds: [{ title: '⭐ Starboard', description: String(target.content || '(No text content)').slice(0, 3500), color: BRAND, footer: { text: `Featured message • ${target.author?.username || 'Unknown'}` } }] });
      data.starboard[posted.id] = { messageId, channelId, postedAt: Date.now(), postedMessageId: posted.id };
      saveDB(); await send(message, 'Message featured', `Added message \`${messageId}\` to <#${data.settings.channels.starboard}>.`);
      return true;
    }
    await send(message, 'Starboard commands', `${prefix}starboard setup <channel ID>\n${prefix}starboard add <message ID> [channel ID]`);
    return true;
  }

  if (command === 'xpleaderboard') {
    const top = Object.entries(data.users).sort((a,b) => (b[1].xp || 0) - (a[1].xp || 0)).slice(0, 10);
    await send(message, 'XP leaderboard', top.length ? top.map(([uid,u],i) => `**${i+1}.** ${u.username || uid} — ${u.xp || 0} XP (Level ${Math.floor(Math.sqrt((u.xp || 0) / 100))})`).join('\n') : 'No XP records yet.');
    return true;
  }

  if (command === 'achievements') {
    const targetId = mentionId(args[0]) || message.author.id;
    const target = getUser(data, targetId, targetId);
    const earned = target.achievements || [];
    await send(message, `Achievements — ${target.username}`, earned.length ? earned.map(x => `🏅 ${x}`).join('\n') : 'No achievements unlocked yet.');
    return true;
  }

  if (command === 'ticket' || command === 'custom' || command === 'giveaway' || command === 'event' || command === 'starboard') return true;
  return false;
}
