"use strict";

function vehicleNotice(vehicle) {
  return vehicle === "car"
    ? null
    : "Raahnuma AI currently supports car journeys only.";
}

function normalizeSpeed(speedKmh) {
  const speed = Number(speedKmh ?? 50);
  if (!Number.isFinite(speed) || speed < 20 || speed > 100) {
    throw new Error("Planning speed must be between 20 and 100 km/h.");
  }
  return speed;
}

function evaluateRoutes(routes, vehicle = "car", speedKmh = 50) {
  if (vehicle !== "car") {
    return {
      agent: "Route",
      status: "unavailable",
      vehicle,
      message: vehicleNotice(vehicle),
      routes: []
    };
  }

  if (!Array.isArray(routes) || !routes.length) {
    return {
      agent: "Route",
      status: "unavailable",
      message: "No route candidates were returned.",
      routes: []
    };
  }

  const speed = normalizeSpeed(speedKmh);

  const ranked = routes.map(route => {
    const distanceMeters = Number(route.distanceMeters);
    if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) {
      throw new Error("A route has invalid distance data.");
    }

    const distanceKm = distanceMeters / 1000;
    const estimatedMinutes = Math.ceil((distanceKm / speed) * 60);

    return {
      ...route,
      distanceKm: Number(distanceKm.toFixed(1)),
      planningSpeedKmh: speed,
      estimatedMinutes,
      etaBasis: "Distance divided by user-selected planning speed",
      osrmDurationMinutes: Number.isFinite(Number(route.durationSeconds))
        ? Math.round(Number(route.durationSeconds) / 60)
        : null
    };
  }).sort((a, b) => a.estimatedMinutes - b.estimatedMinutes);

  const rankedRoutes = ranked.map((route, index) => ({
    ...route,
    rank: index + 1
  }));

  return {
    agent: "Route",
    status: "completed",
    selectionBasis: "Estimated travel time using selected planning speed",
    planningSpeedKmh: speed,
    disclaimer: "Planning estimate only, not a legal speed limit or a driving instruction. Always obey posted limits and road conditions.",
    routes: rankedRoutes,
    recommended: rankedRoutes[0]
  };
}

module.exports = { evaluateRoutes, vehicleNotice, normalizeSpeed };