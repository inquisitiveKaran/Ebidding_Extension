console.log("[COF POPUP] popup.js STARTED");

document.addEventListener("DOMContentLoaded", () => {

  console.log("[COF POPUP] DOM READY");

  const bidsBox = document.getElementById("bids");
  const saveButton = document.getElementById("save");
  const testButton = document.getElementById("test");
  const status = document.getElementById("status");
  const enabledCheckbox = document.getElementById("enabled");
  const autoSubmitCheckbox = document.getElementById("autoSubmit");


  // Check that all HTML elements exist
  console.log("[COF POPUP] Elements:", {
    bidsBox,
    saveButton,
    testButton,
    status,
    enabledCheckbox,
    autoSubmitCheckbox
  });


  // -----------------------------
  // PARSE COF ORDER IDS
  // -----------------------------

  function parseOrderIds(text) {

    console.log("[COF POPUP] Parsing:", JSON.stringify(text));

    const orderIds = new Set();
    const errors = [];

    const lines = text.split(/\r?\n/);

    lines.forEach((line, index) => {

      line = line.trim();

      if (!line) {
        return;
      }

      if (!/^\d+$/.test(line)) {

        errors.push(
          `Line ${index + 1}: enter only COF_ORDER_ID (one per line)`
        );

        return;
      }

      orderIds.add(line);

    });

    console.log("[COF POPUP] Parsed COF order IDs:", [...orderIds]);

    return {
      orderIds: [...orderIds],
      errors
    };
  }


  // -----------------------------
  // LOAD SAVED DATA
  // -----------------------------

  async function loadConfiguration() {

    console.log("[COF POPUP] Loading configuration...");

    try {

      const config =
        await chrome.storage.local.get({
          orderIds: null,
          bids: {},
          enabled: false,
          autoSubmit: false,
          lastResult: "Ready"
        });

      console.log(
        "[COF POPUP] Loaded configuration:",
        config
      );

      // Existing configurations keep their order IDs; old bid amounts are ignored.
      bidsBox.value = (config.orderIds ?? Object.keys(config.bids || {})).join("\n");

      enabledCheckbox.checked =
        config.enabled;

      autoSubmitCheckbox.checked =
        config.autoSubmit;

      status.textContent =
        config.lastResult;

    }
    catch (error) {

      console.error(
        "[COF POPUP] LOAD ERROR:",
        error
      );

      status.textContent =
        "Error loading configuration: " +
        error.message;
    }
  }


  // -----------------------------
  // SAVE CONFIGURATION
  // -----------------------------

  saveButton.addEventListener(
    "click",
    async () => {

      console.log(
        "[COF POPUP] SAVE BUTTON CLICKED"
      );

      const text =
        bidsBox.value;

      const {
        orderIds,
        errors
      } = parseOrderIds(text);


      if (errors.length > 0) {

        console.error(
          "[COF POPUP] VALIDATION ERROR:",
          errors
        );

        status.textContent =
          errors.join("\n");

        return;
      }


      try {

        console.log(
          "[COF POPUP] Saving COF order IDs:",
          orderIds
        );

        await chrome.storage.local.set({

          orderIds,

          enabled:
            enabledCheckbox.checked,

          autoSubmit:
            autoSubmitCheckbox.checked,

          lastResult:
            `Saved ${orderIds.length} COF order ID(s).`

        });


        console.log(
          "[COF POPUP] SAVE SUCCESSFUL"
        );


        status.textContent =
          `Saved ${orderIds.length} COF order ID(s).`;

      }
      catch (error) {

        console.error(
          "[COF POPUP] SAVE ERROR:",
          error
        );

        status.textContent =
          "Save error: " +
          error.message;

      }

    }
  );


  // -----------------------------
  // RUN TEST NOW
  // -----------------------------

  testButton.addEventListener(
    "click",
    async () => {

      console.log(
        "[COF POPUP] RUN TEST CLICKED"
      );

      const text =
        bidsBox.value;


      const {
        orderIds,
        errors
      } = parseOrderIds(text);


      if (errors.length > 0) {

        status.textContent =
          errors.join("\n");

        return;
      }


      try {

        // Save order IDs first; bid amounts come from each row's freight.
        await chrome.storage.local.set({

          orderIds,

          enabled:
            enabledCheckbox.checked,

          autoSubmit:
            autoSubmitCheckbox.checked

        });


        console.log(
          "[COF POPUP] COF ORDER IDS SAVED BEFORE TEST"
        );


        const tabs =
          await chrome.tabs.query({
            active: true,
            currentWindow: true
          });


        const tab = tabs[0];


        console.log(
          "[COF POPUP] ACTIVE TAB:",
          tab
        );


        if (!tab || !tab.id) {

          status.textContent =
            "ERROR: No active tab found.";

          return;

        }


        console.log(
          "[COF POPUP] Sending RUN_NOW to tab:",
          tab.id
        );


        const response =
          await chrome.tabs.sendMessage(
            tab.id,
            {
              type: "RUN_NOW"
            }
          );


        console.log(
          "[COF POPUP] RESPONSE:",
          response
        );


        status.textContent =
          response?.message ||
          "Test command sent successfully.";


      }
      catch (error) {

        console.error(
          "[COF POPUP] TEST ERROR:",
          error
        );


        status.textContent =
          "TEST ERROR: " +
          error.message;

      }

    }
  );


  // Start loading saved data
  loadConfiguration();

});
