# Blog Summarizer (English and Urdu)

Paste a link or an article, get a short summary, read it in English or Urdu, have it read aloud, and find it again later.
Built with Next.js, React, TypeScript and Tailwind CSS. It started as Assignment 2 of the Nexium AI-First Web Development internship.

![Home page: a masthead and the article typeset on a 3D sheet with the picked sentences highlighted](docs/home.jpg)

| | |
| --- | --- |
| ![Sentence scores as raised blocks of type](docs/scores.jpg) | ![The Wire, showing a followed blog](docs/wire.jpg) |
| ![The printable front page](docs/front-page.jpg) | ![The library as a shelf of bound volumes](docs/shelf.jpg) |

Screenshots use a local account with example articles written for this purpose; the Wire shows NASA's public feed.

Full documentation: [docs/BlogSummarizer-Documentation.pdf](docs/BlogSummarizer-Documentation.pdf)

## Features

- Summarize a web page by link, or pasted text, in three lengths
- English and Urdu summaries with key points (Gemini), with an offline fallback that needs no key
- **The Wire:** follow up to 20 blogs by RSS or Atom (or the address of a page that names its feed), read what is new and summarize with one button
- **Front page:** lay unread, starred, this week's or one collection's summaries out as a newspaper page, then print it or save it as a PDF
- **Share links:** with an account, publish a read-only copy of a summary (without your tags or notes) and remove it at any time
- A library with search, filters, stars, read marks, tags, notes and collections
- Compare two or three summaries: shared key words and the ones only one article uses
- Reading statistics, weekly chart and a 3D shelf of your library
- Export as Markdown, CSV or a JSON backup, and import a backup
- Optional accounts, so the library and followed blogs move between devices. Signed out, they are saved on this device
- 3D sentence map (three.js): the article typeset on a sheet of paper, or raised by score; a scroll story that cuts the summary out of the page
- Read aloud at three speeds, command palette (Ctrl+K), light and dark themes, phone to desktop layout, reduced-motion and no-WebGL fallbacks

## Run it

Needs Node.js 20.9 or newer. No database or API key is required.

```bash
npm ci
npm run dev        # http://localhost:3000
```

## What you get with and without a Gemini key

| | With `GEMINI_API_KEY` | Without |
| --- | --- | --- |
| English article | Written summary in English and Urdu | Key sentences in English. No Urdu translation, only a few key terms from a small word list |
| Urdu article | Written summary in Urdu and English | Key sentences in Urdu. No English translation |

The offline mode copies the most representative sentences from the article. It does not rewrite or translate, and the app says so on screen. If Gemini fails or the free quota runs out, the app falls back to it.

## Configuration

Copy `.env.example` to `.env.local`. All values are optional.

| Variable | Effect |
| --- | --- |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Written, bilingual summaries |
| `DATABASE_URL` (or `POSTGRES_URL`) | Accounts and server-side history in Postgres. Tables are created in the `blog_summarizer` schema on first use |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Signed-out history in Supabase when there is no `DATABASE_URL`. Run [`supabase/schema.sql`](supabase/schema.sql) first |
| `MONGODB_URI` | Also store the full article text |
| `DATA_DIR` | Folder for local data (default `.data`) |
| `PGLITE_DIR` | Use the embedded database under `next start`. In development it is used automatically |

`NEXT_PUBLIC_SUPABASE_URL` is still accepted for the URL. The service role key must never be given a `NEXT_PUBLIC_` name.

Signed out, the browser keeps the last 100 summaries, so history works on hosts with a temporary disk (such as Vercel) without a database. In production without `DATABASE_URL` the app works signed out and says that accounts are unavailable.

## API

| Request | Body or query |
| --- | --- |
| `POST /api/summarize` | `{ "url": "..." }` or `{ "text": "...", "title": "..." }`, plus `"length": "short" \| "medium" \| "long"` |
| `GET /api/history?q=` | Your own history, optionally filtered |
| `DELETE /api/history?id=` or `?all=1` | Remove one entry or all of them |
| `PATCH /api/history?id=` | Signed in: change tags, note, collection, star and read mark |
| `POST /api/history` | Signed in: import `{ "items": [...] }` |
| `GET /api/wire?url=` | Read a feed (no account needed) |
| `GET`, `POST`, `DELETE /api/wire` | Signed in: the blogs you follow |
| `GET`, `POST { id }`, `DELETE ?token=` `/api/share` | Signed in: your public links. A link opens at `/s/<token>` |
| `GET /api/auth/me`, `POST /api/auth/{signup,signin,signout,profile,password,delete}` | Accounts |
| `GET`, `POST`, `PATCH`, `DELETE /api/collections` | Signed in: collections |

## Security

- Only `http` and `https` on standard ports. Private, loopback, link-local and other reserved addresses are refused. The check runs on the address actually connected to, and again on every redirect.
- Page downloads are limited in size (after decompression), time, redirects and content type.
- Signed out, server history is separated per browser with a random `httpOnly` cookie. It is never a shared list.
- Accounts use salted scrypt password hashes and server-side sessions stored by hash. Sign-in and sign-up are rate limited in the database. There is no email verification or password reset.
- Cross-site writes are rejected, requests are rate limited per server instance, and security headers including a Content Security Policy are set.
- Feeds are fetched with the same address checks as articles, and parsed without patterns that slow down on broken input.
- A public link holds a copy of the summary only. It has a random 144-bit address, is marked `noindex`, and is removed when you delete the summary or your account.
- Text sent to Gemini leaves your machine. Do not paste private material when a key is configured.

## Tests

```bash
npm run typecheck
npm test
npm run build
```

Gemini and Supabase are tested against stand-ins, accounts against PGlite. Tests never call a real service.

## Limitations

- Pages that build their text with JavaScript, or block automated requests, cannot be read. Paste the text instead.
- Urdu read aloud needs an Urdu voice installed on your device.
- The Wire reads a feed when you open it. It does not check feeds in the background or send notifications.
- Extracted text can include captions or notices that sit inside a page's article area.
- A shared link keeps the text as it was when shared. Press Share link again to refresh it.
