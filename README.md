# Vitruvius

One app for workouts (**Firma**) and tasks (**Utilis**), with a home page that shows both: the Figure.
The circle fills with the week's workouts, the square with today's tasks.

Plain web files, no build step. Served by GitHub Pages at `douglewis4.github.io/vitruvius/`.
It shares its login, database, theme and quotes with the separate Firma and Utilis apps: see
`FAMILY.md` in the `shared` repo.

| File | What it does |
|---|---|
| `app.js` | The frame: which section is showing, the name switcher, the resume-workout bar, offline set-up |
| `core.js` | Sign-in, database connection, short messages. Used by every section |
| `home.js` | The Figure |
| `firma.js`, `firma.css` | The Firma section |
| `utilis.js`, `utilis.css` | The Utilis section. Every style starts with `#utilis`, so it can't affect the others |
| `vitruvius.css` | The frame and the home page |
| `sw.js` | Keeps a copy on the device so the app opens without signal |

## When changing something

- Raise the `?v=` number wherever the changed file is loaded (`index.html`, or the `import` lines).
  Every file that imports `core.js` must use the same number, or the app gets two separate copies of it.
- WHOOP sign-ins return through Firma's address (`/health-tracker/`), the one WHOOP has approved. A
  small script in Firma's `index.html` passes them on, so **don't remove that page** without first
  registering this app's address with WHOOP and in the WHOOP relay.
