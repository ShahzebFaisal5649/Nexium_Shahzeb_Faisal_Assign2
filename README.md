# Blog Summarizer (English and Urdu)

Paste a link or an article, get a short summary, read it in English or Urdu, have it read aloud, and find it again later.
Built with Next.js, React, TypeScript and Tailwind CSS. It started as Assignment 2 of the Nexium AI-First Web Development internship.

![English summary](docs/english.png)

| Urdu, dark mode | Phone |
| --- | --- |
| ![Urdu summary](docs/urdu-dark.png) | <img src="docs/mobile.png" alt="Phone layout" width="240"> |

## Features

- Summarize a web page by link, or pasted text, in three lengths
- English and Urdu summaries with key points (Gemini)
- Offline fallback that needs no key or account
- Read aloud using the browser's speech voices
- Searchable history, delete one or all, copy, download as Markdown
- Light and dark themes, phone to desktop layout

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
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | History in Supabase. Run [`supabase/schema.sql`](supabase/schema.sql) first |
| `MONGODB_URI` | Also store the full article text |
| `DATA_DIR` | Folder for the local history file (default `.data`) |

`NEXT_PUBLIC_SUPABASE_URL` is still accepted for the URL. The service role key must never be given a `NEXT_PUBLIC_` name.

On hosts with a read-only or temporary disk (such as Vercel) configure Supabase, otherwise history is lost when the server restarts.

## API

| Request | Body or query |
| --- | --- |
| `POST /api/summarize` | `{ "url": "..." }` or `{ "text": "...", "title": "..." }`, plus `"length": "short" \| "medium" \| "long"` |
| `GET /api/history?q=` | Your own history, optionally filtered |
| `DELETE /api/history?id=` or `?all=1` | Remove one entry or all of them |

## Security

- Only `http` and `https` on standard ports. Private, loopback, link-local and other reserved addresses are refused. The check runs on the address actually connected to, and again on every redirect.
- Page downloads are limited in size (after decompression), time, redirects and content type.
- History is separated per browser with a random `httpOnly` cookie. This is not a login: clearing cookies loses access to the history.
- Cross-site writes are rejected, requests are rate limited per server instance, and security headers including a Content Security Policy are set.
- Text sent to Gemini leaves your machine. Do not paste private material when a key is configured.

## Tests

```bash
npm run typecheck
npm test
npm run build
```

Gemini and Supabase are tested against stand-ins. Tests never call a real service.

## Limitations

- Pages that build their text with JavaScript, or block automated requests, cannot be read. Paste the text instead.
- Urdu read aloud needs an Urdu voice installed on your device.
