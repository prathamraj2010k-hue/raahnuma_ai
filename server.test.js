"use strict";

const { normalizeAdvisory, fetchNHMPAdvisories } = require("./src/services/nhmp");

const test = require("node:test");
const assert = require("node:assert/strict");

const { vehicleNotice, normalizeSpeed, evaluateRoutes } = require("./src/agents/route");
const { inspectSafety } = require("./src/agents/guardian");
const { sampleRoutePoints, inspectJourney } = require("./src/agents/sentinel");
const { composeRecommendation } = require("./src/agents/voice");
const { runJourney } = require("./src/agents/orchestrator");
const { journeyHandler, routeHandler } = require("./server");

test("car is the only supported vehicle", () => {
  assert.equal(vehicleNotice("car"), null);
  assert.match(vehicleNotice("bus"), /car journeys only/i);
  assert.match(vehicleNotice("motorcycle"), /car journeys only/i);
});

test("planning speed accepts valid values", () => {
  assert.equal(normalizeSpeed(50), 50);
  assert.equal(normalizeSpeed(20), 20);
  assert.equal(normalizeSpeed(100), 100);
  assert.equal(normalizeSpeed(undefined), 50);
});

test("planning speed rejects invalid values", () => {
  assert.throws(() => normalizeSpeed(0), /between 20 and 100/);
  assert.throws(() => normalizeSpeed(120), /between 20 and 100/);
  assert.throws(() => normalizeSpeed("fast"), /between 20 and 100/);
});

test("route ETA is calculated from distance and selected planning speed", () => {
  const result = evaluateRoutes([
    { id: 1, distanceMeters: 50000, durationSeconds: 3600 }
  ], "car", 50);

  assert.equal(result.recommended.distanceKm, 50);
  assert.equal(result.recommended.planningSpeedKmh, 50);
  assert.equal(result.recommended.estimatedMinutes, 60);
});

test("route candidates are ranked by planning ETA", () => {
  const result = evaluateRoutes([
    { id: 1, distanceMeters: 100000 },
    { id: 2, distanceMeters: 50000 }
  ], "car", 50);

  assert.equal(result.recommended.id, 2);
  assert.equal(result.routes[0].rank, 1);
});

test("route agent rejects unsupported vehicles", () => {
  const result = evaluateRoutes([], "bus", 50);
  assert.equal(result.status, "unavailable");
  assert.equal(result.routes.length, 0);
});

test("route agent rejects invalid route distances", () => {
  assert.throws(
    () => evaluateRoutes([{ distanceMeters: 0 }], "car", 50),
    /invalid distance/
  );
});

test("Sentinel samples start, middle and end of route geometry", () => {
  const points = sampleRoutePoints([{
    geometry: {
      coordinates: [
        [67, 24],
        [67.1, 24.1],
        [67.2, 24.2],
        [67.3, 24.3],
        [67.4, 24.4]
      ]
    }
  }]);

  assert.equal(points.length, 3);
  assert.deepEqual(points[0], { lat: 24, lon: 67 });
  assert.deepEqual(points[2], { lat: 24.4, lon: 67.4 });
});

test("Sentinel handles missing route geometry", () => {
  assert.deepEqual(sampleRoutePoints([]), []);
});

test("Guardian returns general safety reminders", () => {
  const result = inspectSafety({
    vehicle: "car",
    weather: { available: false },
    roadIntelligence: { status: "unknown" }
  });

  assert.equal(result.agent, "Guardian");
  assert.ok(result.reminders.length >= 4);
  assert.ok(result.reminders.some(item => /unknown/i.test(item)));
});

test("Guardian responds to rain reported by sampled weather", () => {
  const result = inspectSafety({
    vehicle: "car",
    weather: {
      available: true,
      points: [{ available: true, rainMm: 2, precipitationMm: 2 }]
    },
    roadIntelligence: { status: "unknown" }
  });

  assert.ok(result.reminders.some(item => /precipitation/i.test(item)));
});

test("Journey endpoint rejects non-car requests before routing", async () => {
  await assert.rejects(
    journeyHandler({
      vehicle: "bus",
      origin: { lat: 24, lon: 67 },
      destination: { lat: 25, lon: 68 },
      originName: "A",
      destinationName: "B"
    }),
    error => error.code === "CAR_ONLY"
  );
});

