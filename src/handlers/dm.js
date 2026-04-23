import { message } from 'telegraf/filters';
import {
  upsertUser,
  getUser,
  getTourByChatId,
  updateTour,
  findLatestTourForOrganizer,
  addTourMember,
  saveRoute,
  recordMatch,
} from '../db/index.js';
import { parseRoute } from '../services/parser.js';
import { findMatches } from '../services/matcher.js';

// In-memory flow state: userId -> tourChatId while user is sharing a route.
// Lost on bot restart — user just clicks the button again.
export const awaitingRoute = new Map();

export function registerDmHandlers(bot) {
  bot.start(async (ctx) => {
    if (ctx.chat.type !== 'private') return;
    await upsertUser(ctx.from);

    const payload = ctx.startPayload;

    if (payload?.startsWith('setup_')) {
      return handleSetupStart(ctx, Number(payload.slice('setup_'.length)));
    }
    if (payload?.startsWith('share_')) {
      return handleShareStart(ctx, Number(payload.slice('share_'.length)));
    }

    await ctx.reply('Привет! Я CrewMate. Добавь меня в группу поездки, чтобы начать.');
  });

  bot.command('setup', async (ctx) => {
    if (ctx.chat.type !== 'private') return;

    const argsText = ctx.message.text.replace(/^\/setup(?:@\S+)?\s*/, '');
    const parts = argsText.split(',').map((s) => s.trim());

    const formatHint =
      'Формат: /setup YYYY-MM-DD, Старт, YYYY-MM-DD, Финиш\n' +
      'Пример: /setup 2026-06-15, Котор, 2026-06-22, Будва';

    const dateRe = /^\d{4}-\d{2}-\d{2}$/;
    if (
      parts.length !== 4 ||
      !dateRe.test(parts[0]) ||
      !dateRe.test(parts[2]) ||
      !parts[1] ||
      !parts[3]
    ) {
      return ctx.reply(formatHint);
    }

    const [startDate, startLocation, endDate, endLocation] = parts;

    if (endDate < startDate) {
      return ctx.reply('Дата финиша должна быть после или равна дате старта.');
    }

    const tour = await findLatestTourForOrganizer(ctx.from.id);
    if (!tour) {
      return ctx.reply('Не нашёл поход для настройки. Сначала добавь меня в группу.');
    }

    await updateTour(tour.chatId, { startLocation, startDate, endLocation, endDate });

    const summary = `${startLocation} → ${endLocation}\n${startDate} — ${endDate}`;

    await ctx.reply(`✅ Готово. Поход:\n${summary}`);

    await postAndPinHub(ctx, tour.chatId, summary);
  });

  // Free-text capture for the route-share flow. Registered last so
  // command handlers (above and in commands.js) take precedence.
  bot.on(message('text'), async (ctx, next) => {
    if (ctx.chat.type !== 'private') return next();
    if (ctx.message.text.startsWith('/')) return next();

    const tourChatId = awaitingRoute.get(ctx.from.id);
    if (!tourChatId) return next();

    const tour = await getTourByChatId(tourChatId);
    if (!tour) {
      awaitingRoute.delete(ctx.from.id);
      return ctx.reply('Поход не найден, попробуй заново через /myroute в группе.');
    }

    await ctx.sendChatAction('typing');

    let parsed;
    try {
      parsed = await parseRoute(ctx.message.text, {
        startLocation: tour.startLocation,
        startDate: tour.startDate,
        endLocation: tour.endLocation,
        endDate: tour.endDate,
      });
    } catch (err) {
      console.error('parseRoute failed:', err);
      await saveRoute(tour.id, ctx.from.id, { rawText: ctx.message.text });
      awaitingRoute.delete(ctx.from.id);
      return ctx.reply(
        'Записал как есть, но распарсить в структуру не смог (видимо, проблема с AI). Позже уточним через /myroute.',
      );
    }

    const extraDaysBefore = daysBetween(parsed.arrivalDate, tour.startDate);
    const extraDaysAfter = daysBetween(tour.endDate, parsed.departureDate);

    await saveRoute(tour.id, ctx.from.id, {
      rawText: ctx.message.text,
      originCity: parsed.originCity,
      arrivalDate: parsed.arrivalDate,
      arrivalTimeApprox: parsed.arrivalTimeApprox,
      departureDate: parsed.departureDate,
      extraDaysBefore: Math.max(0, extraDaysBefore),
      extraDaysAfter: Math.max(0, extraDaysAfter),
      transitInfo: parsed.transitInfo,
    });

    const summary = formatSummary(parsed, extraDaysBefore, extraDaysAfter);

    const matchesButton = {
      reply_markup: {
        inline_keyboard: [
          [{ text: 'Посмотреть совпадения маршрутов', callback_data: `rematch:${tour.id}` }],
        ],
      },
    };

    if (!parsed.arrivalDate) {
      // keep awaitingRoute set so the next message is treated as a re-submission
      await ctx.reply(
        `Понял так:\n${summary}\n\n` +
          `⚠️ Не смог вытащить дату прилёта в ${tour.startLocation ?? 'место старта'}. ` +
          `Пришли одной фразой когда прилетаешь — распарсю заново.`,
        matchesButton,
      );
    } else {
      // keep awaitingRoute set so subsequent messages update the same route
      await ctx.reply(
        `Записал:\n${summary}\n\n` +
          `Если что-то не так — просто пришли уточнённое описание в этот чат, я перепишу.`,
        matchesButton,
      );
    }

    await runMatching(ctx, tour.id, ctx.from.id);
  });

  bot.action(/^rematch:(\d+)$/, async (ctx) => {
    if (ctx.chat?.type !== 'private') return;
    const tourId = Number(ctx.match[1]);
    if (!Number.isInteger(tourId) || tourId <= 0) {
      try {
        await ctx.answerCbQuery('Неверный ID похода');
      } catch (err) {
        console.error('answerCbQuery failed:', err);
      }
      return;
    }
    try {
      await ctx.answerCbQuery('Ищу совпадения…');
    } catch (err) {
      console.error('answerCbQuery failed:', err);
    }
    const { newCount } = await runMatching(ctx, tourId, ctx.from.id);
    if (newCount == 0) {
      ctx.reply('Пока новых совпадений нет. Попробуй позже — когда все поделятся маршрутами.');
    }
  });

  bot.command('matches', async (ctx) => {
    if (ctx.chat.type !== 'private') return;
    const tour = await findLatestTourForOrganizer(ctx.from.id);
    if (!tour) {
      return ctx.reply('Не нашёл поход. Сначала поделись маршрутом через кнопку в группе.');
    }
    const { newCount } = await runMatching(ctx, tour.id, ctx.from.id);
    if (newCount === 0) {
      await ctx.reply('Пока новых совпадений нет.');
    }
  });
}

