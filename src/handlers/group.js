import { Markup } from 'telegraf';
import { upsertUser, getOrCreateTour } from '../db/index.js';

export function registerGroupHandlers(bot) {
  bot.on('new_chat_members', async (ctx) => {
    const me = await ctx.telegram.getMe();
    const botJoined = ctx.message.new_chat_members.some((m) => m.id === me.id);
    if (!botJoined) return;

    const organizer = ctx.message.from;
    const chatId = ctx.chat.id;

    await upsertUser(organizer);
    await getOrCreateTour(chatId, organizer.id);

    const name = organizer.first_name || organizer.username || 'Организатор';
    const deepLink = `https://t.me/${me.username}?start=setup_${chatId}`;

    await ctx.reply(
      `Привет, команда! 👋\n` +
        `Я CrewMate — помогаю координировать логистику: маршруты, совместные трансферы, дни до и после поездки.\n\n` +
        `${name}, чтобы настроить поход — жми кнопку 👇 (продолжим в ЛС).\n\n` +
        `💡 Дайте мне права админа с возможностью «Pin messages» — тогда смогу закрепить инструкцию для крю наверху чата.`,
      Markup.inlineKeyboard([Markup.button.url('Настроить поход', deepLink)]),
    );
  });
}
