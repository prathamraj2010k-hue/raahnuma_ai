"use strict";

const RaahnumaJourney = (() => {
  const $ = id => document.getElementById(id);

  async function post(url, body) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || "Request failed.");
    }

    return data;
  }

  async function geocode(query) {
    const data = await post("/api/geocode", { query });

    if (!data.results?.length) {
      throw new Error(`Location not found: ${query}`);
    }

    return data.results[0];
  }

  function setAgent(id, state) {
    const item = $(`agent-${id}`);
    if (!item) return;

    item.classList.remove("done", "failed");

    if (state === "done") item.classList.add("done");
    if (state === "failed") item.classList.add("failed");

    const label = item.querySelector(".agent-state");
    if (label) label.textContent = state.toUpperCase();
  }

  function resetAgents() {
    ["sentinel", "route", "guardian", "voice"].forEach(id => {
      setAgent(id, "waiting");
    });
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function display(value, suffix = "") {
    if (value === null || value === undefined || value === "") {
      return "Unknown";
    }

    return `${esc(value)}${suffix}`;
  }

  function markdownInline(value) {
    let text = esc(value);

    text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
    text = text.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/\*(.+?)\*/g, "<em>$1</em>");

    return text;
  }

  function renderMarkdown(value) {
    const source = String(value ?? "")
      .replace(/\\?<br\s*\/?>/gi, "\n")
      .replace(/\r\n?/g, "\n");

    const lines = source.split("\n");
    const output = [];

    function isTableSeparator(line) {
      return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
    }

    function tableCells(line) {
      return line.trim().replace(/^\|/, "").replace(/\|$/, "")
        .split("|").map(cell => cell.trim());
    }

    for (let i = 0; i < lines.length;) {
      const line = lines[i].trim();

      if (!line) {
        i++;
        continue;
      }

      if (line.startsWith("|") && i + 1 < lines.length &&
          isTableSeparator(lines[i + 1])) {
        const headers = tableCells(line);
        i += 2;

        let rows = "";
        while (i < lines.length && lines[i].trim().startsWith("|")) {
          const cells = tableCells(lines[i]);
          rows += "<tr>" + headers.map((_, index) =>
            `<td>${markdownInline(cells[index] || "")}</td>`
          ).join("") + "</tr>";
          i++;
        }

        output.push(
          "<div class=\"ai-table-wrap\"><table class=\"ai-table\"><thead><tr>" +
          headers.map(cell => `<th>${markdownInline(cell)}</th>`).join("") +
          "</tr></thead><tbody>" + rows + "</tbody></table></div>"
        );
        continue;
      }

      const heading = line.match(/^(#{1,3})\s+(.+)$/);
      if (heading) {
        const level = heading[1].length;
        output.push(`<h${level + 2}>${markdownInline(heading[2])}</h${level + 2}>`);
        i++;
        continue;
      }

      if (/^[-*]\s+/.test(line)) {
        let items = "";
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          items += `<li>${markdownInline(lines[i].trim().replace(/^[-*]\s+/, ""))}</li>`;
          i++;
        }
        output.push(`<ul>${items}</ul>`);
        continue;
      }

      if (/^\d+[.)]\s+/.test(line)) {
        let items = "";
        while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
          items += `<li>${markdownInline(lines[i].trim().replace(/^\d+[.)]\s+/, ""))}</li>`;
          i++;
        }
        output.push(`<ol>${items}</ol>`);
        continue;
      }

      if (line.startsWith(">")) {
        output.push(`<blockquote>${markdownInline(line.replace(/^>\s?/, ""))}</blockquote>`);
        i++;
        continue;
      }

      output.push(`<p>${markdownInline(line)}</p>`);
      i++;
    }

    return output.join("");
  }
  function renderReport(data) {
    if (!data || !data.agents) {
      throw new Error("The journey response is incomplete.");
    }

    const report = $("report-content");
    if (!report) {
      throw new Error("Report display element was not found.");
    }

    const journey = data.journey || {};
    const agents = data.agents;

    const routeAgent = agents.route || {};
    const sentinel = agents.sentinel || {};
    const guardian = agents.guardian || {};
    const voice = agents.voice || {};

    const route = routeAgent.recommended || null;
    const candidates = Array.isArray(routeAgent.routes)
      ? routeAgent.routes
      : [];

    const weather = sentinel.weather || {};
    const weatherPoints = Array.isArray(weather.points)
      ? weather.points
      : [];

    const summary = weather.summary || {};
    const road = sentinel.roadIntelligence || {};

    const reminders = Array.isArray(guardian.reminders)
      ? guardian.reminders
      : [];

    const incidents = Array.isArray(road.verifiedIncidents)
      ? road.verifiedIncidents
      : [];

    const sampleAdvisories = Array.isArray(road.sampleAdvisories)
      ? road.sampleAdvisories
      : [];

    const unverifiedAdvisories = Array.isArray(road.unverifiedAdvisories)
      ? road.unverifiedAdvisories
      : [];

    const sources = Array.isArray(road.sources)
      ? road.sources
      : [];

    const routeHtml = route
      ? `<div class="metric-row">
          <div class="metric">
            <strong>${display(route.distanceKm, " km")}</strong>
            <small>Route distance</small>
          </div>
          <div class="metric">
            <strong>${display(route.estimatedMinutes, " min")}</strong>
            <small>Planning ETA</small>
          </div>
          <div class="metric">
            <strong>${esc(candidates.length)}</strong>
            <small>Route candidates</small>
          </div>
        </div>
        <p>Planning speed: ${display(route.planningSpeedKmh, " km/h")}</p>
        <p>OSRM duration: ${display(route.osrmDurationMinutes, " min")}</p>
        <p>Ranking basis: ${esc(routeAgent.selectionBasis || "Not available")}.</p>
        <p>${esc(route.etaBasis || "ETA is an estimate based on distance and planning speed.")}</p>
        <p>${esc(routeAgent.disclaimer || "Planning estimate only. Follow posted speed limits.")}</p>`
      : `<p>${esc(routeAgent.message || "No route recommendation available.")}</p>`;

    const weatherHtml = weather.available
      ? `<p><strong>Source:</strong> ${esc(weather.source || "Open-Meteo")}</p>
         <p><strong>Observation:</strong> ${esc(weather.observationType || "Current conditions at sampled route points")}</p>
         <div class="metric-row">
           <div class="metric">
             <strong>${display(summary.minTemperatureC, " °C")}</strong>
             <small>Minimum temperature</small>
           </div>
           <div class="metric">
             <strong>${display(summary.maxTemperatureC, " °C")}</strong>
             <small>Maximum temperature</small>
           </div>
           <div class="metric">
             <strong>${display(summary.maxRainMm, " mm")}</strong>
             <small>Maximum sampled rain</small>
           </div>
         </div>
         <p>Maximum sampled wind: ${display(summary.maxWindSpeedKmh, " km/h")}</p>
         <h4>Route weather samples</h4>
         <ul>
           ${weatherPoints.map((point, index) => point.available
             ? `<li>
                 Sample ${index + 1}: ${display(point.temperatureC, " °C")},
                 rain ${display(point.rainMm, " mm")},
                 wind ${display(point.windSpeedKmh, " km/h")},
                 time ${display(point.observationTime)}
               </li>`
             : `<li>Sample ${index + 1}: ${esc(point.message || "Weather unavailable.")}</li>`
           ).join("")}
         </ul>`
      : `<p>Weather status: ${esc(weather.status || "unknown")}</p>
         <p>Current weather could not be verified at the sampled route points.</p>`;

    const roadHtml = `
      <p><strong>Road intelligence status:</strong> ${esc(road.status || "unknown")}</p>
      <p>${esc(road.message || "Road disruption information is not verified.")}</p>
      <p><strong>Verified incidents:</strong></p>
      ${incidents.length
        ? `<ul>${incidents.slice(0, 5).map(item =>
            `<li>${esc(typeof item === "string" ? item : item.title || item.description || "Verified incident")}</li>`
          ).join("")}</ul>`
        : "<p>No verified incidents are available from connected official feeds. This does not mean roads are clear.</p>"
      }
      <p><strong>Sample advisories (not verified):</strong></p>
      ${sampleAdvisories.length
        ? `<ul>${sampleAdvisories.slice(0, 5).map(item => `<li>${esc(item.title || item.message || "Sample advisory")}${item.routeName ? ` — ${esc(item.routeName)}` : ""}</li>`).join("")}</ul>`
        : "<p>No sample advisories returned.</p>"
      }
      <p><strong>Unverified advisories (route matching pending):</strong></p>
      ${unverifiedAdvisories.length
        ? `<ul>${unverifiedAdvisories.slice(0, 5).map(item => `<li>${esc(item.title || item.message || "Unverified advisory")}${item.routeName ? ` — ${esc(item.routeName)}` : ""}</li>`).join("")}</ul>`
        : "<p>No unverified advisories returned.</p>"
      }
      <p><strong>Official source connections:</strong></p>
      ${sources.length
        ? `<ul>${sources.map(source =>
            `<li>${esc(source.name || "Official source")}: ${esc(source.status || "unknown")}</li>`
          ).join("")}</ul>`
        : "<p>No official advisory sources are connected.</p>"
      }
    `;

    const safetyHtml = reminders.length
      ? `<ul>${reminders.map(item => `<li>${esc(item)}</li>`).join("")}</ul>`
      : "<p>No safety reminders were returned.</p>";

    const recommendation =
      data.recommendation ||
      voice.recommendation ||
      voice.message ||
      "No AI recommendation was returned.";

    report.innerHTML = `
      <div class="report-section">
        <h3>${esc(journey.origin || "Origin")} &rarr; ${esc(journey.destination || "Destination")}</h3>
        <p>Vehicle: ${esc(journey.vehicle || "car")} · Mode: ${esc(data.mode || "Not specified")}</p>
      </div>

      <div class="report-section">
        <h3>Route analysis</h3>
        ${routeHtml}
      </div>

      <div class="report-section">
        <h3>Sentinel · Weather intelligence</h3>
        ${weatherHtml}
      </div>

      <div class="report-section">
        <h3>Sentinel · Road intelligence</h3>
        ${roadHtml}
      </div>

      <div class="report-section">
        <h3>Guardian · Safety reminders</h3>
        ${safetyHtml}
        <p>${esc(guardian.disclaimer || "General safety information only.")}</p>
      </div>

      <div class="report-section">
        <h3>Voice · Journey recommendation</h3>
        <div class="ai-recommendation">${renderMarkdown(recommendation)}</div>
      </div>

      <div class="notice">
        Road disruption status is unknown unless verified information is explicitly available.
        No connected official road-advisory feed currently confirms clear road conditions.
        Always follow official instructions and posted speed limits.
      </div>
    `;

    setAgent("sentinel", "done");
    setAgent("route", routeAgent.status === "completed" ? "done" : "failed");
    setAgent("guardian", "done");
    setAgent("voice", "done");
  }

  async function run() {
    const originName = $("origin").value.trim();
    const destinationName = $("destination").value.trim();
    const language = $("language").value;
    const modeInput = document.querySelector('input[name="mode"]:checked');
    const provider = $("provider").value;
    const model = $("model").value.trim();
    const apiKey = $("api-key").value;
    const speedKmh = Number($("speed").value);
    const vehicle = "car";

    if (!modeInput) {
      throw new Error("Select Demo Mode or AI Mode.");
    }

    const mode = modeInput.value;

    if (!originName || !destinationName) {
      throw new Error("Enter both starting point and destination.");
    }

    if (originName.toLowerCase() === destinationName.toLowerCase()) {
      throw new Error("Starting point and destination must be different.");
    }

    if (!Number.isFinite(speedKmh) || speedKmh < 20 || speedKmh > 100) {
      throw new Error("Select a planning speed between 20 and 100 km/h.");
    }

    if (mode === "ai" && (!model || !apiKey)) {
      throw new Error("AI Mode requires a model ID and API key.");
    }

    resetAgents();

    const origin = await geocode(originName);
    const destination = await geocode(destinationName);

    if (window.RaahnumaMap?.showDirections) {
      RaahnumaMap.showDirections(originName, destinationName);
    }

    const result = await post("/api/journey", {
      origin,
      destination,
      originName,
      destinationName,
      vehicle,
      speedKmh,
      language,
      demoMode: mode === "demo",
      provider,
      model,
      apiKey
    });

    renderReport(result);
    return result;
  }

  return { run };
})();
