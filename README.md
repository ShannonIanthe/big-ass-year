# Big Ass Year 📅

Tell Claude your year in one messy sentence: 1 big challenge, 6 mini adventures and 4 habits. It puts everything on one page, and you can ask "what's coming up?" whenever you like.

![A sample year with made-up plans](docs/sample-year.png)

*Everything in this picture is made up, including the date.*

It's an MCP server, which is a small add-on for Claude Desktop. There's no app, website or account.

## Tools

| Tool | What it does |
|---|---|
| `plan_year` | Adds, changes or removes things in your plan, all in one go |
| `whats_coming_up` | The next thing and how many days away it is, how your habits are going, and what's still empty |
| `check_off` | Marks the challenge, an adventure or a goal as done, or logs a habit for a day |
| `make_year_view` | Draws the whole year on one page. You can save it as a PNG (1080 x 1350) or print it |

## How the year works

- **1 big challenge:** the thing you'll remember the year for.
- **6 mini adventures:** about one every two months.
- **4 habits:** one new habit each quarter, and you keep it until December. You can also start them all in January. A habit can be every day, a few times a week or a few times a month.
- **Everything else:** up to 20 other goals, like an exam or the book you want to read in January. If you don't know when yet, it goes on the "No date yet" line at the bottom.

The limits are real. Try to add a second big challenge and Claude asks which one to drop.

You see the whole year at once, and how far into it you are. On the year view, every row is a month and every box is a day. Past days are crossed off, and the top says something like "Day 224 of 365". Each habit has its own thin line, and the line gets brighter on the days you did it.

## Setup (about 5 minutes)

You need **Node.js 20 or newer** (`node --version`). If that errors, install the LTS version from [nodejs.org](https://nodejs.org), then open a new terminal.

**1. Download and build**

```powershell
cd $HOME
git clone https://github.com/ShannonIanthe/big-ass-year
cd big-ass-year
npm install
```

**2. Add it to Claude Desktop**

Quit Claude Desktop fully first (**File > Exit** on Windows, not the X). Then:

```powershell
npm run add-to-claude
```

This adds one entry to `claude_desktop_config.json`, keeps everything else in it, and saves a backup next to it. To do it by hand, add this inside `mcpServers` with your own paths:

```json
"big-ass-year": {
  "command": "C:\\Program Files\\nodejs\\node.exe",
  "args": ["C:\\Users\\YOU\\big-ass-year\\dist\\server.js"]
}
```

**3. Reopen Claude Desktop and try it**

> Plan my 2027. Big challenge: swim 5 km in the sea on September 19. Adventures: see the almond trees bloom on February 13, and sleep in a lighthouse April 17 to 18. Habits: read 10 pages from January, and stretch before bed from April. Then show me the year.

Later on:

> What's coming up?

> I read my 10 pages today.

> I went to the lighthouse! Check it off.

## Good to know

- **Your plan is one file on your computer:** `.big-ass-year/plan.json` in your home folder. The server itself never goes online. Claude does see your plan, because it's the one reading it to you.
- **It doesn't send reminders.** It answers when you ask.
- **It doesn't sync with Google, Apple or Outlook calendars.**
- **No date yet?** Give Claude just the month. It shows with a dashed outline until you pick a day. If you don't know the month either, just say so.

## Tests

```powershell
npm test
```

## Credits

- **The big challenge** is inspired by [misogi](https://ikigaitribe.com/blogpost/what-is-misogi/), a Shinto purification ritual with water in Japan. The "one hard thing a year" version is a modern take on it, and quite different from the original.
- **The 1 + 6 + 4 system** is how [Jesse Itzler](https://www.upworthy.com/author-explains-his-yearly-1-6-4-system-for-becoming-a-more-interesting-person/) plans his year. He got the mini adventures from his friend Kevin.
- **The giant wall calendar** is his too: [The Big A## Calendar](https://thebigasscalendar.com/products/the-big-a-calendar). This project isn't connected to him or his calendar.

## License

MIT