test("Journey endpoint rejects invalid speed before routing", async () => {
  await assert.rejects(
    journeyHandler({
      vehicle: "car",
      speedKmh: 150,
      origin: { lat: 24, lon: 67 },
      destination: { lat: 25, lon: 68 },
      originName: "A",
      destinationName: "B"
    }),
    error => error.code === "INVALID_SPEED"
  );
});

test("Route endpoint rejects non-car requests before external routing", async () => {
  await assert.rejects(
    routeHandler({
      vehicle: "motorcycle",
      origin: { lat: 24, lon: 67 },
      destination: { lat: 25, lon: 68 }
    }),
    error => error.code === "CAR_ONLY"
  );
});

test("NHMP sample records are never eligible for verification", () => {
  const item = normalizeAdvisory({
    id: 1,
    route_name: "N-5",
    sample_tag: "Sample",
    published_at: "2026-12-20T08:00:00+05:00",
    expires_at: "2026-12-20T12:00:00+05:00"
  }, Date.parse("2026-12-20T09:00:00+05:00"), "sample");

  assert.equal(item.sample, true);
  assert.equal(item.active, true);
  assert.equal(item.eligibleForVerification, false);
});

test("NHMP records without explicit live mode remain unverified", () => {
  const item = normalizeAdvisory({
    id: 2,
    route_name: "N-5",
    published_at: "2026-12-20T08:00:00Z",
    expires_at: "2026-12-20T12:00:00Z"
  }, Date.parse("2026-12-20T09:00:00Z"), "unknown");

  assert.equal(item.sample, false);
  assert.equal(item.eligibleForVerification, false);
});

test("NHMP expired advisories are inactive", () => {
  const item = normalizeAdvisory({
    id: 3,
    published_at: "2026-12-19T08:00:00Z",
    expires_at: "2026-12-19T09:00:00Z"
  }, Date.parse("2026-12-20T09:00:00Z"), "live");

  assert.equal(item.active, false);
});

test("NHMP resolved advisories are inactive", () => {
  const item = normalizeAdvisory({
    id: 4,
    published_at: "2026-12-20T08:00:00Z",
    expires_at: "2026-12-20T12:00:00Z",
    resolved_at: "2026-12-20T08:30:00Z"
  }, Date.parse("2026-12-20T09:00:00Z"), "live");

  assert.equal(item.active, false);
});

test("NHMP API sample mode is detected", async () => {
  const result = await fetchNHMPAdvisories({
    now: Date.parse("2026-12-20T09:00:00Z"),
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        sample_mode: true,
        advisories: [{
          id: 5,
          sample_tag: "Sample",
          published_at: "2026-12-20T08:00:00Z",
          expires_at: "2026-12-20T12:00:00Z"
        }]
      })
    })
  });

  assert.equal(result.available, true);
  assert.equal(result.status, "sample_data");
  assert.equal(result.feedMode, "sample");
  assert.equal(result.sampleCount, 1);
});

test("NHMP API without explicit mode remains unconfirmed", async () => {
  const result = await fetchNHMPAdvisories({
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ advisories: [] })
    })
  });

  assert.equal(result.available, true);
  assert.equal(result.status, "mode_unconfirmed");
  assert.equal(result.feedMode, "unknown");
});

test("NHMP API failure returns unknown instead of clear", async () => {
  const result = await fetchNHMPAdvisories({
    fetchImpl: async () => {
      throw new Error("Network unavailable");
    }
  });

  assert.equal(result.available, false);
  assert.equal(result.status, "unknown");
  assert.deepEqual(result.advisories, []);
});


test("Sentinel exposes NHMP sample advisories separately", async () => {
  const result = await inspectJourney({
    routes: [],
    weatherFetcher: async () => ({ available: false }),
    nhmpFetcher: async () => ({
      available: true,
      status: "sample_data",
      feedMode: "sample",
      sourceUrl: "https://130.nhmp.gov.pk/",
      advisories: [{
        id: "sample-1",
        active: true,
        sample: true,
        eligibleForVerification: false
      }]
    })
  });

  assert.equal(result.roadIntelligence.status, "sample_data");
  assert.equal(result.roadIntelligence.sampleAdvisories.length, 1);
  assert.equal(result.roadIntelligence.verifiedIncidents.length, 0);
});

