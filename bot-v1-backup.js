import 'dotenv/config';
import { Client, Events } from '@fluxerjs/core';

const instance = process.env.FLUXER_INSTANCE_URL;
const token = process.env.FLUXER_BOT_TOKEN;

if (!instance || !token || token === 'PUT_YOUR_BOT_TOKEN_HERE') {
    throw new Error('Configure your instance URL and bot token in .env');
}

const client = await Client.fromDiscovery(instance);

client.on(Events.Ready, () => {
    console.log('==============================');
    console.log('       NEXUS BOT ONLINE');
    console.log('==============================');
    console.log(`Connected to: ${instance}`);
});

client.on(Events.Error, (error) => {
    console.error('NEXUS connection error:', error);
});

client.on(Events.MessageCreate, async (message) => {
    if (message.author.bot) return;

    const [command] = message.content.trim().split(/\s+/);

    if (!command?.startsWith('!')) return;

    switch (command.toLowerCase()) {
        case '!ping':
            await message.reply('Pong! 🏓');
            break;

        case '!help':
            await message.reply(
                '**NEXUS BOT COMMANDS**\n\n' +
                '`!ping` — Check bot status\n' +
                '`!help` — Show commands\n' +
                '`!about` — About NEXUS Bot\n' +
                '`!server` — Community information'
            );
            break;

        case '!about':
            await message.reply(
                '**NEXUS BOT**\n' +
                'A custom bot built for the NEXUS community.\n' +
                'Version: 1.0.0'
            );
            break;

        case '!server':
            await message.reply(
                '**NEXUS COMMUNITY**\n' +
                'Welcome to our community!'
            );
            break;
    }
});

await client.login(token);
