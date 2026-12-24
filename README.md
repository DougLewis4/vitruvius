# Vitruvius

One app for workouts (**Firmus**) and tasks (**Utilis**), with a home page that shows both: the Figure.
The circle fills with the week's workouts, the square with today's tasks.

Plain web files, no build step. Made to be served by Cloudflare at `vitruvius.douglewis.io` (see
`VITRUVIUS-MOVE-PLAN.md` in the ClaudeCode folder). It has its own copy of the colours and quotes, in `shared/`.
The login and database are the same ones the old Firma and Utilis apps used.

| File | What it does |
|---|---|
| `app.js` | The frame: which section is showing, the name switcher, the resume-workout bar, offline set-up |
| `core.js` | Sign-in, database connection, short messages. Used by every section |
| `home.js` | The Figure |
| `firma.js`, `firma.css` | The Firmus section (called Firma until December 2026; the code keeps the old name) |
| `utilis.js`, `utilis.css` | The Utilis section. Every style starts with `#utilis`, so it can't affect the others |
| `vitruvius.css` | The frame and the home page |
| `sw.js` | Keeps a copy on the device so the app opens without signal |
| `shared/` | The colours (`theme.css`) and the quote and statue of the day (`quotes.js`) |
| `_headers` | Security rules Cloudflare sends with every file: what the app may load and contact |
| `wrangler.jsonc`, `.assetsignore` | Tell Cloudflare what to serve, where, and what to leave out |
| `tools/whoop-relay.js` | Backup copy of the WHOOP relay, without its secret. The live one is in Cloudflare |
| `tools/preview.py` | Serves the app on this Mac with the same security rules |

## When changing something

- Raise the `?v=` number wherever the changed file is loaded (`index.html`, or the `import` lines).
  Every file that imports `core.js` must use the same number, or the app gets two separate copies of it.
- Before publishing, run `python3 tools/check_versions.py`. A file loaded under two `?v=` numbers runs twice, and the
  two copies don't share what they know (this broke active workouts on December 24, 2026).
- A new outside service (a font, a library, an address the app talks to) must be added to `_headers`, or the
  browser will block it. Test with `tools/preview.py`, which applies the same rules.
- WHOOP returns to `https://vitruvius.douglewis.io/`. That exact address must be approved in WHOOP's developer
  dashboard and in the WHOOP relay.
