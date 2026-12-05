import { GetDestinationWeatherResponse } from "@workspace/api-zod";
import { airportCoordinates } from "./travel-airports";
import { cached, numberOrNull, providerJson, record, TravelError, validDate } from "./travel-provider";

export async function destinationWeather(airport: string, units: "celsius" | "fahrenheit") {
  return cached(`weather:${airport}:${units}`, 30 * 60_000, async () => {
    const [lat, lon] = airportCoordinates[airport];
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({
      latitude: String(lat), longitude: String(lon), timezone: "auto",
      current: "temperature_2m,weather_code",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
      forecast_days: "7", temperature_unit: units,
    }).toString();
    const raw = record(await providerJson(url, "weather"));
    const current = record(raw.current);
    const daily = record(raw.daily);
    const unit = record(raw.current_units);
    if (typeof raw.timezone !== "string" || typeof current.time !== "string" ||
      !Array.isArray(daily.time) || daily.time.length !== 7 ||
      !daily.time.every((date) => typeof date === "string" && validDate(date)) ||
      !["temperature_2m_max", "temperature_2m_min", "precipitation_probability_max", "weather_code"].every((key) => Array.isArray(daily[key]) && daily[key].length === 7) ||
      unit.temperature_2m !== (units === "celsius" ? "°C" : "°F")) {
      throw new TravelError(502, "provider_error", "Weather data was incomplete. Please retry in a minute.");
    }
    const values = (key: string) => daily[key] as unknown[];
    return GetDestinationWeatherResponse.parse({
      airport, timezone: raw.timezone, retrievedAt: new Date().toISOString(),
      currentTime: current.time, temperature: numberOrNull(current.temperature_2m),
      weatherCode: numberOrNull(current.weather_code), temperatureUnit: unit.temperature_2m,
      days: daily.time.map((date, i) => ({
        date, high: numberOrNull(values("temperature_2m_max")[i]), low: numberOrNull(values("temperature_2m_min")[i]),
        rainProbability: numberOrNull(values("precipitation_probability_max")[i]), weatherCode: numberOrNull(values("weather_code")[i]),
      })),
    });
  });
}
