"use strict";

const RaahnumaSettings = (() => {
  const defaults = {
    provider: "groq",
    model: "openai/gpt-oss-120b",
    language: "en"
  };

  function load() {
    try {
      return {
        ...defaults,
        ...JSON.parse(localStorage.getItem("raahnuma-preferences") || "{}")
      };
    } catch {
      return { ...defaults };
    }
  }

  function save(value) {
    const safe = {
      provider: value.provider,
      model: value.model,
      language: value.language
    };
    localStorage.setItem("raahnuma-preferences", JSON.stringify(safe));
  }

  return { load, save };
})();