"use strict";

const NHMP_URL = "https://nhmp.gov.pk/";
const PDMA_URL = "https://pdma.gos.pk/";
const OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";

const { fetchNHMPAdvisories } = require("../services/nhmp");

function validPoint(point) {
  return point &&
    Number.isFinite(Number(point.lat)) &&
    Number.isFinite(Number(point.lon)) &&
    Math.abs(Number(point.lat)) <= 90 &&
    Math.abs(Number(point.lon)) <= 180;
}

function sampleRoutePoints(routes) {
  const coordinates = routes?.[0]?.geometry?.coordinates;
  if (!Array.isArray(coordinates) || !coordinates.length) return [];

  const indexes = [...new Set([
    0,
    Math.floor((coordinates.length - 1) / 2),
    coordinates.length - 1
  ])];

  return indexes.map(index => ({
    lat: Number(coordinates[index][1]),
    lon: Number(coordinates[index][0])
  })).filter(validPoint);
}

async function getWeather(point) {
  if (!validPoint(point)) {
    return { available: false, message: "Weather coordinates unavailable." };
  }

  const url = new URL(OPEN_METEO_URL);
  url.searchParams.set("latitude", String(point.lat));
  url.searchParams.set("longitude", String(point.lon));
  url.searchParams.set(
    "current",
    "temperature_2m,apparent_temperature,precipitation,rain,weather_code,wind_speed_10m,relative_humidity_2m"
  );
  url.searchParams.set("timezone", "auto");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error("Weather service returned an error.");

    const data = await response.json();
    const current = data.current;
    if (!current) throw new Error("Current weather is unavailable.");

    return {
      available: true,
      temperatureC: current.temperature_2m,
      feelsLikeC: current.apparent_temperature,
      precipitationMm: current.precipitation,
      rainMm: current.rain,
      windSpeedKmh: current.wind_speed_10m,
      humidityPercent: current.relative_humidity_2m,
      weatherCode: current.weather_code,
      observationTime: current.time,
      coordinates: { lat: Number(point.lat), lon: Number(point.lon) },
      source: "Open-Meteo",
      sourceUrl: "https://open-meteo.com/"
    };
  } catch (error) {
    return {
      available: false,
      message: error.name === "AbortError"
        ? "Weather request timed out."
        : "Weather could not be retrieved."
    };
  } finally {
    clearTimeout(timer);
  }
}

function buildRoadIntelligence(nhmp) {
  const advisories = Array.isArray(nhmp.advisories)
    ? nhmp.advisories
    : [];

  const activeAdvisories = advisories.filter(item => item.active);

  const sampleAdvisories = activeAdvisories.filter(item => item.sample);

  const unverifiedAdvisories = activeAdvisories.filter(
    item => !item.sample
  );

  let nhmpStatus = "not_connected";

  if (nhmp.available) {
    if (nhmp.feedMode === "sample") {
      nhmpStatus = "sample_data";
    } else if (nhmp.feedMode === "live") {
      nhmpStatus = "live_feed_route_matching_pending";
    } else {
      nhmpStatus = "mode_unconfirmed";
    }
  }

  let message = "NHMP road advisory feed is unavailable. Road conditions remain unknown.";

  if (nhmp.feedMode === "sample") {
    message = "NHMP is responding with sample advisories. They are displayed separately and are not verified road incidents.";
  } else if (nhmp.feedMode === "live") {
    message = "NHMP reports live feed mode, but route and road-segment matching has not been completed. No incidents are marked verified.";
  } else if (nhmp.available) {
    message = "NHMP responded, but live/sample mode is unconfirmed. Advisories remain unverified.";
  }

  return {
    status: nhmp.feedMode === "sample" ? "sample_data" : "unknown",
    feedMode: nhmp.feedMode || "unknown",
    feedStatus: nhmp.status || "unknown",
    verifiedIncidents: [],
    sampleAdvisories,
    unverifiedAdvisories,
    message,
    sources: [
      {
        name: "National Highways & Motorway Police",
        url: nhmp.sourceUrl || NHMP_URL,
        status: nhmpStatus,
        checkedAt: nhmp.checkedAt || null
      },
      {
        name: "PDMA Sindh",
        url: PDMA_URL,
        status: "not_connected"
      }
    ]
  };
}

async function inspectJourney({
  routes = [],
  nhmpFetcher = fetchNHMPAdvisories,
  weatherFetcher = getWeather
} = {}) {
  const points = sampleRoutePoints(routes);

  const [results, nhmp] = await Promise.all([
    Promise.all(points.map(weatherFetcher)),
    nhmpFetcher()
  ]);

  const available = results.filter(item => item.available);

  const weather = {
    available: available.length > 0,
    status: available.length
      ? "current_observations_available"
      : "unknown",
    source: "Open-Meteo",
    observationType: "Current conditions at sampled route points",
    points: results,
    summary: available.length ? {
      minTemperatureC: Math.min(...available.map(x => x.temperatureC)),
      maxTemperatureC: Math.max(...available.map(x => x.temperatureC)),
      maxRainMm: Math.max(...available.map(x => x.rainMm ?? 0)),
      maxWindSpeedKmh: Math.max(...available.map(x => x.windSpeedKmh ?? 0))
    } : null
  };

  return {
    agent: "Sentinel",
    status: "completed",
    weather,
    roadIntelligence: buildRoadIntelligence(nhmp),
    checkedAt: new Date().toISOString()
  };
}

module.exports = {
  inspectJourney,
  getWeather,
  sampleRoutePoints,
  buildRoadIntelligence
};