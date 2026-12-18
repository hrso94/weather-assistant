# Weather Assistant

Pick a city, a day (today or up to 5 days ahead) and optionally something about yourself: whether you get cold easily, or go running, cycling, out with kids or walking a dog. The app fetches the forecast from OpenWeatherMap, aggregates it in code and asks an LLM on Groq for personalized advice on clothing, activities and warnings. Each piece of advice cites the forecast values it relies on.

**Stack:** TypeScript everywhere. Node.js + Express backend, Vue 3 + Vite frontend, Zod for validation, Vitest for tests.

## How it works

```
city ──► Geocoding API ──► one match? ──no──► user picks one of the candidates
                               │yes
date + profile ──► 5 day / 3 hour forecast ──► slots of the requested day, in the city's local time
                                                    │
                     aggregation in code: min/max temperature, feels-like, rain/snow,
                     wind and gusts, morning / afternoon / evening
                                                    │
                     Groq LLM: structured JSON (summary, clothing, activities, warnings),
                     validated with Zod ──► retried, or a fallback message
                                                    │
UI: numbers from the aggregation  +  text from the LLM
```

The LLM only writes advice. Every number on screen comes from OpenWeatherMap, aggregated in code.

## Quick start

### Prerequisites

- Node.js 22.12+ (22 or 24 LTS) and npm
- A free **OpenWeatherMap** API key: <https://home.openweathermap.org/api_keys>. A new key can take up to a couple of hours to activate; until then the API answers 401 and the app shows "weather service unavailable".
- A free **Groq** API key: <https://console.groq.com/keys>

### Install and run

```bash
git clone <this repo> weather-assistant && cd weather-assistant
npm install                # installs the server and web workspaces
cp .env.example .env       # then fill in the two API keys
npm run dev                # backend on :3000 and frontend on :5173
```

Open <http://localhost:5173>.

| Command | What it does |
| --- | --- |
| `npm run dev` | Backend (auto-reload) and frontend dev server together |
| `npm run dev:server` / `npm run dev:web` | Each one on its own |
| `npm run build && npm start` | Production build; the server also serves the built UI on <http://localhost:3000> |
| `docker compose up --build` | The same production build in a container on <http://localhost:3000> (reads `.env`) |

### Environment variables (`.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `OPENWEATHER_API_KEY` | yes | OpenWeatherMap key (free tier) |
| `GROQ_API_KEY` | yes | Groq key (free tier) |
| `GROQ_MODEL` | yes | A Groq model that supports structured outputs in strict mode. Default: `openai/gpt-oss-20b` |
| `PORT` | no | Backend port, default `3000` |

The keys exist only in the backend's `.env`, which git ignores. The browser talks only to our backend (through the Vite proxy in development), so no key ever reaches the frontend. Error messages never contain request URLs, because OpenWeatherMap takes its key as a query parameter.

## Usage

**In the browser:** enter a city (add a country code to narrow it down, e.g. `Paris, FR`), choose a date, optionally tick profile chips or add a short note about your plans, then click **Get recommendations**. If several places share the name, you pick the right one.

**Through the API:**

```bash
# 1. Find the city. Several matches are all returned, for the user to choose.
curl "http://localhost:3000/api/geocode?city=Zagreb"
# -> {"locations":[{"name":"Zagreb","state":"City of Zagreb","country":"HR","lat":...,"lon":...}]}

# 2. Get the forecast summary and recommendations for the chosen location.
curl -X POST http://localhost:3000/api/recommendations \
  -H "Content-Type: application/json" \
  -d '{
        "location": {"name": "Zagreb", "country": "HR", "lat": 45.81, "lon": 15.98},
        "date": "2026-12-19",
        "profile": {"tags": ["cycling", "cold-sensitive"], "note": "commuting to work"}
      }'
```

Response shape (trimmed, illustrative values):

```jsonc
{
  "location": { "name": "Zagreb", "country": "HR", "lat": 45.81, "lon": 15.98 },
  "date": "2026-12-19",
  "weather": {                       // from OpenWeatherMap, aggregated in code
    "coverage": { "fromLocalTime": "01:00", "toLocalTime": "22:00", "slotCount": 8, "isPartial": false },
    "temperature": { "minC": -1, "maxC": 6 },
    "feelsLike": { "minC": -5, "maxC": 3 },
    "precipitation": { "maxProbabilityPct": 64, "rainMm": 1.9, "snowMm": 0 },
    "wind": { "maxSpeedKmh": 19, "maxGustKmh": 38 },
    "condition": { "id": 500, "main": "Rain", "description": "light rain", "icon": "10d" },
    "periods": { "morning": { /* same fields */ }, "afternoon": { }, "evening": { } }
  },
  "advice": {                        // from the LLM; never the source of a number
    "status": "ok",
    "model": "openai/gpt-oss-20b",
    "recommendations": {
      "summary": "...",
      "clothing": [{ "title": "...", "reason": "..." }],
      "activities": [{ "title": "...", "reason": "..." }],
      "warnings": [{ "title": "...", "reason": "..." }]
    }
  }
}
```

