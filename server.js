"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const { PROVIDERS } = require("./src/services/ai-provider");
const { runJourney } = require("./src/agents/orchestrator");
const { vehicleNotice, normalizeSpeed } = require("./src/agents/route");

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");

function loadEnv() {
  const file = path.join(ROOT, ".env");
  if (!fs.existsSync(file)) return;

  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || match[1] in process.env) continue;

    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) value = value.slice(1, -1);

    process.env[match[1]] = value;
  }
}

loadEnv();

const PORT = Number(process.env.PORT || 8787);
const OSRM = "https://router.project-osrm.org";
const NOMINATIM = "https://nominatim.openstreetmap.org";

function send(res, status, data, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    ...headers
  });
  res.end(JSON.stringify(data));
}

function fail(message, status = 400, code = "REQUEST_FAILED") {
  return Object.assign(new Error(message), { status, code });
}

function readBody(req, maxBytes = 32768) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let size = 0;

    req.on("data", chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(fail("Request body too large.", 413));
        req.destroy();
        return;
      }
      raw += chunk;
    });

    req.on("end", () => {
      try {
        resolve(JSON.parse(raw || "{}"));
      } catch {
        reject(fail("Invalid JSON body.", 400));
      }
    });

    req.on("error", reject);
  });
}

function validCoord(point) {
  return point &&
    Number.isFinite(Number(point.lat)) &&
    Number.isFinite(Number(point.lon)) &&
    Math.abs(Number(point.lat)) <= 90 &&
    Math.abs(Number(point.lon)) <= 180;
}

