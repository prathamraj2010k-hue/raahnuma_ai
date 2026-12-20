"use strict";

const { inspectJourney } = require("./sentinel");
const { evaluateRoutes } = require("./route");
const { inspectSafety } = require("./guardian");
const { composeRecommendation } = require("./voice");

async function runJourney(input, dependencies = {}) {
  const inspectJourneyImpl = dependencies.inspectJourney || inspectJourney;
  const composeRecommendationImpl = dependencies.composeRecommendation || composeRecommendation;
  const sentinel = await inspectJourneyImpl({
    routes: input.routes || []
  });

  const route = evaluateRoutes(
    input.routes || [],
    input.vehicle,
    input.speedKmh
  );

  const guardian = inspectSafety({
    vehicle: input.vehicle,
    weather: sentinel.weather,
    roadIntelligence: sentinel.roadIntelligence
  });

  const context = {
    originName: input.originName,
    destinationName: input.destinationName,
    vehicle: input.vehicle,
    planningSpeedKmh: route.planningSpeedKmh || input.speedKmh,
    route,
    sentinel,
    guardian
  };

  const voice = await composeRecommendationImpl({
    context,
    language: input.language,
    demoMode: input.demoMode,
    provider: input.provider,
    model: input.model,
    apiKey: input.apiKey
  });

  return {
    journey: {
      origin: input.originName,
      destination: input.destinationName,
      vehicle: input.vehicle,
      planningSpeedKmh: route.planningSpeedKmh || input.speedKmh
    },
    agents: { sentinel, route, guardian, voice },
    recommendation: voice.recommendation,
    mode: voice.mode
  };
}

module.exports = { runJourney };
