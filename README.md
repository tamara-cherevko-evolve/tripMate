# CrewMate

Telegram bot that helps yacht-tour crews coordinate travel logistics — shared routes, airport transfers, and overlapping days before/after the tour.

## Stack
- Node.js 20+ (ES modules)
- Telegraf (Telegram bot framework)
- Neon Postgres + Drizzle ORM (`pg` driver)
- Anthropic Claude API (free-text route parsing)

## Setup
```bash
cp .env.example .env
# fill in TELEGRAM_BOT_TOKEN, ANTHROPIC_API_KEY, and Neon PG* vars
npm install
npm run db:push    # apply schema to Neon
npm run dev
```

## Database workflow (Drizzle Kit)
- `npm run db:push` — push schema changes directly (fast, dev)
- `npm run db:generate` — generate SQL migration files
- `npm run db:migrate` — apply generated migrations
- `npm run db:studio` — open Drizzle Studio UI

## Project layout
```
src/
  bot.js               # entry point, Telegraf setup
  handlers/
    group.js           # group chat handlers (bot added, greeting, skipper confirm)
    dm.js              # private DM flow (route collection)
    commands.js        # /map, /crewlist, /help
  services/
    parser.js          # Claude-powered free-text route parsing
    matcher.js         # match detection (same route / arrival day / extra days)
  db/
    schema.js          # Drizzle table definitions (users, tours, routes, matches)
    index.js           # pg pool + drizzle client + query helpers
drizzle.config.js      # drizzle-kit config
```

## Status
Scaffold only — handlers and services are stubbed. See commit history for working-feature milestones.
