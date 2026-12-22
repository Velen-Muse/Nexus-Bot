import { saveDB, getUser, getDB, getGuild } from './store.js';
import { canModerate } from './moderation.js';
const BRAND=0x7c5cfc, now=()=>Date.now(), id=()=>`${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
const mention=x=>x?.match(/^<@!?(\d+)>$/)?.[1]||x;
const channel=x=>x?.match(/^<#(\d+)>$/)?.[1]||x;
const embed=(title,description)=>({embeds:[{title,description,color:BRAND,timestamp:new Date().toISOString(),footer:{text:'NEXUS Bot v4.0.0'}}]});
const reply=(m,t,d)=>m.reply(embed(t,d));
const ensure=g=>{g.tickets||={};g.giveaways||={};g.events||={};g.customCommands||={};g.achievements||={};g.starboard||={};g.moderationNotes||={};g.xpBoosts||={};g.bank||={};};
const duration=x=>{const m=String(x||'').match(/^(\d+)(s|m|h|d)$/i);return m?Number(m[1])*({s:1e3,m:6e4,h:36e5,d:864e5}[m[2].toLowerCase()]):0;};

export async function handleV4Command(m,g,gid,client){
 if(!m.guildId||!m.content)return false;const p=g.settings.prefix||'n!';if(!m.content.startsWith(p))return false;
 const [cmd0,...a]=m.content.slice(p.length).trim().split(/\s+/),cmd=(cmd0||'').toLowerCase();ensure(g);
 if(cmd==='ticket'){
  const sub=(a[0]||'').toLowerCase(),t=Object.values(g.tickets).find(x=>x.channelId===m.channelId);
  if(sub==='claim'){if(!t||t.status!=='open')return reply(m,'Not a ticket','Use this inside an open ticket.');if(!await canModerate(m,g))return true;if(t.claimedBy)return reply(m,'Already claimed',`Claimed by <@${t.claimedBy}>.`);t.claimedBy=m.author.id;t.claimedAt=now();saveDB();return reply(m,'Ticket claimed',`<@${m.author.id}> is handling this ticket.`);}
  if(sub==='reason'){if(!t||t.status!=='open')return reply(m,'Not a ticket','Use this inside an open ticket.');if(t.ownerId!==m.author.id&&!await canModerate(m,g))return true;const r=a.slice(1).join(' ').trim();if(!r)return reply(m,'Usage',`${p}ticket reason <reason>`);t.reason=r.slice(0,500);saveDB();return reply(m,'Ticket reason updated',t.reason);}
  if(sub==='reopen'){if(!t||t.status!=='closed')return reply(m,'Not closed','This is not a closed ticket.');if(t.ownerId!==m.author.id&&!await canModerate(m,g))return true;t.status='open';t.reopenedAt=now();saveDB();await m.channel.permissionOverwrites.edit(t.ownerId,{type:1,allow:['ViewChannel','SendMessages','ReadMessageHistory']}).catch(()=>{});await m.channel.edit({name:m.channel.name.replace(/^closed-/,'')}).catch(()=>{});return reply(m,'Ticket reopened','This ticket is open again.');}
  if(sub==='logs'){if(!await canModerate(m,g))return true;const id=channel(a[1]);if(!id)return reply(m,'Usage',`${p}ticket logs <channel ID>`);g.settings.ticketLogChannelId=id;saveDB();return reply(m,'Ticket logs configured',`Summaries will be sent to <#${id}>.`);}
  if(sub==='transcript'){
   if(!await canModerate(m,g))return true;if(!t)return reply(m,'Not a ticket','This channel is not a ticket.');
   const dest=g.settings.ticketLogChannelId||g.settings.channels.modLog;if(!dest)return reply(m,'No log channel',`${p}ticket logs <channel ID>`);
   const out=await client.channels.fetch(dest).catch(()=>null);if(!out)return reply(m,'Cannot access log channel','Check the configured channel and bot permissions.');
   const lines=(t.transcript||[]).map(x=>`[${new Date(x.at).toISOString()}] ${x.username} (${x.userId}): ${x.content}`);
   const header=`Ticket transcript — ${t.channelId}\nOwner: ${t.ownerId} | Status: ${t.status} | Reason: ${t.reason||'Not supplied'}\nMessages captured: ${lines.length} (capture began when this upgrade was installed).`;
   const chunks=[];let current=header;for(const line of lines){const next=`\n${line}`;if(current.length+next.length>3800){chunks.push(current);current=line;}else current+=next;}if(current)chunks.push(current);
   for(let i=0;i<chunks.length;i++)await out.send(embed(`Ticket transcript (${i+1}/${chunks.length})`,chunks[i]));
   return reply(m,'Transcript exported',`Sent ${lines.length} captured message(s) to <#${dest}>.`);
  }
  if(sub==='delete'){if(!await canModerate(m,g))return true;if(!t)return reply(m,'Not a ticket','This channel is not a ticket.');await reply(m,'Deleting ticket','Staff requested channel deletion.');await m.channel.delete('Ticket deleted by staff').catch(e=>console.error('[NEXUS] Ticket deletion:',e.message));return true;}
  return false;
 }
 if(cmd==='bank'){
  const u=getUser(g,m.author.id,m.author.username),bal=g.bank[m.author.id]||0,sub=(a[0]||'balance').toLowerCase();
  if(sub==='balance')return reply(m,'Bank',`Cash: **${u.coins}**\nBank: **${bal}**\nTotal: **${u.coins+bal}**`);
  if(['deposit','withdraw'].includes(sub)){const n=a[1]==='all'?(sub==='deposit'?u.coins:bal):Math.floor(Number(a[1]));if(!Number.isSafeInteger(n)||n<1)return reply(m,'Usage',`${p}bank ${sub} <amount|all>`);if(sub==='deposit'){if(n>u.coins)return reply(m,'Insufficient cash','You do not have enough cash.');u.coins-=n;g.bank[m.author.id]=bal+n;}else{if(n>bal)return reply(m,'Insufficient funds','You do not have enough in your bank.');g.bank[m.author.id]=bal-n;u.coins+=n;}saveDB();return reply(m,'Bank updated',`${n} coins ${sub==='deposit'?'deposited':'withdrawn'}.`);}
  if(sub==='transfer'){const target=mention(a[1]),n=Math.floor(Number(a[2]));if(!target||target===m.author.id||!Number.isSafeInteger(n)||n<1||n>bal)return reply(m,'Usage',`${p}bank transfer @user <amount>`);g.bank[target]=(g.bank[target]||0)+n;g.bank[m.author.id]=bal-n;saveDB();return reply(m,'Transfer complete',`Transferred ${n} bank coins to <@${target}>.`);}
  return reply(m,'Bank commands',`${p}bank balance\n${p}bank deposit <amount|all>\n${p}bank withdraw <amount|all>\n${p}bank transfer @user <amount>`);
 }
 if(cmd==='giveaway'&&(a[0]||'').toLowerCase()==='create'){
  if(!await canModerate(m,g))return true;const [dur,...pr]=a.slice(1).join(' ').split('|'),ms=duration(dur?.trim()),prize=pr.join('|').trim();if(!ms||!prize)return reply(m,'Usage',`${p}giveaway create 1h | Prize\nDurations: 30s, 10m, 2h, 1d`);const key=id();g.giveaways[key]={prize,hostId:m.author.id,channelId:m.channelId,entrants:[],status:'open',createdAt:now(),endsAt:now()+ms,winners:[]};saveDB();return reply(m,'Timed giveaway created',`**${prize}**\nID: \`${key}\`\nEnds <t:${Math.floor(g.giveaways[key].endsAt/1000)}:R>\nEnter: \`${p}giveaway enter ${key}\``);
 }
 if(cmd==='event'&&(a[0]||'').toLowerCase()==='create'){
  if(!await canModerate(m,g))return true;const [when,title,...desc]=a.slice(1).join(' ').split('|'),at=Date.parse((when||'').trim());if(!Number.isFinite(at)||at<=now()||!title?.trim())return reply(m,'Usage',`${p}event create 2026-12-31T19:00:00Z | Title | Details`);const key=id();g.events[key]={title:title.trim(),description:desc.join('|').trim(),startsAt:at,reminded:false,hostId:m.author.id,attendees:[],status:'scheduled',createdAt:now(),channelId:m.channelId};saveDB();return reply(m,'Event scheduled',`**${title.trim()}**\nStarts <t:${Math.floor(at/1000)}:F> (<t:${Math.floor(at/1000)}:R>)\nID: \`${key}\``);
 }
 if(cmd==='event'&&(a[0]||'').toLowerCase()==='reminders'){if(!await canModerate(m,g))return true;const n=Number(a[1]);if(!Number.isInteger(n)||n<5||n>1440)return reply(m,'Usage',`${p}event reminders <5-1440 minutes>`);g.settings.eventReminderMinutes=n;saveDB();return reply(m,'Reminder timing updated',`Events will be announced ${n} minutes beforehand.`);}
 if(cmd==='starboard'&&(a[0]||'').toLowerCase()==='threshold'){if(!await canModerate(m,g))return true;const n=Number(a[1]);if(!Number.isInteger(n)||n<1||n>50)return reply(m,'Usage',`${p}starboard threshold <1-50>`);g.settings.starboardThreshold=n;saveDB();return reply(m,'Starboard threshold updated',`${n} reactions are now required.`);}
 if(cmd==='custom'&&(a[0]||'').toLowerCase()==='edit'){if(!await canModerate(m,g))return true;const [name,...parts]=a.slice(1).join(' ').split('|'),key=(name||'').trim().toLowerCase(),response=parts.join('|').trim();if(!g.customCommands?.[key]||!response)return reply(m,'Usage',`${p}custom edit name | response`);g.customCommands[key].response=response.slice(0,1800);saveDB();return reply(m,'Custom command updated',`\`${p}${key}\` updated.`);}
 if(cmd==='moderationlog'){if(!await canModerate(m,g))return true;const sub=(a[0]||'').toLowerCase(),uid=mention(a[1]);if(sub==='note'){const note=a.slice(2).join(' ').trim();if(!uid||!note)return reply(m,'Usage',`${p}moderationlog note @user <note>`);(g.moderationNotes[uid]||=[]).push({by:m.author.id,note:note.slice(0,1000),at:now()});saveDB();return reply(m,'Staff note saved',`Saved a staff-only note for <@${uid}>.`);}if(sub==='notes'){if(!uid)return reply(m,'Usage',`${p}moderationlog notes @user`);const list=g.moderationNotes[uid]||[];return reply(m,'Staff notes',list.length?list.slice(-10).map(x=>`• <t:${Math.floor(x.at/1000)}:d> <@${x.by}>: ${x.note}`).join('\n'):'No notes recorded.');}if(sub==='clear'){if(!uid)return reply(m,'Usage',`${p}moderationlog clear @user`);delete g.moderationNotes[uid];saveDB();return reply(m,'Notes cleared',`Removed notes for <@${uid}>.`);}return reply(m,'Moderation log',`${p}moderationlog note @user <note>\n${p}moderationlog notes @user\n${p}moderationlog clear @user`);}
 if(cmd==='xpboost'){if(!await canModerate(m,g))return true;const uid=mention(a[0]),mult=Number(a[1]),hours=Number(a[2]||24);if(!uid||![2,3,4,5].includes(mult)||!Number.isFinite(hours)||hours<1||hours>168)return reply(m,'Usage',`${p}xpboost @user <2|3|4|5> [hours]`);g.xpBoosts[uid]={multiplier:mult,expiresAt:now()+hours*36e5};saveDB();return reply(m,'XP boost granted',`<@${uid}> has ${mult}× XP for ${hours} hours.`);}
 if(cmd==='achievementadmin'){if(!await canModerate(m,g))return true;const uid=mention(a[0]),name=a.slice(1).join(' ').trim();if(!uid||!name)return reply(m,'Usage',`${p}achievementadmin @user <achievement>`);const u=getUser(g,uid,uid);u.achievements||=[];if(!u.achievements.includes(name))u.achievements.push(name);saveDB();return reply(m,'Achievement awarded',`Awarded **${name}** to <@${uid}>.`);}
 return false;
}

