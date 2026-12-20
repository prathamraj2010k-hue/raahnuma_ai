"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const preferences = RaahnumaSettings.load();

  $("provider").value = preferences.provider;
  $("model").value = preferences.model;
  $("language").value = preferences.language;

  const models = {
    groq: "openai/gpt-oss-120b",
    openai: "gpt-4.1-mini",
    gemini: "gemini-2.5-flash",
    anthropic: "claude-3-5-haiku-latest"
  };

  $("provider").addEventListener("change", () => {
    $("model").value = models[$("provider").value];
  });

  document.querySelectorAll('input[name="mode"]').forEach(input => {
    input.addEventListener("change", () => {
      $("ai-settings").classList.toggle(
        "hidden",
        document.querySelector('input[name="mode"]:checked').value !== "ai"
      );
    });
  });

  $("journey-form").addEventListener("submit", async event => {
    event.preventDefault();

    const button = $("plan");
    button.disabled = true;
    button.textContent = "Analysing journey...";
    $("status").className = "status";
    $("status").textContent = "Checking locations and coordinating agents...";
    $("report-content").textContent = "Journey analysis in progress...";

    try {
      await RaahnumaJourney.run();

      $("status").className = "status good";
      $("status").textContent = "Journey analysis completed.";
      RaahnumaSettings.save({
        provider: $("provider").value,
        model: $("model").value,
        language: $("language").value
      });

      $("api-key").value = "";
    } catch (error) {
      $("status").className = "status error";
      $("status").textContent = error.message;
      $("report-content").textContent = "Journey analysis could not be completed.";
    } finally {
      button.disabled = false;
      button.textContent = "Analyse my journey";
    }
  });

  $("gps").addEventListener("click", () => {
    if (!navigator.geolocation) {
      $("status").textContent = "Geolocation is not supported by this browser.";
      return;
    }

    $("status").textContent = "Waiting for location permission...";

    navigator.geolocation.getCurrentPosition(
      async position => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;

        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}`,
            { headers: { "Accept-Language": "en" } }
          );

          if (!response.ok) throw new Error();

          const data = await response.json();
          $("origin").value = data.display_name || `${lat}, ${lon}`;
          $("status").textContent = "Starting location received.";
        } catch {
          $("origin").value = `${lat}, ${lon}`;
          $("status").textContent = "Coordinates received.";
        }
      },
      () => {
        $("status").textContent = "Location permission unavailable. Enter a place manually.";
      },
      { timeout: 12000, maximumAge: 30000 }
    );
  });

  $("clear").addEventListener("click", () => {
    $("origin").value = "";
    $("destination").value = "";
    $("api-key").value = "";
    $("report-content").textContent = "Your journey analysis will appear here.";
    $("status").textContent = "Journey cleared.";
    $("status").className = "status";
    ["sentinel", "route", "guardian", "voice"].forEach(id => {
      const item = $(`agent-${id}`);
      item.classList.remove("done", "failed");
      item.querySelector(".agent-state").textContent = "WAITING";
    });
    RaahnumaMap.reset();
  });

  fetch("/api/config")
    .then(response => response.json())
    .then(config => {
      if (!config.demoModeAvailable) {
        $("status").textContent = "Configuration could not be loaded.";
      }
    })
    .catch(() => {
      $("status").textContent = "Backend configuration unavailable.";
    });
})();
// Show only the date/time field relevant to the selected timing mode.
(() => {
  const timing = document.getElementById("timing");
  const schedule = document.getElementById("schedule-field");
  const arrival = document.getElementById("arrival-field");
  if (!timing || !schedule || !arrival) return;
  const update = () => {
    schedule.classList.toggle("hidden", timing.value !== "scheduled");
    arrival.classList.toggle("hidden", timing.value !== "arrival");
  };
  timing.addEventListener("change", update);
  update();
})();