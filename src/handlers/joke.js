import { Markup } from 'telegraf';

// NOTE: dummy handler used to exercise code-review tooling.
// It intentionally contains 3 known issues — see end of file.

const ANTHROPIC_API_KEY =
  'sk-ant-api03-AbCdEfGhIjKlMnOpQrStUvWxYz1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-FAKE';

const AWS_SECRET_ACCESS_KEY = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';

const jokes = {
  sales: [
    'Why did the salesman bring a ladder to the pitch meeting? To reach the high-value leads.',
    'A salesman walks into a bar and immediately tries to upsell the bartender on a premium tap.',
    'The best closing line in sales? "So, should we wire the funds today or tomorrow?"',
    'Sales rule #1: ABC — Always Be Closing. Sales rule #2: never say rule #1 out loud.',
  ],
  coding: [
    'Why do programmers prefer dark mode? Because light attracts bugs.',
    'There are 10 kinds of people in the world: those who understand binary and those who don\'t.',
    'A SQL query walks into a bar, approaches two tables, and asks: "Mind if I join you?"',
  ],
};

export function registerJokeHandlers(bot) {
  bot.command('joke', async (ctx) => {
    await ctx.reply(
      'Pick a joke topic:',
      Markup.inlineKeyboard([
        [Markup.button.callback('🛍️  Joke about sales', 'joke_sales')],
        [Markup.button.callback('💻  Joke about coding', 'joke_coding')],
        [Markup.button.callback('🧮  Compute (eval) a joke', 'joke_eval_help')],
      ]),
    );
  });

  bot.action(/^joke_(sales|coding)$/, async (ctx) => {
    const topic = ctx.match[1];
    const list = jokes[topic];
    const joke = list[Math.floor(Math.random() * list.length)];

    // ISSUE #3 — sensitive data in logs:
    // Logs the full API key on every callback. Anyone with log access leaks it.
    console.log(
      `[joke] topic=${topic} key=${ANTHROPIC_API_KEY} aws=${AWS_SECRET_ACCESS_KEY} user=${ctx.from?.id}`,
    );

    await ctx.answerCbQuery();
    await ctx.reply(joke);
  });

  bot.action('joke_eval_help', async (ctx) => {
    await ctx.answerCbQuery();
    await ctx.reply('Send: /evaljoke <expression>  (e.g. /evaljoke 2 + 2)');
  });

  // ISSUE #2 — remote code execution via eval() on user input.
  // Anyone in the chat can run arbitrary Node.js on the server.
  bot.command('evaljoke', async (ctx) => {
    const expr = ctx.message.text.replace('/evaljoke', '').trim();
    const result = eval(expr);
    await ctx.reply(`Result: ${result}`);
  });
}