export async function handleV4Reaction(client,payload){
 const gid=payload.guildId||payload.guild_id||payload.channel?.guildId,chId=payload.channelId||payload.channel_id,msgId=payload.messageId||payload.message_id;if(!gid||!chId||!msgId)return;
 const g=getGuild(gid);ensure(g);const destId=g.settings.channels.starboard;if(!destId||chId===destId)return;
 const threshold=Number(g.settings.starboardThreshold||3);if(Object.values(g.starboard).some(x=>x.messageId===msgId))return;
 const ch=await client.channels.fetch(chId).catch(()=>null),msg=await ch?.messages.fetch(msgId).catch(()=>null);if(!msg||msg.author?.bot)return;
 const aggregate=[...(msg.reactions?.cache?.values?.()||[])].reduce((sum,reaction)=>sum+Number(reaction.count||0),0);
 const count=Math.max(aggregate,Number(payload.count??payload.reaction?.count??payload.reactionCount??0));if(count<threshold)return;
 const dest=await client.channels.fetch(destId).catch(()=>null);if(!dest)return;const post=await dest.send({embeds:[{title:'⭐ NEXUS Starboard',description:String(msg.content||'(No text content)').slice(0,3500),color:BRAND,footer:{text:`${count} reactions • ${msg.author?.username||'Unknown'}`}}]});g.starboard[post.id]={messageId:msgId,channelId:chId,postedMessageId:post.id,postedAt:now(),reactionCount:count};saveDB();
}