Profile tags: `cold-sensitive`, `running`, `cycling`, `kids`, `dog`. The note is optional, up to 200 characters.

Errors always come as `{ "error": { "code", "message" } }`, with a message written for the user and never a stack trace:

| Situation | Status | Code |
| --- | --- | --- |
| City not found | 404 | `CITY_NOT_FOUND` |
| Date in the past, too far ahead, or not covered by the forecast yet (lists `availableDates`) | 400 | `DATE_OUT_OF_RANGE` |
| Invalid input | 400 | `INVALID_REQUEST` |
| OpenWeatherMap down / busy / timeout | 502 / 503 / 504 | `WEATHER_UNAVAILABLE` |
| Groq down, rate-limited, timed out or invalid output | 200 | weather is returned; `advice.status` is `"unavailable"` with a message |

## Tests

```bash
npm test             # unit and integration tests, no API keys needed
npm run typecheck    # tsc for the server, vue-tsc for the web app
```

- **Unit tests** (next to the code in `server/src`):
  - dates and time zones: local day by city offset, including UTC−5 and UTC+5:30;
  - "today" is the city's today, not the server's;
  - forecast range checks;
  - aggregation: rounding, unit conversion, periods, partial days, worst condition;
  - retry and backoff: `Retry-After`, what is and is not retried;
  - Zod schemas, including a test that the JSON Schema sent to Groq follows strict-mode rules;
  - the prompt;
  - OpenWeatherMap response normalization.
- **Integration tests** (`server/test/api.test.ts`) run the real Express app and real clients. Only `fetch` is faked, to answer like OpenWeatherMap and Groq would. Covered cases:
  - success and partial today;
  - city not found, ambiguous city;
  - past date (rejected without any API call) and a day +5 the forecast does not reach yet;
  - OpenWeatherMap down or timing out;
  - Groq 429 retried and then successful, persistent 429, a timeout (not retried), invalid output (regenerated once, then fallback);
  - invalid and malformed requests;
  - no stack traces in responses.

## Eval

```bash
npm run eval                                   # 8 scenarios x 3 runs against the real Groq API
npm run eval -- 5                              # 5 runs per scenario
GROQ_MODEL=openai/gpt-oss-120b npm run eval    # compare another model
```

The LLM is not deterministic, so every scenario runs several times and the report shows pass rates. The scenarios use made-up weather, each isolating one situation:

| Scenario | The answer must... |
| --- | --- |
| Heavy rain (95%, 24 mm) | mention an umbrella or rain gear, and warn about rain |
| −5 °C | recommend a warm jacket, a hat and gloves |
| 35 °C | mention water, sunscreen and avoiding the midday sun |
| Strong wind + cyclist | warn about wind for cycling |
| Pleasant day | **not** mention rain gear or raise false alarms |
| Snow + kids | mention boots and tailor advice to the children |
| Afternoon thunderstorm + runner | warn about the storm and suggest running in the morning or indoors |
| 32 °C + dog | suggest walking early or late, with dog-specific advice |

Every scenario also runs a **grounding check**: each number the model quotes with a unit (°C, %, km/h, mm) must exist in the weather data it was given. This measures directly that numbers do not come from the LLM. The script exits with code 1 if the overall pass rate drops below 80% (`EVAL_MIN_PASS_RATE`), so it could gate a CI job.

## Architecture

```
server/
  src/
    index.ts            entry: loads .env, validates config, wires real clients
    app.ts              Express routes, request validation, error handling
    config.ts           env validation with Zod (fails fast with a clear message)
    dates.ts            city-local days, date range checks
    http.ts             fetch with timeouts -> typed UpstreamError
    retry.ts            exponential backoff for 429 / 5xx / network errors
    errors.ts           user-facing error messages
    profile.ts          profile tags and note
    weather/owm.ts      OpenWeatherMap client (Geocoding + 5 day / 3 hour forecast)
    weather/aggregate.ts  forecast slots -> day and period summaries
    llm/schema.ts       Zod schema for the answer -> type, validation and JSON Schema
    llm/prompt.ts       system prompt and user message
    llm/groq.ts         Groq client: structured outputs, retries, regeneration
  test/                 integration tests and fixtures
  eval/                 eval scenarios, checks and runner
web/
  src/App.vue           search flow: geocode -> (pick) -> recommendations
  src/components/       search form, location picker, weather panel, advice panel
```

