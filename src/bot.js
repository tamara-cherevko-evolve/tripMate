import 'dotenv/config';
import { Telegraf } from 'telegraf';

import { registerGroupHandlers } from './handlers/group.js';
import { registerDmHandlers } from './handlers/dm.js';
import { registerCommandHandlers } from './handlers/commands.js';
import { registerJokeHandlers } from './handlers/joke.js';

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  throw new Error('TELEGRAM_BOT_TOKEN is not set');
}

const bot = new Telegraf(token);

// Order matters: command handlers must register before the text catchall in dm.js
registerGroupHandlers(bot);
registerCommandHandlers(bot);
registerJokeHandlers(bot);
registerDmHandlers(bot);

bot.catch((err, ctx) => {
  console.error(`[bot error] update ${ctx.update.update_id}:`, err);
});

try {
  const me = await bot.telegram.getMe();
  console.log(`CrewMate running as @${me.username}`);
  await bot.telegram.setMyCommands([
    { command: 'myroute', description: 'Поделиться своим маршрутом' },
    { command: 'map', description: 'Посмотреть маршруты всего крю' },
    { command: 'crewlist', description: 'Список крю (для организатора)' },
    { command: 'joke', description: 'Получить шутку (sales/coding)' },
    { command: 'help', description: 'Помощь' },
  ]);
} catch (err) {
  console.error('Failed to authenticate with Telegram:', err);
  process.exit(1);
}

bot.launch();

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
