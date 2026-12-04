(() => {
  "use strict";

  console.log("[COF AUTO] CONTENT.JS LOADED", window.location.href);

  /*
    CURRENT TEST MODE

    RUN TEST NOW:
      1. Find the exact configured COF/order ID row.
      2. Find that row's Bid Amount input and calculate its bid
         as freight - Math.floor(freight * 0.02).
      3. Set the SAP UI5 Input value.
      4. Fire SAP change event using "newValue".
      5. SAP's own change handler updates BiddingAmount
         and calculates AvgWtBidAmount.
      6. Verify the SAP model.
      7. Click Save.

    TIMER:
      Timer is intentionally NOT used to execute bids yet.
      RUN TEST NOW is the testing path.
  */

  function log(message, data = null) {
    const time = new Date().toISOString();

    if (data !== null) {
      console.log(`[COF AUTO ${time}] ${message}`, data);
    } else {
      console.log(`[COF AUTO ${time}] ${message}`);
    }
  }

  const TIMER_SELECTORS = [
    "#__xmlview0--timer",
    "[id$='--timer']"
  ];

  const TABLE_SELECTORS = [
    "#__xmlview0--idUtclVCVendorAssignmentTable",
    "table"
  ];

  const SAVE_SELECTORS = [
    "#__xmlview0--idUtclsaveTxt",
    "[id*='Save']"
  ];

  let started = false;
  let timerHandle = null;

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const norm = s => (s || "").replace(/\s+/g, " ").trim();

  async function result(message) {
    await chrome.storage.local.set({
      lastResult:
        `${new Date().toLocaleTimeString()} — ${message}`
    });

    return message;
  }

  function getTimerElement() {

    for (const selector of TIMER_SELECTORS) {

      const el =
        document.querySelector(selector);

      if (el) {

        log("TIMER ELEMENT FOUND", {
          selector,
          id: el.id,
          text: norm(
            el.innerText ||
            el.textContent
          )
        });

        return el;
      }
    }

    log("TIMER ELEMENT NOT FOUND");

    return null;
  }

  function timerToSeconds(text) {

    const cleanText = norm(text);

    log("TIMER RAW TEXT", cleanText);

    const match =
      cleanText.match(
        /(\d+)\s*:\s*(\d+)(?:\s*:\s*(\d+))?/
      );

    if (!match) {

      log(
        "TIMER FORMAT NOT RECOGNIZED",
        cleanText
      );

      return null;
    }

    let seconds;

    if (match[3] !== undefined) {

      seconds =
        Number(match[1]) * 3600 +
        Number(match[2]) * 60 +
        Number(match[3]);

    } else {

      seconds =
        Number(match[1]) * 60 +
        Number(match[2]);
    }

    log("TIMER PARSED", {
      raw: cleanText,
      seconds
    });

    return seconds;
  }

  function getTable() {

    log(
      "SEARCHING FOR TABLE",
      TABLE_SELECTORS
    );

    for (const selector of TABLE_SELECTORS) {

      const element =
        document.querySelector(selector);

      log(
        `TABLE SELECTOR: ${selector}`,
        {
          found: !!element,
          element
        }
      );

      if (element) {
        return element;
      }
    }

    return null;
  }

  function getRows(table) {

    const selectors =
      "tbody tr, tr.sapMListTblRow, [role='row']";

    const allRows = [
      ...table.querySelectorAll(selectors)
    ];

    const rows =
      allRows.filter(
        row => norm(row.innerText)
      );

    log(
      "GET ROWS",
      {
        allRows: allRows.length,
        usableRows: rows.length
      }
    );

    return rows;
  }

  /*
    Find the configured COF/order ID inside
    the actual row text.

    Example:
      5576603799

    The function returns:
      "5576603799"
  */

  function configuredIdInRow(rowText, orderIds) {

  /*
    SAP row text can contain spaces/newlines and other
    formatting characters.

    Example row:

      04090023 5576610184 Trade Customer ADDABAZAR ...

    We normalize both the row and configured COF IDs
    before comparing them.
  */

  const cleanRowText =
    norm(rowText)
      .replace(/\s+/g, " ");

  log(
    "COF MATCH CHECK",
    {
      rowText: cleanRowText,
      configuredIds: orderIds
    }
  );

  for (const configuredId of orderIds) {

    const id =
      String(configuredId)
        .trim()
        .replace(/\s+/g, "");

    if (!id) {
      continue;
    }

    /*
      Direct match.
    */

    if (
      cleanRowText.includes(id)
    ) {

      log(
        "COF ID MATCHED - DIRECT",
        {
          configuredId,
          matchedId: id
        }
      );

      return configuredId;
    }

    /*
      Compare against digits only.

      This protects us if SAP inserts spaces,
      formatting characters, etc.
    */

    const rowDigits =
      cleanRowText.replace(/\D/g, "");

    const idDigits =
      id.replace(/\D/g, "");

    if (
      idDigits &&
      rowDigits.includes(idDigits)
    ) {

      log(
        "COF ID MATCHED - DIGITS",
        {
          configuredId,
          matchedId: idDigits
        }
      );

      return configuredId;
    }
  }

  log(
    "COF ID NOT FOUND IN THIS ROW",
    {
      rowText: cleanRowText,
      configuredIds: orderIds
    }
  );

  return null;
}

function runSAPPageAction(inputId, value) {

  return new Promise((resolve) => {

    const requestId =
      "cof_auto_" +
      Date.now() +
      "_" +
      Math.random()
        .toString(36)
        .slice(2);

    const handler = (event) => {

      const detail =
        event.detail || {};

      if (
        detail.requestId !== requestId
      ) {
        return;
      }

      window.removeEventListener(
        "COF_AUTO_SET_BID_RESULT",
        handler
      );

      log(
        "SAP PAGE ACTION RESULT",
        detail
      );

      resolve(detail);
    };

    window.addEventListener(
      "COF_AUTO_SET_BID_RESULT",
      handler
    );

    window.dispatchEvent(
      new CustomEvent(
        "COF_AUTO_SET_BID",
        {
          detail: {
            requestId,
            inputId,
            value: String(value)
          }
        }
      )
    );



    setTimeout(() => {

      window.removeEventListener(
        "COF_AUTO_SET_BID_RESULT",
        handler
      );

      resolve({
        requestId,
        success: false,
        error:
          "SAP page bridge timed out"
      });

    }, 3000);
  });
}

  function getBidAmountInput(row) {

    const input =
      row.querySelector(
        "input[id*='--idBidAmount-'][id$='-inner']"
      );

    log(
      "SEARCHING BID AMOUNT INPUT",
      {
        found: !!input,
        inputId: input?.id,
        inputType: input?.type,
        currentValue: input?.value
      }
    );

    if (
      input &&
      !input.readOnly
    ) {

      return input;
    }

    return null;
  }

  function calculateRowBidAmount(row) {
    // Use the freight column within this row; generated row/span IDs can change.
    const cell = row.querySelector(
      "td[data-sap-ui-column$='--idUtclOrdAckCol_41']"
    );

    if (!cell) {
      throw new Error("Freight amount cell not found");
    }

    const freightText = norm(cell.textContent);
    const numericText = freightText.replace(/,/g, "");
    const freightAmount = Number(numericText);

    if (
      !/^\d+(?:\.\d+)?$/.test(numericText) ||
      !Number.isFinite(freightAmount)
    ) {
      throw new Error(`Invalid freight amount: ${freightText || "(empty)"}`);
    }

    const deduction = Math.floor(freightAmount * 0.02);
    const bidAmount = freightAmount - deduction;

    log("BID CALCULATED FROM FREIGHT", {
      freightAmount,
      deduction,
      bidAmount
    });

    return bidAmount;
  }

  /*
    =========================================================
    IMPORTANT SAP UI5 BID UPDATE
    =========================================================

    This function intentionally DOES NOT directly set
    AvgWtBidAmount.

    The real SAP application change handler does that.

    The important discovery was that SAP's handler reads:

      oEvent.getParameter("newValue")

    and:

      oEvent.mParameters.newValue

    Therefore we must fire:

      control.fireChange({
        newValue: newValue
      });

    NOT:

      control.fireChange({
        value: newValue
      });
  */

        /*
    =========================================================
    SAP UI5 PAGE-CONTEXT BRIDGE
    =========================================================

    content.js runs in Chrome's isolated JavaScript world.

    SAP UI5 runs in the page's JavaScript world.

    Therefore window.sap may not be accessible directly
    from content.js.

    This bridge injects a small script into the actual page
    so that SAP UI5 can be accessed from the correct context.
  */

  

      async function setRowBidValues(input, value) {

    const newValue =
      String(value);


    log(
      "SETTING SAP BID THROUGH PAGE CONTEXT",
      {
        inputId:
          input.id,

        newValue
      }
    );


    try {

      const response =
        await runSAPPageAction(
          input.id,
          newValue
        );


      log(
        "SAP PAGE UPDATE RESPONSE",
        response
      );


      if (!response?.success) {

        log(
          "SAP BID UPDATE FAILED",
          response
        );

        return false;
      }


      const domValue =
        input.value;


      log(
        "FINAL BID DISPLAY",
        {
          inputId:
            input.id,

          requested:
            newValue,

          domValue:
            domValue,

          sapBid:
            response.bidValue,

          sapAvg:
            response.avgValue
        }
      );


      return (
        String(response.bidValue) ===
        newValue
      );


    } catch (error) {

      log(
        "SAP PAGE BRIDGE ERROR",
        {
          message:
            error.message
        }
      );

      return false;
    }
  }

    function getSaveButton() {

    const save =
      document.querySelector(
        "#__xmlview0--idUtclsaveTxt"
      );

    if (!save) {

      log(
        "SAVE BUTTON NOT FOUND",
        {
          selector:
            "#__xmlview0--idUtclsaveTxt"
        }
      );

      return null;
    }

    log(
      "SAVE BUTTON FOUND",
      {
        id: save.id,
        disabled: save.disabled,
        text: norm(save.innerText)
      }
    );

    return save;
  }


  /*
    =========================================================
    FAST EXECUTION
    =========================================================

    RUN TEST NOW performs:

      COF ID -> exact row
              -> exact Bid Amount input
              -> UI5 setValue()
              -> UI5 fireChange({newValue})
              -> SAP calculates AvgWtBidAmount
              -> verify model
              -> click Save

    Timer is NOT required for this test.
  */

      function runSAPSave(buttonId) {

    return new Promise((resolve) => {

      const requestId =
        "cof_auto_save_" +
        Date.now() +
        "_" +
        Math.random()
          .toString(36)
          .slice(2);


      const handler = (event) => {

        const detail =
          event.detail || {};


        if (
          detail.requestId !== requestId
        ) {
          return;
        }


        window.removeEventListener(
          "COF_AUTO_SAVE_RESULT",
          handler
        );


        log(
          "SAP SAVE RESULT",
          detail
        );


        resolve(
          detail
        );
      };


      window.addEventListener(
        "COF_AUTO_SAVE_RESULT",
        handler
      );


      /*
        Send Save request to pageBridge.js.
      */

      window.dispatchEvent(
        new CustomEvent(
          "COF_AUTO_SAVE",
          {
            detail: {

              requestId,

              buttonId
            }
          }
        )
      );


      /*
        Safety timeout.
      */

      setTimeout(() => {

        window.removeEventListener(
          "COF_AUTO_SAVE_RESULT",
          handler
        );


        resolve({

          requestId,

          success:
            false,

          error:
            "SAP Save bridge timed out"

        });

      }, 5000);

    });
  }

  /*
    This runSAPConfirmYes() function will be used to click yes button in dialog box
    to confirm the values entered in the bidding
  */
    function runSAPConfirmYes() {

    return new Promise((resolve) => {

      const requestId =
        "cof_auto_confirm_" +
        Date.now() +
        "_" +
        Math.random()
          .toString(36)
          .slice(2);


      const handler = (event) => {

        const detail =
          event.detail || {};


        if (
          detail.requestId !== requestId
        ) {
          return;
        }


        window.removeEventListener(
          "COF_AUTO_CONFIRM_YES_RESULT",
          handler
        );

        clearTimeout(timeoutHandle);


        log(
          "SAP CONFIRM YES RESULT",
          detail
        );


        resolve(
          detail
        );
      };


      window.addEventListener(
        "COF_AUTO_CONFIRM_YES_RESULT",
        handler
      );

      // The bridge waits up to 5 seconds for the visible save dialog.
      // Register the timeout before dispatch, including synchronous replies.
      const timeoutHandle = setTimeout(() => {
        window.removeEventListener(
          "COF_AUTO_CONFIRM_YES_RESULT",
          handler
        );

        resolve({
          requestId,
          success: false,
          error: "Confirmation dialog bridge timed out"
        });
      }, 6000);

      /*
        Send request to pageBridge.js.
      */

      window.dispatchEvent(
        new CustomEvent(
          "COF_AUTO_CONFIRM_YES",
          {
            detail: {
              requestId
            }
          }
        )
      );


    });
  }

  async function fastExecute(manual = false) {

    log(
      "fastExecute ENTERED",
      {
        manual,
        started
      }
    );

    /*
      Prevent automatic duplicate execution.

      RUN TEST NOW passes manual=true.
    */

    if (started && !manual) {

      log(
        "STOPPED: Already executed"
      );

      return {
        message:
          "Already executed."
      };
    }

    started = true;

    log(
      "EXECUTE STARTED"
    );

    try {

      /*
        =====================================================
        LOAD CONFIGURATION
        =====================================================
      */

      const cfg =
        await chrome.storage.local.get({
          orderIds: null,
          bids: {},
          autoSubmit: false
        });

      log(
        "CONFIG LOADED",
        cfg
      );

      // Read IDs from old configurations too, always ignoring stored amounts.
      const orderIds =
        cfg.orderIds ?? Object.keys(cfg.bids || {});

      log(
  "CONFIGURED COF IDS - IMPORTANT",
  {
    ids: orderIds,
    count: orderIds.length
  }
);  
      log(
        "COF ORDER IDS",
        orderIds
      );

      if (
        !orderIds.length
      ) {

        log(
          "STOPPED: No COF order IDs configured"
        );

        return {
          message:
            await result(
              "No COF order IDs configured."
            )
        };
      }


      /*
        =====================================================
        FIND TABLE
        =====================================================
      */

      let table =
        getTable();

      log(
        "INITIAL TABLE RESULT",
        table
      );

      let rows =
        table
          ? getRows(table)
          : [];

      log(
        "INITIAL ROW COUNT",
        rows.length
      );


      /*
        =====================================================
        WAIT FOR TABLE ROWS
        =====================================================
      */

      for (
        let i = 0;
        i < 40 && !rows.length;
        i++
      ) {

        await sleep(25);

        table =
          getTable();

        rows =
          table
            ? getRows(table)
            : [];

        log(
          `TABLE RETRY ${i + 1}`,
          {
            tableFound:
              !!table,

            rowCount:
              rows.length
          }
        );
      }


      if (!rows.length) {

        log(
          "STOPPED: TABLE ROWS NOT READY"
        );

        return {
          message:
            await result(
              "STOPPED — table rows not ready."
            )
        };
      }


      log(
        "STARTING ROW LOOP",
        {
          totalRows:
            rows.length
        }
      );


      let filled = 0;
      const calculationErrors = [];


      /*
        =====================================================
        LOOP THROUGH TABLE ROWS
        =====================================================
      */

      for (
        let index = 0;
        index < rows.length;
        index++
      ) {

        const row =
          rows[index];

        const rowText =
          norm(row.innerText);


        log(
          `ROW ${index} DETAILS`,
          {
            text:
              rowText,

            visible:
              row.offsetParent !== null,

            html:
              row.outerHTML.slice(
                0,
                500
              )
          }
        );


        /*
          Find the configured COF ID
          INSIDE THIS EXACT ROW.
        */

        const id =
          configuredIdInRow(
            rowText,
            orderIds
          );


        if (!id) {

          log(
            `ROW ${index}: No matching COF ID`
          );

          continue;
        }


        log(
          `ROW ${index}: MATCHED COF ID`,
          id
        );


        /*
          ===================================================
          IMPORTANT:
          Get the Bid Amount input FROM THIS ROW ONLY.

          This prevents accidentally changing the
          previous/first row.
          ===================================================
        */

        const input =
          getBidAmountInput(row);


        log(
          `ROW ${index}: INPUT RESULT`,
          {
            found:
              !!input,

            inputId:
              input?.id,

            currentValue:
              input?.value
          }
        );


        if (!input) {

          log(
            `ROW ${index}: NO EDITABLE INPUT`
          );

          continue;
        }

        let bidAmount;
        try {
          bidAmount = calculateRowBidAmount(row);
        } catch (error) {
          const message = `COF ${id}: ${error.message}`;
          calculationErrors.push(message);
          log(`ROW ${index}: BID CALCULATION FAILED`, message);
          continue;
        }


        log(
          `ROW ${index}: FILLING VALUE`,
          {
            cofId:
              id,

            bidAmount:
              bidAmount,

            inputId:
              input.id,

            valueBefore:
              input.value,

            disabled:
              input.disabled,

            readOnly:
              input.readOnly
          }
        );


        /*
          ===================================================
          SET BID

          SAP's own change handler will handle:
            BiddingAmount
            AvgWtBidAmount
            weighted average logic
          ===================================================
        */

        const success =
  await setRowBidValues(
    input,
    bidAmount
  );


        /*
          ===================================================
          COUNT SUCCESSFUL ROW
          ===================================================
        */

        if (success) {

          filled++;

          log(
            `ROW ${index}: SAP MODEL UPDATED SUCCESSFULLY`,
            {
              cofId:
                id,

              bidAmount:
                bidAmount
            }
          );

        } else {

          log(
            `ROW ${index}: SAP MODEL UPDATE FAILED`,
            {
              cofId:
                id,

              bidAmount:
                bidAmount
            }
          );
        }
      }

      const skippedSummary = calculationErrors.length
        ? ` Skipped: ${calculationErrors.join("; ")}.`
        : "";


      /*
        =====================================================
        TEST MODE SAVE
        =====================================================

        We deliberately IGNORE autoSubmit here.

        For this testing phase:

          RUN TEST NOW
               ↓
          Fill configured rows
               ↓
          Click Save

        Timer is not involved.
      */

      if (filled > 0) {

        log(
          "TEST MODE: FILLED ROWS - PREPARING TO SAVE",
          {
            filled
          }
        );


        /*
          Give UI5 one event-loop turn to finish
          its change processing.
        */

        await sleep(0);


        const save =
          getSaveButton();


        log(
          "SAVE BUTTON RESULT",
          {
            found:
              !!save,

            id:
              save?.id,

            disabled:
              save?.disabled
          }
        );


        if (!save) {

          return {
            message:
              await result(
                `Filled ${filled} configured row(s), but Save button was not found.`
              )
          };
        }


        if (save.disabled) {

          return {
            message:
              await result(
                `Filled ${filled} configured row(s), but Save button is disabled.`
              )
          };
        }


              log(
        "REQUESTING SAP UI5 SAVE",
        {
          buttonId:
            save.id
        }
      );


      const saveResult =
        await runSAPSave(
          save.id
        );


      log(
        "SAP UI5 SAVE RESPONSE",
        saveResult
      );


      if (!saveResult?.success) {

        return {
          message:
            await result(
              `Filled ${filled} row(s), but SAP Save failed: ${saveResult?.error || "unknown error"}`
            )
        };
      }


      log(
        "SAP UI5 SAVE PRESS SUCCESSFUL",
        {
          buttonId:
            save.id
        }
      );

      /*
        =====================================================
        WAIT FOR SAP CONFIRMATION DIALOG
        =====================================================

        Save opens:

          "Do you want to save ?"

        The bridge waits for the visible save dialog and
        finds its Yes button without relying on generated IDs.
      */

      const confirmResult = await runSAPConfirmYes();

      log(
        "FINAL SAVE CONFIRMATION RESULT",
        confirmResult
      );

      if (
        !confirmResult?.success
      ) {

        return {
          message:
            await result(
              `Filled ${filled} row(s), Save pressed, but confirmation YES failed: ${
                confirmResult?.error ||
                "unknown error"
              }`
            )
        };
      }



      


        


      log(
        "SAVE CONFIRMATION YES PRESSED SUCCESSFULLY"
      );

      return {
        message:
          await result(
            `TEST RUN — filled ${filled} row(s), Save pressed, YES confirmation pressed.${skippedSummary}`
          )
      };

    }
      return {
        message:
          await result(
            `TEST RUN — no configured rows were filled; Save was not clicked.${skippedSummary}`
          )
      };


    } catch (e) {

      console.error(
        "[COF AUTO] EXECUTION ERROR",
        e
      );


      return {
        message:
          await result(
            `ERROR — ${e.message}`
          )
      };
    }
  }

    /*
    =========================================================
    TIMER MONITOR
    =========================================================

    IMPORTANT:
    The timer is NOT allowed to execute the bid action
    during the current testing phase.

    RUN TEST NOW is the only way to execute:
      Fill -> SAP Change -> Verify -> Save
  */

  async function monitorTimer() {

    /*
      If the automation has already been executed,
      don't start another automatic execution.
    */

    if (started) {

      log(
        "AUTOMATION ALREADY EXECUTED FOR THIS ROUND"
      );

      return;
    }


    const timer =
      getTimerElement();


    if (!timer) {

      log(
        "TIMER NOT FOUND - RETRYING"
      );

      timerHandle =
        setTimeout(
          monitorTimer,
          1000
        );

      return;
    }


    const timerText =
      norm(
        timer.innerText ||
        timer.textContent
      );


    const seconds =
      timerToSeconds(timerText);


    /*
      =======================================================
      STATE 1: WAITING
      =======================================================
    */

    if (
      /starts\s+in/i.test(
        timerText
      )
    ) {

      log(
        "TIMER STATE: WAITING",
        {
          display:
            timerText,

          seconds
        }
      );


      /*
        Keep monitoring the timer,
        but DO NOT execute bids.
      */

      let delay;


      if (
        seconds !== null &&
        seconds <= 1
      ) {

        delay = 50;

      } else if (
        seconds !== null &&
        seconds <= 10
      ) {

        delay = 500;

      } else {

        delay = 5000;
      }


      timerHandle =
        setTimeout(
          monitorTimer,
          delay
        );


      return;
    }


    /*
      =======================================================
      STATE 2: BIDDING ACTIVE
      =======================================================

      For now we deliberately DO NOTHING.

      We are testing only:
        RUN TEST NOW
          -> correct row
          -> correct Bid Amount
          -> SAP change handler
          -> Avg calculation
          -> Save
    */

    if (
      /expires\s+in/i.test(
        timerText
      )
    ) {

      log(
        "TIMER STATE: BIDDING ACTIVE - TEST MODE ONLY",
        {
          display:
            timerText,

          seconds
        }
      );


      /*
        DO NOT call fastExecute() here.

        This is intentional.
      */

      timerHandle =
        setTimeout(
          monitorTimer,
          5000
        );


      return;
    }


    /*
      =======================================================
      UNKNOWN TIMER STATE
      =======================================================
    */

    log(
      "UNKNOWN TIMER STATE",
      {
        display:
          timerText,

        seconds
      }
    );


    timerHandle =
      setTimeout(
        monitorTimer,
        1000
      );
  }


  /*
    =========================================================
    RUN TEST NOW MESSAGE
    =========================================================

    Your extension popup/button should send:

      {
        type: "RUN_NOW"
      }

    That directly calls fastExecute(true).
  */

  chrome.runtime.onMessage.addListener(
    (msg, sender, sendResponse) => {

      if (
        msg?.type === "RUN_NOW"
      ) {

        log(
          "RUN TEST NOW RECEIVED"
        );


        /*
          manual=true means:
          ignore the automatic 'already started'
          protection.
        */

        fastExecute(true)
          .then(sendResponse)
          .catch(error => {

            console.error(
              "[COF AUTO] RUN_NOW ERROR",
              error
            );


            sendResponse({
              message:
                `ERROR — ${error.message}`
            });
          });


        /*
          Keep message channel open
          until Promise completes.
        */

        return true;
      }
    }
  );


  /*
    =========================================================
    START TIMER MONITOR
    =========================================================

    Timer monitoring is only diagnostic right now.
    It will NOT place or save bids.
    =========================================================
  */

  log(
    "COF AUTO TEST MODE INITIALIZED"
  );


  setTimeout(
    monitorTimer,
    500
  );


})();