async function runMatching(ctx, tourId, userId) {
  let found;
  try {
    found = await findMatches(tourId, userId);
  } catch (err) {
    console.error('findMatches failed:', err);
    return { newCount: 0 };
  }
  if (found.length === 0) return { newCount: 0 };

  const me = await getUser(userId);
  const myName = displayName(me);

  let newCount = 0;
  for (const m of found) {
    let isNew;
    try {
      isNew = await recordMatch(tourId, userId, m.otherUserId, m.reason);
    } catch (err) {
      console.error('recordMatch failed:', err);
      continue;
    }
    if (!isNew) continue;
    newCount++;

    const other = await getUser(m.otherUserId);
    const otherName = displayName(other);

    try {
      await ctx.reply(matchDmText(m, otherName));
    } catch (err) {
      console.error('Notify self failed:', err);
    }

    try {
      await ctx.telegram.sendMessage(m.otherUserId, matchDmText(m, myName));
    } catch (err) {
      // most common: other user hasn't started the bot yet — they'll see via /map
      console.error(`Notify user ${m.otherUserId} failed:`, err.message);
    }
  }

  return { newCount };
}

function displayName(user) {
  return user?.firstName || user?.username || 'участник';
}

function matchDmText(match, otherPersonName) {
  const { reason, details } = match;
  switch (reason) {
    case 'origin':
      return `🤝 ${otherPersonName} тоже выезжает из ${details.city}. Может, скоординируетесь по дороге?`;
    case 'arrival_day':
      return `✈️ ${otherPersonName} прилетает в тот же день (${details.date}). Хороший повод скинуться на трансфер.`;
    case 'departure_day':
      return `🛫 ${otherPersonName} улетает в тот же день (${details.date}). Можно добраться до аэропорта вместе.`;
    case 'extra_days_before':
      return `📅 ${otherPersonName} тоже приезжает заранее — пересечётесь до старта.`;
    case 'extra_days_after':
      return `📅 ${otherPersonName} тоже остаётся после финиша.`;
    default:
      return `Совпадение с ${otherPersonName}.`;
  }
}

