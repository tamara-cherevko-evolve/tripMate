import { upsertUser, getTourByChatId, addTourMember } from '../db/index.js';
import { awaitingRoute } from './dm.js';

export function registerCommandHandlers(bot) {
  bot.command('myroute', async (ctx) => {
    if (ctx.chat.type === 'private') {
      return ctx.reply(
        'Команду /myroute пишут в групповом чате похода. ' +
          'Или нажми кнопку «Поделиться маршрутом» в закреплённом сообщении группы.',
      );
    }

    const tour = await getTourByChatId(ctx.chat.id);
    if (!tour) {
      return ctx.reply('Этот чат пока не настроен как поход. Организатор должен сделать /setup.');
    }
    if (!tour.startDate) {
      return ctx.reply('Организатор ещё не завершил настройку похода.');
    }

    await upsertUser(ctx.from);
    await addTourMember(tour.id, ctx.from.id);

    const name = ctx.from.first_name || ctx.from.username || 'участник';

    try {
      await ctx.telegram.sendMessage(
        ctx.from.id,
        `Расскажи свой маршрут свободным текстом — откуда едешь/летишь, даты прилёта и вылета, есть ли дни до/после похода.\n\n` +
          `Пример:\n«Лечу 12 июня из Кракова, прилёт вечером, обратный 22 июня, остаюсь на день после».`,
      );
      awaitingRoute.set(ctx.from.id, ctx.chat.id);
      await ctx.reply(`${name} — написал тебе в ЛС 📨`);
    } catch (err) {
      const me = await ctx.telegram.getMe();
      const deepLink = `https://t.me/${me.username}?start=share_${ctx.chat.id}`;
      await ctx.reply(
        `${name}, не смог написать в ЛС — открой мне личку по ссылке и жми Start: ${deepLink}`,
      );
    }
  });

  bot.command('map', async (ctx) => {
    await ctx.reply('map: не реализовано, будет на следующих этапах');
  });

  bot.command('crewlist', async (ctx) => {
    await ctx.reply('crewlist: не реализовано, будет на следующих этапах');
  });

  bot.command('help', async (ctx) => {
    await ctx.reply(
      'CrewMate помогает крю скоординировать логистику поездки.\n\n' +
        'Команды:\n' +
        '/myroute — поделиться своим маршрутом\n' +
        '/map — посмотреть маршруты всего крю\n' +
        '/crewlist — список крю (для организатора)',
    );
  });
}