test("Sentinel never verifies live advisories before route matching", async () => {
  const result = await inspectJourney({
    routes: [],
    weatherFetcher: async () => ({ available: false }),
    nhmpFetcher: async () => ({
      available: true,
      status: "feed_available",
      feedMode: "live",
      advisories: [{
        id: "live-1",
        active: true,
        sample: false,
        eligibleForVerification: true
      }]
    })
  });

  assert.equal(result.roadIntelligence.status, "unknown");
  assert.equal(
    result.roadIntelligence.sources[0].status,
    "live_feed_route_matching_pending"
  );
  assert.equal(result.roadIntelligence.unverifiedAdvisories.length, 1);
  assert.equal(result.roadIntelligence.verifiedIncidents.length, 0);
});

test("Sentinel keeps road status unknown when NHMP is unavailable", async () => {
  const result = await inspectJourney({
    routes: [],
    weatherFetcher: async () => ({ available: false }),
    nhmpFetcher: async () => ({
      available: false,
      status: "unknown",
      feedMode: "unknown",
      advisories: []
    })
  });

  assert.equal(result.roadIntelligence.status, "unknown");
  assert.equal(result.roadIntelligence.verifiedIncidents.length, 0);
  assert.equal(result.roadIntelligence.sources[0].status, "not_connected");
});


test("Voice returns AI recommendation when injected provider succeeds", async () => {
  const result = await composeRecommendation({
    context: {
      originName: "Karachi",
      destinationName: "Sanghar",
      vehicle: "car",
      sentinel: { weather: { available: false } }
    },
    language: "en",
    demoMode: false,
    provider: "groq",
    model: "test-model",
    apiKey: "test-key",
    askAIImpl: async () => "Test AI recommendation"
  });

  assert.equal(result.status, "completed");
  assert.equal(result.mode, "ai");
  assert.equal(result.recommendation, "Test AI recommendation");
});

test("Voice uses rule-based fallback when AI provider fails", async () => {
  const result = await composeRecommendation({
    context: {
      originName: "Karachi",
      destinationName: "Sanghar",
      vehicle: "car",
      sentinel: { weather: { available: false } }
    },
    language: "en",
    demoMode: false,
    provider: "groq",
    model: "test-model",
    apiKey: "test-key",
    askAIImpl: async () => {
      throw new Error("Simulated provider failure");
    }
  });

  assert.equal(result.status, "degraded");
  assert.equal(result.mode, "fallback");
  assert.match(result.recommendation, /Karachi to Sanghar/);
  assert.match(result.recommendation, /rule-based fallback/i);
  assert.doesNotMatch(result.recommendation, /Demo Mode: no AI provider was contacted/);
});

test("Voice demo mode does not call the AI provider", async () => {
  let providerCalled = false;

  const result = await composeRecommendation({
    context: {
      originName: "Karachi",
      destinationName: "Sanghar",
      vehicle: "car",
      sentinel: { weather: { available: false } }
    },
    language: "en",
    demoMode: true,
    askAIImpl: async () => {
      providerCalled = true;
      throw new Error("Provider should not be called in demo mode");
    }
  });

  assert.equal(result.status, "completed");
  assert.equal(result.mode, "demo");
  assert.equal(providerCalled, false);
  assert.match(result.recommendation, /Demo Mode: no AI provider was contacted/);
});


test("Orchestrator preserves Voice fallback status in journey response", async () => {
  const result = await runJourney({
    originName: "Karachi",
    destinationName: "Sanghar",
    vehicle: "car",
    speedKmh: 50,
    routes: [],
    language: "en",
    demoMode: false
  }, {
    inspectJourney: async () => ({
      weather: { available: false },
      roadIntelligence: {
        status: "unknown",
        verifiedIncidents: [],
        unverifiedAdvisories: [],
        activeSampleAdvisories: [],
        sources: []
      }
    }),
    composeRecommendation: async () => ({
      agent: "Voice",
      status: "degraded",
      mode: "fallback",
      recommendation: "Rule-based fallback recommendation."
    })
  });

  assert.equal(result.agents.voice.status, "degraded");
  assert.equal(result.agents.voice.mode, "fallback");
  assert.equal(result.mode, "fallback");
  assert.equal(result.recommendation, "Rule-based fallback recommendation.");
  assert.equal(result.journey.origin, "Karachi");
  assert.equal(result.journey.destination, "Sanghar");
});