## Key decisions

**Aggregation happens in code, before the LLM.** The forecast for one day is up to 8 rows of 3-hour data. Computing min/max, sums, unit conversions and morning/afternoon/evening splits is arithmetic: code gets it right every time and is unit-tested, while LLMs are unreliable at it. A compact summary also means fewer tokens, lower latency and a smaller surface for hallucination. The LLM gets only what it is good at: turning facts into advice for a specific person.

**Numbers never come from the LLM.** The UI renders the weather panel from the aggregated `weather` object, and the LLM's output schema has no numeric fields at all: it holds only text. The model may quote numbers in its reasons, so the prompt tells it to quote values exactly as given, and the eval's grounding check verifies that it does. All rounding happens once, in the aggregation, so the UI and the LLM see the same numbers.

**Structured outputs, validated with Zod.** Groq is called with `response_format: json_schema` in strict mode (constrained decoding), so the answer always has the expected shape and there is no parsing of free text. The Zod schema is the single source of truth. It gives the TypeScript type, validates the response and generates the JSON Schema sent to Groq. Zod still validates after strict mode, as a second line of defence:

- it enforces limits that constrained decoding may not support (non-empty texts, item counts, lengths), which is why those keywords are left out of the schema sent to Groq;
- it protects the app if `GROQ_MODEL` is switched to a model without strict mode.

If validation fails, the model is asked once more; after that the user gets the weather plus a message.

**The day is the city's local day.** Forecast timestamps are UTC. Each slot is shifted by `city.timezone` from the forecast response, and "today" is today in the city: at 20:00 in Zagreb it is already tomorrow in Tokyo.

**Available dates come from the data.** The forecast covers about 120 hours from now, so day +5 is usually partial and at some times of day not covered at all. The server therefore checks the requested date against the dates the forecast actually contains, and the error lists them. A cheap pre-check rejects dates that are invalid in every time zone before any API call, which saves quota. Partial days (today, day +5) are flagged in the UI with the hours they cover.

**Ambiguous cities are the user's choice.** Geocoding returns up to 5 matches (duplicates removed). If there is more than one, the UI asks which one, instead of silently taking the first. `/api/recommendations` therefore takes coordinates, never a bare city name.

**Errors are typed and mapped once.**

- `fetch` failures become an `UpstreamError` with a kind: timeout, network, http or invalid-response.
- **What is retried:** only what can succeed on a second try, i.e. 429, 5xx and dropped connections. Retries use exponential backoff and honour `Retry-After`. A wait longer than 10 s fails fast instead of hanging the request.
- **Timeouts are not retried:** the user has already waited the full timeout, and a retry would double that wait.
- **When Groq fails,** the weather is still returned and the advice panel explains why it is missing.

**Kept simple on purpose.**

- No LLM framework, SDK, database, auth or state library. One `fetch` call to Groq's OpenAI-compatible endpoint is easy to read, mock and test.
- Frontend types are a small copy of the API contract, instead of a shared package.
- TypeScript 6 is used across the repo, because `vue-tsc` does not support the native TypeScript 7 compiler yet.

## Limitations

- **Dates:** only today and up to 5 days ahead, the reach of the free 5 day / 3 hour forecast. Day +5 is usually partial; past dates are not supported (that needs the paid One Call 3.0 API).
- **3-hour resolution:** min/max are sampled every 3 hours, so a short peak in between can be missed.
- **Fixed UTC offset:** `city.timezone` is the offset when the forecast is fetched. If a daylight-saving switch falls inside the 5-day window, local hours after it are off by one hour.
- **No UV index, air quality or pollen** in the free API, so the advice cannot use them, and the prompt forbids inventing them.
- **Eval checks are keyword-based:** fast and transparent, but they can miss a synonym or pass a weak answer.
- English only; no caching, so every request calls both APIs.

## What I would improve next

- Cache forecasts per location for ~10 minutes (the data only changes every 3 hours), to save quota and latency.
- Show the weather immediately and stream the advice in afterwards (it is the slow part).
- Stronger evals:
  - an LLM-as-judge for quality beyond keywords;
  - more scenarios, including partial days and prompt-injection attempts in the note;
  - running the eval in CI and tracking pass rates over time.
- IANA time zones for DST-correct local hours; the paid One Call API for past dates.
- Observability: structured logs per request (latency and tokens are already logged), prompt versioning.
- Localization (e.g. Croatian) and an OpenAPI spec or shared package for the API types.
