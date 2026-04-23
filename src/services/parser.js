import 'dotenv/config';
import Anthropic from '@anthropic-ai/sdk';

const apiKey = process.env.ANTHROPIC_API_KEY;
export const anthropic = apiKey ? new Anthropic({ apiKey }) : null;

const MODEL = 'claude-haiku-4-5-20251001';

const submitRouteTool = {
  name: 'submit_route',
  description: 'Save the extracted travel route fields.',
  input_schema: {
    type: 'object',
    properties: {
      originCity: {
        type: ['string', 'null'],
        description:
          'Origin city the person is travelling from. Normalize to English transliteration without diacritics: "Krakow" (not "Kraków"), "Kyiv" (not "Киев"/"Kiev"), "Ivano-Frankivsk" (not "Ивано-Франковск"), "Moscow" (not "Москва"). null if not stated.',
      },
      arrivalDate: {
        type: ['string', 'null'],
        description: 'Arrival date at the tour start location in YYYY-MM-DD. null if not stated.',
      },
      arrivalTimeApprox: {
        type: ['string', 'null'],
        description: 'Approximate arrival time as the user described ("утром", "вечером", "18:30", "около полудня"). null if not stated.',
      },
      departureDate: {
        type: ['string', 'null'],
        description: 'Return/outbound date from the tour end location in YYYY-MM-DD. null if not stated.',
      },
      transitInfo: {
        type: ['string', 'null'],
        description:
          'Free-text extras about transit/logistics that do not fit the fields above: multi-leg journeys (e.g. "car from Ivano-Frankivsk to Krakow, then flight"), airport transfers, mode of transport, connecting flights, return-flight time. null if nothing extra was mentioned.',
      },
    },
    required: ['originCity', 'arrivalDate', 'arrivalTimeApprox', 'departureDate', 'transitInfo'],
  },
};

/**
 * Parse a free-text route description into structured fields.
 * @param {string} text
 * @param {{startLocation?: string, startDate?: string, endLocation?: string, endDate?: string}} [context]
 * @returns {Promise<{originCity: string|null, arrivalDate: string|null, arrivalTimeApprox: string|null, departureDate: string|null}>}
 */
export async function parseRoute(text, context = {}) {
  if (!anthropic) throw new Error('ANTHROPIC_API_KEY is not set');

  const system =
    `Ты извлекаешь данные о маршруте путешествия из свободного текста пользователя.\n\n` +
    `Контекст похода:\n` +
    `- Старт: ${context.startLocation ?? 'не указано'} (${context.startDate ?? 'дата не указана'})\n` +
    `- Финиш: ${context.endLocation ?? 'не указано'} (${context.endDate ?? 'дата не указана'})\n\n` +
    `Текущий год: ${new Date().getFullYear()}.\n\n` +
    `Правила:\n` +
    `- Если пользователь указал месяц/день без года — используй год похода (если есть) или текущий год.\n` +
    `- Даты всегда возвращай в формате YYYY-MM-DD.\n` +
    `- Если какое-то поле не упомянуто — возвращай null.\n` +
    `- arrivalTimeApprox оставляй как у пользователя: "утром", "вечером", "18:30".\n` +
    `- originCity всегда возвращай в английской транслитерации без диакритики (Krakow, Kyiv, Ivano-Frankivsk, Moscow) — независимо от того, как написал пользователь.\n` +
    `- Возвращай результат только через инструмент submit_route.`;

  const response = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system,
    tools: [submitRouteTool],
    tool_choice: { type: 'tool', name: 'submit_route' },
    messages: [{ role: 'user', content: text }],
  });

  const toolUse = response.content.find((c) => c.type === 'tool_use');
  if (!toolUse) throw new Error('Claude did not call submit_route');

  return toolUse.input;
}
