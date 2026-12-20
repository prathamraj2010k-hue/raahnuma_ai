"use strict";

function inspectSafety({ vehicle = "car", weather, roadIntelligence } = {}) {
  const reminders = [
    "Follow posted road signs, speed limits and official instructions.",
    "Never use a phone while operating a vehicle.",
    "Use required seat belts and appropriate safety equipment.",
    "Check official travel advisories before departure."
  ];

  const points = weather?.points || [];
  const wetConditions = points.some(point =>
    point.available && (
      Number(point.rainMm) > 0 ||
      Number(point.precipitationMm) > 0
    )
  );

  const highWind = points.some(point =>
    point.available && Number(point.windSpeedKmh) >= 35
  );

  if (wetConditions) {
    reminders.push("Precipitation is currently reported at one or more sampled route points. Allow additional travel time and follow local guidance.");
  }

  if (highWind) {
    reminders.push("Elevated wind is currently reported at one or more sampled route points. Check conditions and official guidance.");
  }

  if (!weather?.available) {
    reminders.push("Route weather could not be verified. Check current local conditions before travel.");
  }

  if (roadIntelligence?.status !== "verified") {
    reminders.push("Road disruption status is unknown because no verified route-matched advisory feed is connected.");
  }

  return {
    agent: "Guardian",
    status: "completed",
    vehicle,
    reminders,
    disclaimer: "General safety information only. This system is not emergency dispatch and does not replace official instructions."
  };
}

module.exports = { inspectSafety };