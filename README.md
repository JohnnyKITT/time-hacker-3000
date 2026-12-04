# Time Hacker 3000

**A world clock you can scrub through time.** Your city and any others, each with the time, today's high and low,
and a day-or-night look. Drag the bar on the right edge and every clock moves together, up to 24 hours either way.
"What time is it in Tokyo when my 3 pm meeting starts?" is one drag.

**Try it: [worldclock.thekenweb.com](https://worldclock.thekenweb.com)**

![Time Hacker 3000 showing New York, London, Tokyo, Sydney and Los Angeles with the time slider](docs/screenshots/desktop.png)

> 📸 **To add:** a short GIF of dragging the time slider (`docs/screenshots/slider.gif`).

## What it does

- **The time slider.** Drag the wide bar on the right edge to move all clocks forward or back, in 5-minute steps;
  **Now** snaps back to live.
- **Day and night at a glance.** Each city's row turns from night to day by an estimate of its sunrise and sunset.
- **Today's weather.** The high and low for every city, in °F or °C.
- **Any city.** Search by name, or pick a timezone. Your own city is set from a first guess at your location, and you
  can change it.
- **Arrange it your way.** Long-press (or click and hold) a row to drag it into place; pinch to make the times
  bigger.
- **Two looks.** Neon ("Time Hacker 3000") or classic.
- **Remembers you.** Your cities, units and look are kept in your browser.

<p align="center"><img src="docs/screenshots/phone.png" alt="Time Hacker 3000 on a phone" width="320"></p>

## Run it yourself

```sh
npm install
npm run dev          # a local server with live reload
npm run build        # a static site in dist/, for any web host
```

Built with [React](https://react.dev/), [Vite](https://vite.dev/) and [Tailwind CSS](https://tailwindcss.com/).
`public/` holds the web app manifest, icons, a service worker, and the privacy and terms pages.

## Credits and licence

Weather data and city search by [Open-Meteo.com](https://open-meteo.com/)
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)); a first guess at your city by
[ipwho.is](https://ipwho.is/). Full list in [CREDITS.md](CREDITS.md).

[MIT](LICENSE) © Andy Kendrick. Written with AI help (Anthropic's Claude).
