# 🍳 What to Cook? — Random Meal Generator

A fast, accessible, zero-dependency web app that helps you discover a new recipe in one click using [TheMealDB](https://www.themealdb.com/) API. Built with vanilla HTML, CSS, and JavaScript, with a strong focus on security, async reliability, and clean architecture.

---

## ✨ Features

- **🎲 Random Recipe Discovery** — Fetches a surprise meal from TheMealDB with ingredients, measurements, tags, category, cuisine, and step-by-step instructions.
- **🔁 Smart Duplicate Avoidance** — Automatically retries (up to 3 times) if the API returns the same meal twice in a row.
- **🕘 Recent Meals History** — Keeps your last 5 viewed meals as clickable chips so you can jump back instantly without re-fetching.
- **📋 One-Click Copy Ingredients** — Copies the formatted ingredient list straight to your clipboard with live status feedback.
- **▶️ Privacy-First Video Embeds** — YouTube cooking videos load via `youtube-nocookie.com` **only** when you click Play, with a direct fallback link to YouTube.
- **🌗 Light & Dark Mode** — Automatically adapts to your system preference (`prefers-color-scheme`) and respects `prefers-reduced-motion`.
- **📱 Responsive & Touch-Friendly** — Mobile-first layout (`600px` / `820px` breakpoints) with 44px minimum touch targets.
- **🛡️ Graceful Error Handling** — Friendly, typed error states for network failures, timeouts (8 s default), HTTP errors, rate limits (`429`), malformed JSON, and empty responses — while keeping any previously loaded meal visible.

---

## 🛠️ Tech Stack

- **Frontend:** Vanilla HTML5, CSS3, ES6+ JavaScript (no frameworks, no build step)
- **API:** [TheMealDB Public JSON API](https://www.themealdb.com/api.php) (`random.php`)
- **Testing:** Node.js built-in test runner (`node:test` + `node:assert/strict`)

---

## 📁 Project Structure

```text
What-to-cook/
├── index.html          # Semantic markup, strict CSP, ARIA live regions
├── styles.css          # Responsive layout, theme variables, dark mode, a11y styles
├── meal.js             # Pure UMD module for normalizing & validating meal data
├── api.js              # UMD fetch wrapper with timeouts, AbortSignal & typed ApiError
├── app.js              # UI state controller, race protection, history & clipboard logic
├── tests/
│   ├── meal.test.js    # Unit tests for normalization, URL validation & step parsing
│   └── api.test.js     # Unit tests for fetch responses, errors, timeouts & aborts
└── .gitignore
```

---

## 🚀 Getting Started

### Prerequisites

- Any modern web browser
- [Node.js](https://nodejs.org/) v18+ *(optional, only needed to run the test suite or a local dev server)*

### Clone & Run Locally

```bash
git clone https://github.com/pabitralenka07/What-to-cook.git
cd What-to-cook
```

You can open `index.html` directly in your browser, or serve it over `localhost` (recommended so the Clipboard API runs in a secure context):

```bash
npx serve .
```

Or with Python:

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000` (or the port shown by `serve`).

---

## 🧪 Running Tests

The core data-normalization (`meal.js`) and API (`api.js`) modules are covered by **24 unit tests**:

```bash
node --test tests/*.test.js
```

Expected output summary:

```text
ℹ tests 24
ℹ suites 5
ℹ pass 24
ℹ fail 0
```

---

## 🔒 Security & Privacy Highlights

- **Strict Content Security Policy (CSP)** configured in `index.html`:
  - Scripts and styles restricted to `'self'`
  - API connections restricted to `https://www.themealdb.com`
  - Images restricted to `'self'`, `https://www.themealdb.com`, and `data:`
  - Embedded frames restricted to `https://www.youtube-nocookie.com`
- **XSS-Safe Rendering** — All third-party API strings are rendered with `textContent` and DOM node creation (never `innerHTML`).
- **URL Validation** — Thumbnail, source, and YouTube URLs are parsed with `new URL(...)` and checked against explicit protocol and hostname allowlists. Embed URLs are reconstructed strictly from validated 11-character YouTube IDs.
- **No Unsolicited Third-Party Requests** — YouTube iframes are mounted only after explicit user interaction and removed immediately when switching meals.

---

## ♿ Accessibility

- Semantic landmarks (`<header>`, `<main>`, `<article>`, `<section>`, `<footer>`)
- Live announcements via `aria-live="polite"`, `aria-busy`, and `role="alert"`
- Keyboard focus moves to the meal title heading (`tabindex="-1"`) when a new meal loads
- High-visibility `:focus-visible` outlines
- Reduced motion support via `@media (prefers-reduced-motion: reduce)`

---

## ⚙️ Configuration

By default, [api.js](api.js) uses TheMealDB's free public test API key (`"1"`):

```js
const API_CONFIG = Object.freeze({
  BASE_URL: 'https://www.themealdb.com/api/json/v1',
  TEST_API_KEY: '1',
  RANDOM_ENDPOINT: 'random.php',
  DEFAULT_TIMEOUT_MS: 8000,
});
```

> **Note:** The free key `"1"` is intended for development and learning. For production apps, replace it with your own paid TheMealDB API key.

---

## 🤝 Contributing

Contributions are welcome!

1. Fork the repository
2. Create a feature branch (`git checkout -b feat/your-feature`)
3. Make your changes and run `node --test tests/*.test.js`
4. Commit your changes (`git commit -m "feat: add your feature"`)
5. Push to your branch and open a Pull Request

---

## 🙏 Acknowledgements

- Recipe data and imagery provided by [TheMealDB](https://www.themealdb.com/).

---

## 👨‍💻 Author

**Pabitra Lenka** — [@pabitralenka07](https://github.com/pabitralenka07)
