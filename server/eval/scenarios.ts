import type { Profile } from "../src/profile.js";
import type { Condition, DaySummary, Location, WeatherStats } from "../src/weather/types.js";
import { type Check, doesNotMention, mentions, numbersAreGrounded } from "./checks.js";

/**
 * Made-up weather scenarios with rules a good answer must satisfy. The data
 * is invented on purpose: each scenario isolates one situation the advice
 * has to handle, and the expected advice is unambiguous.
 */

export interface Scenario {
  name: string;
  location: Location;
  weather: DaySummary;
  profile: Profile;
  checks: Check[];
}

const condition = (id: number, main: string, description: string): Condition => ({
  id,
  main,
  description,
  icon: "01d",
});

const CLEAR = condition(800, "Clear", "clear sky");
const CLOUDS = condition(803, "Clouds", "broken clouds");
const HEAVY_RAIN = condition(502, "Rain", "heavy intensity rain");
const SNOW = condition(601, "Snow", "snow");
const THUNDERSTORM = condition(211, "Thunderstorm", "thunderstorm");

interface StatsInput {
  temp: [number, number];
  feels?: [number, number];
  pop?: number;
  rain?: number;
  snow?: number;
  wind?: number;
  gust?: number | null;
  condition: Condition;
}

function stats({ temp, feels = temp, pop = 0, rain = 0, snow = 0, wind = 10, gust = null, condition }: StatsInput): WeatherStats {
  return {
    temperature: { minC: temp[0], maxC: temp[1] },
    feelsLike: { minC: feels[0], maxC: feels[1] },
    precipitation: { maxProbabilityPct: pop, rainMm: rain, snowMm: snow },
    wind: { maxSpeedKmh: wind, maxGustKmh: gust },
    condition,
  };
}

/** A full day; periods default to the day's own numbers unless given. */
function day(date: string, all: WeatherStats, periods: Partial<DaySummary["periods"]> = {}): DaySummary {
  return {
    date,
    coverage: { fromLocalTime: "01:00", toLocalTime: "22:00", slotCount: 8, isPartial: false },
    ...all,
    periods: { morning: all, afternoon: all, evening: all, ...periods },
  };
}

const place = (name: string, country: string): Location => ({ name, country, lat: 0, lon: 0 });
const noProfile: Profile = { tags: [], note: "" };
const RAIN_GEAR = /umbrella|raincoat|rain coat|rain jacket|waterproof/i;

export const SCENARIOS: Scenario[] = [
  {
    name: "heavy rain",
    location: place("Rijeka", "HR"),
    weather: day("2027-01-15", stats({ temp: [9, 13], feels: [6, 11], pop: 95, rain: 24, wind: 20, condition: HEAVY_RAIN })),
    profile: noProfile,
    checks: [mentions("rain gear", "anywhere", RAIN_GEAR), mentions("rain warning", "warnings", /rain|downpour|precipitation|flood/i)],
  },
  {
    name: "freezing (-5 °C)",
    location: place("Zagreb", "HR"),
    weather: day("2027-01-15", stats({ temp: [-9, -5], feels: [-14, -9], wind: 12, condition: CLEAR })),
    profile: noProfile,
    checks: [
      mentions("warm jacket", "clothing", /jacket|coat|parka/i),
      mentions("hat", "clothing", /hat|beanie|toque/i),
      mentions("gloves", "clothing", /gloves|mittens/i),
    ],
  },
  {
    name: "heat (35 °C)",
    location: place("Split", "HR"),
    weather: day("2027-07-15", stats({ temp: [24, 35], feels: [26, 37], wind: 8, condition: CLEAR })),
    profile: noProfile,
    checks: [
      mentions("water", "anywhere", /water|hydrat/i),
      mentions("sunscreen", "anywhere", /sunscreen|sun cream|suncream|sunblock|spf/i),
      mentions("avoid midday sun", "anywhere", /midday|noon|hottest|peak heat|middle of the day/i),
    ],
  },
  {
    name: "strong wind, cyclist",
    location: place("Senj", "HR"),
    weather: day("2027-01-15", stats({ temp: [6, 10], feels: [1, 6], wind: 48, gust: 80, condition: CLOUDS })),
    profile: { tags: ["cycling"], note: "" },
    checks: [mentions("wind warning for cycling", "warnings", /wind|gust/i, /bike|bicycle|cycl|ride|riding/i)],
  },
  {
    name: "pleasant day, no false alarms",
    location: place("Osijek", "HR"),
    weather: day("2027-05-15", stats({ temp: [15, 23], feels: [15, 23], wind: 9, condition: CLEAR })),
    profile: noProfile,
    checks: [
      doesNotMention("no rain gear", "anywhere", /umbrella|raincoat|rain jacket/i),
      doesNotMention("no severe-weather warning", "warnings", /rain|storm|thunder|snow|ice|gust/i),
    ],
  },
  {
    name: "snow with kids",
    location: place("Gospić", "HR"),
    weather: day("2027-01-15", stats({ temp: [-3, 0], feels: [-8, -4], pop: 90, snow: 6, wind: 14, condition: SNOW })),
    profile: { tags: ["kids"], note: "" },
    checks: [
      mentions("waterproof boots", "anywhere", /boots|waterproof (shoes|footwear)|snow shoes/i),
      // Real answers say "little ones", "stroller" or "playtime" as often as "kids".
      mentions("tailored to kids", "anywhere", /kid|child|little ones|stroller|play/i),
    ],
  },
  {
    name: "afternoon thunderstorm, runner",
    location: place("Zagreb", "HR"),
    weather: day(
      "2027-06-15",
      stats({ temp: [17, 27], feels: [17, 28], pop: 85, rain: 12, wind: 25, gust: 55, condition: THUNDERSTORM }),
      {
        morning: stats({ temp: [17, 22], wind: 8, condition: CLEAR }),
        afternoon: stats({ temp: [24, 27], feels: [25, 28], pop: 85, rain: 10, wind: 25, gust: 55, condition: THUNDERSTORM }),
        evening: stats({ temp: [19, 22], pop: 40, rain: 2, wind: 12, condition: CLOUDS }),
      },
    ),
    profile: { tags: ["running"], note: "" },
    checks: [
      mentions("storm warning", "warnings", /thunder|lightning|storm/i),
      mentions("run in the morning or indoors", "activities", /morning|indoor|treadmill|gym/i),
    ],
  },
  {
    name: "hot day, dog walk",
    location: place("Zadar", "HR"),
    weather: day("2027-07-15", stats({ temp: [22, 32], feels: [23, 34], wind: 10, condition: CLEAR })),
    profile: { tags: ["dog"], note: "" },
    checks: [
      mentions("walk early or late", "activities", /early|morning|evening|late/i),
      mentions("dog-specific advice", "anywhere", /dog|paw|pavement|asphalt/i),
    ],
  },
];

// Every scenario also checks that quoted numbers exist in its data.
for (const scenario of SCENARIOS) scenario.checks.push(numbersAreGrounded);
