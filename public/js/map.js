"use strict";

const RaahnumaMap = (() => {
  const frame = document.getElementById("map");
  const link = document.getElementById("directions-link");

  function showDestination(name) {
    const query = encodeURIComponent(`${name}, Pakistan`);
    frame.src = `https://maps.google.com/maps?q=${query}&output=embed`;
  }

  function showDirections(origin, destination) {
    const url = new URL("https://www.google.com/maps/dir/");
    url.searchParams.set("api", "1");
    url.searchParams.set("origin", origin);
    url.searchParams.set("destination", destination);
    link.href = url.toString();
    link.textContent = "Open directions in Google Maps";
    showDestination(destination);
  }

  function reset() {
    frame.src = "https://maps.google.com/maps?q=Sindh%2C%20Pakistan&output=embed";
    link.href = "https://www.google.com/maps";
    link.textContent = "Open Google Maps";
  }

  return { showDestination, showDirections, reset };
})();