const widget = document.querySelector(
  "#eligibility-widget",
);

const status = document.querySelector(
  "#demo-status",
);

async function initializeDemo() {
  try {
    await customElements.whenDefined(
      "kenri-check",
    );

    // Load public demonstration rules.
    const response = await fetch(
      new URL("./demo-rulepack.json", import.meta.url),
      {
        credentials: "omit",
        referrerPolicy: "no-referrer",
      },
    );

    if (!response.ok) {
      throw new Error("Demo rulepack unavailable.");
    }

    const config = await response.json();

    widget.config = config;

  } catch {
    status.textContent =
      "Could not load the demonstration checker.";
  }
}

void initializeDemo();