async function fetchTimed(url, options = {}, ms = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw fail("External service timed out.", 504);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function geocodeHandler(query) {
  if (typeof query !== "string" || query.trim().length < 2 || query.length > 160) {
    throw fail("Enter a location with at least 2 characters.");
  }

  const url = `${NOMINATIM}/search?format=jsonv2&limit=5&countrycodes=pk&q=${encodeURIComponent(query.trim())}`;

  const response = await fetchTimed(url, {
    headers: {
      "User-Agent": "RaahnumaAI/1.0",
      "Accept-Language": "en"
    }
  });

  if (!response.ok) throw fail("Place search is unavailable.", 502);

  const rows = await response.json();

  return rows.map(row => ({
    name: String(row.display_name || "").slice(0, 220),
    lat: Number(row.lat),
    lon: Number(row.lon)
  })).filter(validCoord);
}

async function routeHandler(body) {
  const { origin, destination, vehicle = "car" } = body;

  if (vehicle !== "car") {
    throw fail(vehicleNotice(vehicle), 422, "CAR_ONLY");
  }

  if (!validCoord(origin) || !validCoord(destination)) {
    throw fail("Valid origin and destination coordinates are required.");
  }

  const coords =
    `${Number(origin.lon)},${Number(origin.lat)};` +
    `${Number(destination.lon)},${Number(destination.lat)}`;

  const url = `${OSRM}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true&alternatives=true`;

  const response = await fetchTimed(url, {
    headers: { "User-Agent": "RaahnumaAI/1.0" }
  });

  if (!response.ok) throw fail("Routing service unavailable.", 502);

  const data = await response.json();

  if (data.code !== "Ok" || !data.routes?.length) {
    throw fail("No drivable route found.", 404);
  }

  return {
    provider: "OSRM",
    vehicle: "car",
    routes: data.routes.slice(0, 3).map((route, index) => ({
      id: index + 1,
      distanceMeters: Math.round(route.distance),
      durationSeconds: Math.round(route.duration),
      geometry: route.geometry,
      steps: (route.legs || [])
        .flatMap(leg => leg.steps || [])
        .slice(0, 80)
        .map(step => ({
          instruction:
            step.maneuver?.type === "depart" ? "Start" :
            step.maneuver?.type === "arrive" ? "Arrive at destination" :
            [step.maneuver?.modifier, step.name].filter(Boolean).join(" ") || "Continue",
          distanceMeters: Math.round(step.distance || 0),
          road: step.name || ""
        }))
    }))
  };
}

async function journeyHandler(body) {
  const {
    origin,
    destination,
    originName,
    destinationName,
    vehicle = "car",
    language = "en",
    demoMode = true,
    provider = "groq",
    model,
    apiKey,
    speedKmh = 50
  } = body;

  if (vehicle !== "car") {
    throw fail(vehicleNotice(vehicle), 422, "CAR_ONLY");
  }

  if (!validCoord(origin) || !validCoord(destination)) {
    throw fail("Valid origin and destination coordinates are required.");
  }

  if (
    ![originName, destinationName].every(
      value => typeof value === "string" && value.trim() && value.length <= 180
    )
  ) {
    throw fail("Journey names are required.");
  }

  if (!["en", "ur", "roman"].includes(language)) {
    throw fail("Unsupported language.");
  }

  if (typeof demoMode !== "boolean") {
    throw fail("Invalid mode selection.");
  }

  if (!Object.hasOwn(PROVIDERS, provider)) {
    throw fail("Unsupported AI provider.");
  }

  let planningSpeed;
  try {
    planningSpeed = normalizeSpeed(speedKmh);
  } catch (error) {
    throw fail(error.message, 400, "INVALID_SPEED");
  }

  const result = await routeHandler({ origin, destination, vehicle: "car" });

  return runJourney({
    origin,
    destination,
    originName: originName.trim(),
    destinationName: destinationName.trim(),
    vehicle: "car",
    speedKmh: planningSpeed,
    language,
    routes: result.routes,
    demoMode,
    provider,
    model: model || PROVIDERS[provider].defaultModel,
    apiKey: typeof apiKey === "string" ? apiKey : ""
  });
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

async function handle(req, res) {
  let url;

  try {
    url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  } catch {
    return send(res, 400, { error: "Invalid URL." });
  }

  try {
    if (req.method === "GET" && url.pathname === "/healthz") {
      return send(res, 200, {
        ok: true,
        application: "Raahnuma AI",
        agents: ["Sentinel", "Route", "Guardian", "Voice"],
        vehicleSupport: ["car"],
        routing: "OSRM",
        map: "Google Maps iframe",
        weather: "Open-Meteo route samples",
        roadIntelligence: "Official sources not yet connected",
        database: false
      });
    }

    if (req.method === "GET" && url.pathname === "/api/config") {
      return send(res, 200, {
        providers: Object.entries(PROVIDERS).map(([id, value]) => ({
          id,
          defaultModel: value.defaultModel
        })),
        demoModeAvailable: true,
        groqConfigured: Boolean(process.env.GROQ_API_KEY),
        mapProvider: "Google Maps iframe",
        routingProvider: "OSRM",
        weatherProvider: "Open-Meteo",
        vehicleSupport: ["car"],
        planningSpeedRangeKmh: { min: 20, max: 100, default: 50 },
        database: false
      });
    }

    if (req.method === "POST" && url.pathname === "/api/geocode") {
      const body = await readBody(req);
      return send(res, 200, { results: await geocodeHandler(body.query) });
    }

    if (req.method === "POST" && url.pathname === "/api/route") {
      return send(res, 200, await routeHandler(await readBody(req)));
    }

    if (req.method === "POST" && url.pathname === "/api/journey") {
      return send(res, 200, await journeyHandler(await readBody(req)));
    }

    if (req.method === "POST" && url.pathname === "/api/ai-explain") {
      return send(res, 410, {
        error: "Use the new /api/journey endpoint."
      });
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      return send(res, 405, { error: "Method not allowed." });
    }

    let requested;

    try {
      requested = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
    } catch {
      return send(res, 400, { error: "Invalid path." });
    }

    const file = path.resolve(PUBLIC, `.${requested}`);

    if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) {
      return send(res, 403, { error: "Forbidden." });
    }

    fs.readFile(file, (error, data) => {
      if (error) return send(res, 404, { error: "Not found." });

      res.writeHead(200, {
        "Content-Type": MIME[path.extname(file)] || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin"
      });

      if (req.method === "HEAD") return res.end();
      res.end(data);
    });
  } catch (error) {
    if (res.headersSent) return;

    send(res, error.status || 500, {
      error: error.message || "Unexpected server error.",
      code: error.code || "REQUEST_FAILED"
    });
  }
}

if (require.main === module) {
  http.createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) send(res, 500, { error: "Internal server error." });
    });
  }).listen(PORT, () => {
    console.log(`Raahnuma AI listening on http://localhost:${PORT}`);
  });
}

function vercelHandler(req, res) {
  handle(req, res).catch(error => {
    if (res.headersSent) return;

    send(res, error.status || 500, {
      error: error.message || "Unexpected server error.",
      code: error.code || "REQUEST_FAILED"
    });
  });
}

module.exports = Object.assign(vercelHandler, {
  handle,
  routeHandler,
  geocodeHandler,
  journeyHandler,
  vehicleNotice
});
