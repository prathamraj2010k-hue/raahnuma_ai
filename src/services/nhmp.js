"use strict";

const NHMP_API_BASE = "https://130.nhmp.gov.pk";
const NHMP_QUERY_URL =
  `${NHMP_API_BASE}/api/v1/travel-advisory/query?road=all`;

function normalizeCoordinate(lat, lon) {
  const latitude = Number(lat);
  const longitude = Number(lon);

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return null;
  }

  return { lat: latitude, lon: longitude };
}

function normalizeAdvisory(record, now = Date.now(), feedMode = "unknown") {
  if (!record || typeof record !== "object") return null;

  const expiresAt = record.expires_at || null;
  const publishedAt = record.published_at || null;
  const resolvedAt = record.resolved_at || null;

  const expiryTime = expiresAt ? Date.parse(expiresAt) : NaN;
  const publicationTime = publishedAt ? Date.parse(publishedAt) : NaN;

  const sampleTagged =
    typeof record.sample_tag === "string" &&
    /sample|demo|test/i.test(record.sample_tag);

  const sample = feedMode === "sample" || sampleTagged;

  return {
    id: record.id == null ? null : String(record.id),
    title: typeof record.title === "string" ? record.title : "Untitled advisory",
    category: typeof record.category === "string" ? record.category : "unknown",
    severity: typeof record.severity === "string" ? record.severity : "unknown",
    routeName: typeof record.route_name === "string" ? record.route_name : null,
    message: typeof record.message === "string" ? record.message : "",
    startLandmark: record.start_landmark || null,
    endLandmark: record.end_landmark || null,
    startKm: Number.isFinite(Number(record.start_km))
      ? Number(record.start_km)
      : null,
    endKm: Number.isFinite(Number(record.end_km))
      ? Number(record.end_km)
      : null,
    start: normalizeCoordinate(
      record.start_lat ?? record.start_coords?.[0],
      record.start_lng ?? record.start_coords?.[1]
    ),
    end: normalizeCoordinate(
      record.end_lat ?? record.end_coords?.[0],
      record.end_lng ?? record.end_coords?.[1]
    ),
    roadStatus: record.road_status || null,
    carriageway: record.carriageway || null,
    publishedAt,
    expiresAt,
    resolvedAt,
    active:
      Number.isFinite(expiryTime) &&
      expiryTime > now &&
      !resolvedAt,
    sample,
    eligibleForVerification:
      feedMode === "live" &&
      !sample &&
      Number.isFinite(publicationTime) &&
      Number.isFinite(expiryTime)
  };
}

async function fetchNHMPAdvisories({
  fetchImpl = globalThis.fetch,
  timeoutMs = 10000,
  now = Date.now()
} = {}) {
  const checkedAt = new Date(now).toISOString();

  if (typeof fetchImpl !== "function") {
    return {
      available: false,
      status: "unknown",
      feedMode: "unknown",
      advisories: [],
      message: "Fetch is unavailable in this runtime.",
      checkedAt
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(NHMP_QUERY_URL, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`NHMP returned HTTP ${response.status}.`);
    }

    const payload = await response.json();

    if (!payload || !Array.isArray(payload.advisories)) {
      throw new Error("NHMP returned an unexpected advisory response.");
    }

    const feedMode =
      payload.sample_mode === true
        ? "sample"
        : payload.sample_mode === false
          ? "live"
          : "unknown";

    const advisories = payload.advisories
      .map(record => normalizeAdvisory(record, now, feedMode))
      .filter(Boolean);

    return {
      available: true,
      status:
        feedMode === "sample"
          ? "sample_data"
          : feedMode === "live"
            ? "feed_available"
            : "mode_unconfirmed",
      feedMode,
      source: "National Highways & Motorway Police",
      sourceUrl: NHMP_QUERY_URL,
      checkedAt,
      route: payload.route || null,
      counters: payload.counters || null,
      advisories,
      activeCount: advisories.filter(item => item.active).length,
      sampleCount: advisories.filter(item => item.sample).length,
      message:
        feedMode === "sample"
          ? "NHMP endpoint is returning sample data. These records are not verified live incidents."
          : feedMode === "live"
            ? "NHMP reports live feed mode. Route and segment matching is still required."
            : "NHMP responded, but its sample/live mode is unconfirmed."
    };
  } catch (error) {
    return {
      available: false,
      status: "unknown",
      feedMode: "unknown",
      source: "National Highways & Motorway Police",
      sourceUrl: NHMP_QUERY_URL,
      checkedAt,
      advisories: [],
      activeCount: 0,
      sampleCount: 0,
      message:
        error.name === "AbortError"
          ? "NHMP request timed out."
          : "NHMP advisories could not be retrieved."
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  NHMP_API_BASE,
  normalizeAdvisory,
  fetchNHMPAdvisories
};
