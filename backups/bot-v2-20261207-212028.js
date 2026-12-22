import 'dotenv/config';
import { Client, Events, EmbedBuilder } from '@fluxerjs/core';
import {
    existsSync,
    mkdirSync,
    readFileSync,
    writeFileSync,
    renameSync
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const instance = process.env.FLUXER_INSTANCE_URL;
const token = process.env.FLUXER_BOT_TOKEN;

if (!instance || !token || token === 'PUT_YOUR_BOT_TOKEN_HERE') {
    throw new Error('Configure your instance URL and bot token in .env');
}

const VERSION = '2.0.0';
const PREFIX = 'n!';
const BRAND = '#7C5CFC';
const STARTED_AT = Date.now();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'nexus-data.json');

mkdirSync(DATA_DIR, { recursive: true });

const defaultData = {
    users: {},
    warnings: {},
    daily: {},
    work: {}
};

let db = defaultData;

if (existsSync(DB_FILE)) {
    try {
        db = {
            ...defaultData,
            ...JSON.parse(readFileSync(DB_FILE, 'utf8'))
        };
    } catch {
        console.error('Database could not be loaded. Check data/nexus-data.json');
        process.exit(1);
    }
}

function saveDB() {
    const temporaryFile = `${DB_FILE}.tmp`;
    writeFileSync(temporaryFile, JSON.stringify(db, null, 2));
    renameSync(temporaryFile, DB_FILE);
}

function getUser(id, username = null) {
    if (!db.users[id]) {
        db.users[id] = {
            username: username || id,
            coins: 100,
            xp: 0,
            lastXP: 0
        };
    }

    if (username) {
        db.users[id].username = username;
    }

    return db.users[id];
}

function embed(title, description, color = BRAND) {
    return new EmbedBuilder()
        .setColor(color)
        .setAuthor({ name: 'NEXUS • Community Bot' })
        .setTitle(title)
        .setDescription(description)
        .setFooter({ text: `NEXUS Bot v${VERSION}` })
        .setTimestamp();
}

async function respond(message, title, description, color = BRAND) {
    return message.reply({
        embeds: [embed(title, description, color)]
    });
}

function formatTime(ms) {
    const seconds = Math.floor(ms / 1000);
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);

    return [
        days ? `${days}d` : null,
        hours ? `${hours}h` : null,
        minutes ? `${minutes}m` : null,
        `${seconds % 60}s`
    ].filter(Boolean).join(' ');
}

function getMentionId(text) {
    return text?.match(/^<@!?(\d+)>$/)?.[1]
        ?? (/^\d{15,22}$/.test(text ?? '') ? text : null);
}

function isModerator(userId) {
    const allowed = (process.env.MODERATOR_IDS ?? '')
        .split(',')
        .map(id => id.trim())
        .filter(Boolean);

    return allowed.includes(userId);
}

function getLevel(xp) {
    return Math.floor(Math.sqrt(xp / 100));
}

const cooldowns = new Map();
const guessGames = new Map();

const client = await Client.fromDiscovery(instance);

client.on(Events.Ready, () => {
    console.log('================================');
    console.log('        NEXUS BOT ONLINE');
    console.log('================================');
    console.log(`Version: ${VERSION}`);
    console.log(`Instance: ${instance}`);
    console.log(`Prefix: ${PREFIX}`);
    console.log('Database: Connected');
});

client.on(Events.Error, error => {
    console.error('[NEXUS BOT]', error);
});