export async function processV4Timers(client){
 const db=getDB(),at=now();for(const gid of Object.keys(db.guilds||{})){const g=getGuild(gid);ensure(g);let dirty=false;
  for(const ga of Object.values(g.giveaways)){if(ga.status!=='open'||!ga.endsAt||ga.endsAt>at||ga.autoEndedAt)continue;ga.autoEndedAt=at;ga.status='ended';ga.endedAt=at;ga.winners||=[];const winner=ga.entrants?.length?ga.entrants[Math.floor(Math.random()*ga.entrants.length)]:null;if(winner)ga.winners.push(winner);const ch=await client.channels.fetch(ga.channelId).catch(()=>null);if(ch)await ch.send(embed('🎉 Giveaway ended',winner?`**${ga.prize}**\nWinner: <@${winner}>`:`**${ga.prize}**\nNo valid entries.`)).catch(()=>{});dirty=true;}
  for(const ev of Object.values(g.events)){if(ev.status!=='scheduled'||!ev.startsAt)continue;if(!ev.reminded&&ev.startsAt>at&&ev.startsAt-at<=Number(g.settings.eventReminderMinutes||30)*60000){ev.reminded=true;const ch=await client.channels.fetch(ev.channelId||g.settings.channels.announcements).catch(()=>null);if(ch)await ch.send(embed('⏰ Event reminder',`**${ev.title}** starts <t:${Math.floor(ev.startsAt/1000)}:R>. ${ev.description||''}`)).catch(()=>{});dirty=true;}if(ev.startsAt<=at){ev.status='completed';ev.completedAt=at;dirty=true;}}
  if(dirty)saveDB();
 }
}