function daysBetween(earlierISO, laterISO) {
  if (!earlierISO || !laterISO) return 0;
  const a = new Date(earlierISO);
  const b = new Date(laterISO);
  return Math.round((b - a) / 86400000);
}

function formatSummary(p, extraBefore, extraAfter) {
  const lines = [];
  if (p.originCity) lines.push(`• откуда: ${p.originCity}`);
  if (p.arrivalDate) {
    lines.push(
      `• прилёт: ${p.arrivalDate}${p.arrivalTimeApprox ? ` (${p.arrivalTimeApprox})` : ''}`,
    );
  }
  if (p.departureDate) lines.push(`• обратно: ${p.departureDate}`);
  if (extraBefore > 0) lines.push(`• ${extraBefore} дн. до старта`);
  if (extraAfter > 0) lines.push(`• ${extraAfter} дн. после финиша`);
  if (p.transitInfo) lines.push(`• доезд: ${p.transitInfo}`);
  return lines.length ? lines.join('\n') : '(ничего распознать не удалось)';
}

async function handleSetupStart(ctx, chatId) {
  const tour = await getTourByChatId(chatId);
  if (!tour) return ctx.reply('Не нашёл этот поход. Добавь меня обратно в группу.');
  if (tour.organizerId !== ctx.from.id) {
    return ctx.reply('Настроить поход может только тот, кто добавил меня в группу.');
  }
  return ctx.reply(
    `Окей, настраиваем поход.\n\n` +
      `Отправь команду через запятые:\n` +
      `/setup 2026-06-15, Котор, 2026-06-22, Будва\n\n` +
      `(дата старта, место старта, дата финиша, место финиша)`,
  );
}

async function handleShareStart(ctx, chatId) {
  const tour = await getTourByChatId(chatId);
  if (!tour) return ctx.reply('Не нашёл этот поход. Возможно, меня удалили из группы.');
  if (!tour.startDate) {
    return ctx.reply('Организатор ещё не завершил настройку похода. Попробуй позже.');
  }

  await addTourMember(tour.id, ctx.from.id);
  awaitingRoute.set(ctx.from.id, chatId);

  return ctx.reply(
    `Расскажи свой маршрут свободным текстом — откуда едешь/летишь, даты прилёта и вылета, есть ли дни до/после похода.\n\n` +
      `Пример:\n` +
      `«Лечу 12 июня из Кракова, прилёт вечером, обратный 22 июня, остаюсь на день после».`,
  );
}

async function postAndPinHub(ctx, chatId, summary) {
  const me = await ctx.telegram.getMe();
  const deepLink = `https://t.me/${me.username}?start=share_${chatId}`;

  let sent;
  try {
    sent = await ctx.telegram.sendMessage(
      chatId,
      `📍 Поход настроен:\n${summary}\n\n` +
        `Когда будут билеты — поделитесь маршрутом:\n` +
        `• жмите кнопку ниже 👇\n` +
        `• или напишите в группе /myroute — я пришлю в ЛС\n` +
        `• за 3 недели до похода напомню тем, кто ещё не поделился`,
      {
        reply_markup: {
          inline_keyboard: [[{ text: 'Поделиться маршрутом', url: deepLink }]],
        },
      },
    );
  } catch (err) {
    console.error('Failed to post hub in group:', err);
    await ctx.reply('Не удалось запостить в группу. Убедись, что я всё ещё там.');
    return;
  }

  try {
    await ctx.telegram.pinChatMessage(chatId, sent.message_id, { disable_notification: true });
  } catch (err) {
    await ctx.reply(
      'Запостил инструкцию в группу, но не смог её закрепить.\n' +
        'Сделай меня админом с правом «Pin messages», чтобы закреп был всегда наверху. ' +
        'Это опционально — /myroute всё равно работает.',
    );
  }
}