client.on(Events.MessageCreate, async message => {
    try {
        if (message.author.bot) return;

        const content = message.content.trim();
        const userId = message.author.id;
        const user = getUser(userId, message.author.username);

        // Award XP once per minute.
        if (Date.now() - user.lastXP >= 60000 && content.length > 0) {
            const oldLevel = getLevel(user.xp);
            user.xp += Math.floor(Math.random() * 11) + 10;
            user.lastXP = Date.now();

            const newLevel = getLevel(user.xp);

            if (newLevel > oldLevel) {
                await respond(
                    message,
                    '🎉 Level Up!',
                    `Congratulations! You've reached **Level ${newLevel}**.`
                );
            }

            saveDB();
        }

        if (!content.toLowerCase().startsWith(PREFIX)) return;

        const parts = content.slice(PREFIX.length).trim().split(/\s+/);
        const command = (parts.shift() ?? '').toLowerCase();
        const args = parts;

        if (!command) return;

        // General command cooldown.
        const cooldownKey = `${userId}:${command}`;
        const lastUsed = cooldowns.get(cooldownKey) ?? 0;

        if (Date.now() - lastUsed < 1500) return;
        cooldowns.set(cooldownKey, Date.now());

        switch (command) {
            // GENERAL
            case 'help': {
                const e = embed(
                    'NEXUS Bot • Command Centre',
                    'Your all-in-one NEXUS community assistant.'
                );

                e.addFields(
                    {
                        name: '🛡️ Moderation',
                        value:
                            '`n!warn @user reason`\n' +
                            '`n!warnings @user`\n' +
                            '`n!clearwarnings @user`',
                        inline: false
                    },
                    {
                        name: '🎮 Games',
                        value:
                            '`n!coinflip`\n' +
                            '`n!dice [sides]`\n' +
                            '`n!rps rock/paper/scissors`\n' +
                            '`n!guess start`\n' +
                            '`n!guess [number]`\n' +
                            '`n!trivia`',
                        inline: false
                    },
                    {
                        name: '💰 Economy',
                        value:
                            '`n!balance`\n' +
                            '`n!daily`\n' +
                            '`n!work`\n' +
                            '`n!pay @user amount`\n' +
                            '`n!leaderboard`',
                        inline: false
                    },
                    {
                        name: '⭐ Progression',
                        value:
                            '`n!rank`\n' +
                            '`n!profile`',
                        inline: false
                    },
                    {
                        name: '⚙️ Information',
                        value:
                            '`n!ping`\n' +
                            '`n!uptime`\n' +
                            '`n!about`\n' +
                            '`n!server`\n' +
                            '`n!id`',
                        inline: false
                    }
                );

                await message.reply({ embeds: [e] });
                break;
            }

            case 'ping':
                await respond(message, '🏓 Pong!', 'NEXUS Bot is online and responding.');
                break;

            case 'uptime':
                await respond(
                    message,
                    '⏱️ Bot Uptime',
                    `**Running for:** ${formatTime(Date.now() - STARTED_AT)}`
                );
                break;

            case 'about':
                await respond(
                    message,
                    'About NEXUS Bot',
                    `**Version:** ${VERSION}\n**Platform:** NEXUS\n**Prefix:** ${PREFIX}\n**Database:** Persistent JSON storage\n\nBuilt for the NEXUS community.`
                );
                break;

            case 'server':
                await respond(
                    message,
                    'NEXUS Community',
                    'Welcome to NEXUS!\n\nA community built around communication, creativity and connection.'
                );
                break;

            case 'id':
                await respond(message, 'Your User ID', `\`${userId}\``);
                break;

            // MODERATION
            case 'warn': {
                if (!isModerator(userId)) {
                    await respond(message, 'Permission denied', 'You are not configured as a NEXUS moderator.', '#E05252');
                    break;
                }

                const targetId = getMentionId(args[0]);
                const reason = args.slice(1).join(' ') || 'No reason provided';

                if (!targetId) {
                    await respond(message, 'Invalid usage', 'Usage: `n!warn @user reason`');
                    break;
                }

                if (targetId === userId) {
                    await respond(message, 'Invalid target', 'You cannot warn yourself.');
                    break;
                }

                db.warnings[targetId] ??= [];
                db.warnings[targetId].push({
                    reason,
                    moderator: userId,
                    timestamp: Date.now()
                });

                saveDB();

                await respond(
                    message,
                    '⚠️ Warning recorded',
                    `**Member ID:** \`${targetId}\`\n**Reason:** ${reason}\n**Total warnings:** ${db.warnings[targetId].length}`,
                    '#E5A93D'
                );
                break;
            }

            case 'warnings': {
                if (!isModerator(userId)) {
                    await respond(message, 'Permission denied', 'Moderator access is required.', '#E05252');
                    break;
                }

                const targetId = getMentionId(args[0]);

                if (!targetId) {
                    await respond(message, 'Invalid usage', 'Usage: `n!warnings @user`');
                    break;
                }

                const records = db.warnings[targetId] ?? [];

                const description = records.length
                    ? records.slice(-10).map((w, i) =>
                        `**${i + 1}.** ${w.reason}\n<text:${new Date(w.timestamp).toLocaleString()}>`
                    ).join('\n\n')
                    : 'This member has no recorded warnings.';

                await respond(message, `Warnings • ${targetId}`, description);
                break;
            }

            case 'clearwarnings': {
                if (!isModerator(userId)) {
                    await respond(message, 'Permission denied', 'Moderator access is required.', '#E05252');
                    break;
                }

                const targetId = getMentionId(args[0]);

                if (!targetId) {
                    await respond(message, 'Invalid usage', 'Usage: `n!clearwarnings @user`');
                    break;
                }

                const count = (db.warnings[targetId] ?? []).length;
                delete db.warnings[targetId];
                saveDB();

                await respond(message, 'Warnings cleared', `Removed **${count}** warning records for \`${targetId}\`.`);
                break;
            }

            // GAMES
            case 'coinflip': {
                const result = Math.random() < 0.5 ? 'Heads' : 'Tails';
                await respond(message, '🪙 Coin Flip', `The coin landed on **${result}**!`);
                break;
            }

            case 'dice': {
                const sides = Math.min(100, Math.max(2, Number(args[0]) || 6));
                const result = Math.floor(Math.random() * sides) + 1;

                await respond(message, '🎲 Dice Roll', `You rolled **${result}** on a ${sides}-sided die.`);
                break;
            }

            case 'rps': {
                const choices = ['rock', 'paper', 'scissors'];
                const player = args[0]?.toLowerCase();

                if (!choices.includes(player)) {
                    await respond(message, 'Rock Paper Scissors', 'Usage: `n!rps rock`, `n!rps paper` or `n!rps scissors`.');
                    break;
                }

                const botChoice = choices[Math.floor(Math.random() * 3)];
                const win = {
                    rock: 'scissors',
                    paper: 'rock',
                    scissors: 'paper'
                };

                const result = player === botChoice
                    ? "It is a draw!"
                    : win[player] === botChoice
                        ? 'You win! 🎉'
                        : 'I win! 😎';

                await respond(
                    message,
                    '✂️ Rock Paper Scissors',
                    `**You:** ${player}\n**NEXUS Bot:** ${botChoice}\n\n${result}`
                );
                break;
            }

            case 'guess': {
                if (args[0] === 'start') {
                    const number = Math.floor(Math.random() * 20) + 1;
                    guessGames.set(userId, number);

                    await respond(message, '🔢 Number Guessing', 'I have chosen a number between **1 and 20**. Try `n!guess 10`!');
                    break;
                }

                const answer = guessGames.get(userId);
                const guess = Number(args[0]);

                if (!answer) {
                    await respond(message, 'No active game', 'Start one with `n!guess start`.');
                    break;
                }

                if (!Number.isInteger(guess) || guess < 1 || guess > 20) {
                    await respond(message, 'Invalid guess', 'Choose a whole number between 1 and 20.');
                    break;
                }

                if (guess === answer) {
                    guessGames.delete(userId);
                    user.coins += 25;
                    saveDB();

                    await respond(message, '🎉 Correct!', 'You guessed the number and earned **25 coins**!');
                } else {
                    await respond(message, 'Not quite!', guess < answer ? 'Try a higher number.' : 'Try a lower number.');
                }
                break;
            }

            case 'trivia': {
                const questions = [
                    { q: 'What is the largest planet in our solar system?', a: 'jupiter' },
                    { q: 'How many sides does a hexagon have?', a: '6' },
                    { q: 'What is the capital of Japan?', a: 'tokyo' },
                    { q: 'Which element has the chemical symbol O?', a: 'oxygen' },
                    { q: 'How many colours are in a traditional rainbow?', a: '7' }
                ];

                const question = questions[Math.floor(Math.random() * questions.length)];
                const answer = question.a;

                triviaGames.set(userId, answer);

                await respond(message, '🧠 NEXUS Trivia', `${question.q}\n\nAnswer using \`n!answer your-answer\`.`);
                break;
            }

            case 'answer': {
                const answer = triviaGames.get(userId);

                if (!answer) {
                    await respond(message, 'No active trivia', 'Start a round with `n!trivia`.');
                    break;
                }

                if (args.join(' ').toLowerCase() === answer) {
                    triviaGames.delete(userId);
                    user.coins += 20;
                    saveDB();

                    await respond(message, '✅ Correct answer!', 'You have earned **20 coins**!');
                } else {
                    await respond(message, '❌ Not quite!', 'Try again!');
                }
                break;
            }

            // ECONOMY
            case 'balance':
            case 'bal':
                await respond(
                    message,
                    '💰 Wallet',
                    `**Balance:** ${user.coins.toLocaleString()} NEXUS Coins`
                );
                break;

            case 'daily': {
                const now = Date.now();
                const previous = db.daily[userId] ?? 0;
                const cooldown = 86400000;

                if (now - previous < cooldown) {
                    await respond(message, 'Daily reward already claimed', `Come back in **${formatTime(cooldown - (now - previous))}**.`);
                    break;
                }

                const reward = 100 + Math.floor(Math.random() * 101);
                user.coins += reward;
                db.daily[userId] = now;
                saveDB();

                await respond(message, '🎁 Daily Reward', `You received **${reward} NEXUS Coins**!`);
                break;
            }

            case 'work': {
                const now = Date.now();
                const previous = db.work[userId] ?? 0;
                const cooldown = 60000;

                if (now - previous < cooldown) {
                    await respond(message, 'Take a break!', `You can work again in **${formatTime(cooldown - (now - previous))}**.`);
                    break;
                }

                const reward = 20 + Math.floor(Math.random() * 61);
                user.coins += reward;
                db.work[userId] = now;
                saveDB();

                await respond(message, '💼 Work completed', `You earned **${reward} NEXUS Coins**!`);
                break;
            }

            case 'pay': {
                const targetId = getMentionId(args[0]);
                const amount = Number(args[1]);

                if (!targetId || !Number.isSafeInteger(amount) || amount <= 0) {
                    await respond(message, 'Invalid usage', 'Usage: `n!pay @user amount`');
                    break;
                }

                if (targetId === userId || user.coins < amount) {
                    await respond(message, 'Transfer failed', 'Check the recipient and your available balance.');
                    break;
                }

                const recipient = getUser(targetId);
                user.coins -= amount;
                recipient.coins += amount;
                saveDB();

                await respond(message, '💸 Transfer complete', `Transferred **${amount.toLocaleString()} coins** to \`${targetId}\`.`);
                break;
            }

            case 'leaderboard': {
                const top = Object.entries(db.users)
                    .sort((a, b) => b[1].coins - a[1].coins)
                    .slice(0, 10);

                const description = top.length
                    ? top.map(([id, data], i) =>
                        `**${i + 1}.** \`${data.username || id}\` — ${data.coins.toLocaleString()} coins`
                    ).join('\n')
                    : 'No players yet.';

                await respond(message, '🏆 NEXUS Rich List', description);
                break;
            }

            // LEVELS AND PROFILE
            case 'rank':
            case 'profile': {
                const level = getLevel(user.xp);
                const nextLevelXP = (level + 1) ** 2 * 100;
                const currentLevelXP = level ** 2 * 100;
                const progress = user.xp - currentLevelXP;
                const required = nextLevelXP - currentLevelXP;

                await respond(
                    message,
                    '⭐ NEXUS Member Profile',
                    `**User ID:** \`${userId}\`\n` +
                    `**Level:** ${level}\n` +
                    `**XP:** ${user.xp.toLocaleString()}\n` +
                    `**Progress:** ${progress}/${required} XP\n` +
                    `**Coins:** ${user.coins.toLocaleString()}`
                );
                break;
            }

            default:
                await respond(message, 'Unknown command', `I do not recognise \`${PREFIX}${command}\`. Use \`${PREFIX}help\` to see available commands.`);
        }
    } catch (error) {
        console.error('[COMMAND ERROR]', error);
        try {
            await message.reply('Something went wrong while running that command.');
        } catch (replyError) {
            console.error('[REPLY ERROR]', replyError);
        }
    }
});

const triviaGames = new Map();

await client.login(token);
