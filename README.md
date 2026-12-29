# Koe — a 35-day spoken Japanese coach

Koe (声, "voice") is a free Japanese speaking practice web app for travellers: 35 five-minute lessons, 175 travel phrases with audio, pronunciation scored on the device, and an optional AI tutor for open conversation.

- App: https://audreyannau-web.github.io/koe/
- The whole phrase list: https://audreyannau-web.github.io/koe/japanese-travel-phrases.html

Plain static site, no build step. `index.html` is the shell, `koe.data.js` holds the 35 days of phrases, `koe.app.js` renders the app and runs the microphone scoring. A free AI key (Gemini, Groq or OpenRouter) switches the live tutor on; keys stay in the browser.
