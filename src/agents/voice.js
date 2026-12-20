"use strict";

function buildCompactEvidence(context = {}) {
  const route = context.route || {};
  const recommended = route.recommended || {};
  const candidates = Array.isArray(route.routes) ? route.routes : [];
  const sentinel = context.sentinel || {};
  const weather = sentinel.weather || {};
  const summary = weather.summary || {};
  const road = sentinel.roadIntelligence || {};
  const guardian = context.guardian || {};

  const routeSummary = item => ({
    rank: item.rank ?? null,
    name: item.name ?? null,
    distanceKm: item.distanceKm ?? null,
    estimatedMinutes: item.estimatedMinutes ?? null,
    osrmDurationMinutes: item.osrmDurationMinutes ?? null,
    planningSpeedKmh: item.planningSpeedKmh ?? null
  });

  return {
    journey: {
      origin: context.originName ?? null,
      destination: context.destinationName ?? null,
      vehicle: context.vehicle ?? "car",
      planningSpeedKmh: context.planningSpeedKmh ?? route.planningSpeedKmh ?? null
    },
    routes: {
      status: route.status ?? "unknown",
      selectionBasis: route.selectionBasis ?? null,
      recommended: routeSummary(recommended),
      candidates: candidates.slice(0, 3).map(routeSummary),
      disclaimer: route.disclaimer ?? null
    },
    weather: {
      available: weather.available === true,
      status: weather.status ?? "unknown",
      source: weather.source ?? null,
      observationType: weather.observationType ?? null,
      summary: weather.available ? {
        minTemperatureC: summary.minTemperatureC ?? null,
        maxTemperatureC: summary.maxTemperatureC ?? null,
        maxRainMm: summary.maxRainMm ?? null,
        maxWindSpeedKmh: summary.maxWindSpeedKmh ?? null
      } : null,
      sampledPoints: (Array.isArray(weather.points) ? weather.points : [])
        .slice(0, 3)
        .map(point => ({
          available: point.available === true,
          temperatureC: point.temperatureC ?? null,
          feelsLikeC: point.feelsLikeC ?? null,
          precipitationMm: point.precipitationMm ?? null,
          rainMm: point.rainMm ?? null,
          windSpeedKmh: point.windSpeedKmh ?? null,
          humidityPercent: point.humidityPercent ?? null,
          weatherCode: point.weatherCode ?? null,
          observationTime: point.observationTime ?? null,
          message: point.available ? null : (point.message ?? "Unknown")
        }))
    },
    roadIntelligence: {
      status: road.status ?? "unknown",
      verifiedIncidents: Array.isArray(road.verifiedIncidents)
        ? road.verifiedIncidents.slice(0, 3)
        : [],
      message: road.message ?? "Road status is unknown.",
      sources: (Array.isArray(road.sources) ? road.sources : [])
        .map(source => ({
          name: source.name ?? null,
          status: source.status ?? "unknown"
        }))
    },
    safety: {
      reminders: Array.isArray(guardian.reminders)
        ? guardian.reminders.slice(0, 8)
        : [],
      disclaimer: guardian.disclaimer ?? null
    }
  };
}


const { askAI } = require("../services/ai-provider");

const languageNames = {
  en: "English",
  ur: "Urdu",
  roman: "Roman Urdu"
};

function demoVoice(context, language) {
  const name = languageNames[language] || "English";
  const route = context.route?.recommended;
  const weather = context.sentinel?.weather;

  const routeText = route
    ? `${route.distanceKm} km, planning ETA approximately ${route.estimatedMinutes} minutes`
    : "A verified vehicle-specific route is unavailable.";

  const weatherSummary = weather?.summary;
  const weatherText = weather?.available
    ? `${weatherSummary.minTemperatureC}–${weatherSummary.maxTemperatureC}°C, maximum sampled wind ${weatherSummary.maxWindSpeedKmh} km/h`
    : "Current weather information is unavailable.";

  const messages = {
    en: [
      `Journey: ${context.originName} to ${context.destinationName}.`,
      `Vehicle: ${context.vehicle}.`,
      `Route information: ${routeText}.`,
      `Destination weather: ${weatherText}.`,
      "Live traffic and verified road closures are not connected.",
      "Review the Guardian safety reminders and official local information before travelling.",
      "Demo Mode: no AI provider was contacted."
    ],
    roman: [
      `Safar: ${context.originName} se ${context.destinationName}.`,
      `Vehicle: ${context.vehicle}.`,
      `Route information: ${routeText}.`,
      `Destination weather: ${weatherText}.`,
      "Live traffic aur verified road closures ka data connected nahi hai.",
      "Safar se pehle Guardian ki safety reminders aur official local information check karein.",
      "Demo Mode: kisi AI provider ko call nahi kiya gaya."
    ],
    ur: [
      `سفر: ${context.originName} سے ${context.destinationName}۔`,
      `گاڑی: ${context.vehicle}۔`,
      `راستے کی معلومات: ${routeText}۔`,
      `منزل کا موسم: ${weatherText}۔`,
      "لائیو ٹریفک اور تصدیق شدہ سڑکوں کی بندش کا ڈیٹا دستیاب نہیں ہے۔",
      "سفر سے پہلے حفاظتی ہدایات اور سرکاری مقامی معلومات دیکھیں۔",
      "ڈیمو موڈ: کسی AI سروس کو استعمال نہیں کیا گیا۔"
    ]
  };

  return messages[language] || messages.en;
}

async function composeRecommendation({
  context,
  language,
  demoMode,
  provider,
  model,
  apiKey,
  askAIImpl = askAI
}) {
  if (demoMode) {
    return {
      agent: "Voice",
      status: "completed",
      mode: "demo",
      recommendation: demoVoice(context, language).join("\n")
    };
  }

  const prompt = [
    `Respond in ${languageNames[language] || "English"}.`,
    "Prepare a concise, professional journey recommendation using Markdown.",
    "Use headings, short paragraphs, bold labels and bullet lists only. NEVER create tables.",
    "Never output HTML tags, <br> tags, or escaped table separators.",
    "Do not invent missing data or claim live traffic coverage.",
    "Clearly distinguish planning ETA from OSRM duration.",
    "Planning speed is a calculation assumption, NOT a driving recommendation. Never tell the user to maintain that speed.",
    "Weather samples describe observed conditions at sampled points and times only. Do not predict future weather or promise that no delays will occur.",
    "Never describe the road as clear unless verified official road data explicitly confirms it.",
    "If road intelligence is unknown, clearly say it is unknown.",
    JSON.stringify(buildCompactEvidence(context))
  ].join("\n\n");

  try {
    const recommendation = await askAIImpl({
      provider,
      model,
      apiKey,
      prompt
    });

    return {
      agent: "Voice",
      status: "completed",
      mode: "ai",
      recommendation
    };
  } catch {
    return {
      agent: "Voice",
      status: "degraded",
      mode: "fallback",
      recommendation: [
        ...demoVoice(context, language).slice(0, -1),
        "AI provider unavailable. Showing a rule-based fallback, not an AI-generated recommendation."
      ].join("\n")
    };
  }
}

module.exports = { composeRecommendation };