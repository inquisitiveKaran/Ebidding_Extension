(() => {
  "use strict";

  console.log("[COF AUTO PAGE BRIDGE] LOADED");

  window.addEventListener(
    "COF_AUTO_SET_BID",
    (event) => {

      const detail = event.detail || {};

      const requestId =
        detail.requestId;

      const inputId =
        detail.inputId;

      const newValue =
        String(detail.value ?? "");

      console.log(
        "[COF AUTO PAGE BRIDGE] REQUEST RECEIVED",
        {
          requestId,
          inputId,
          newValue
        }
      );


      try {

        /*
          =====================================================
          GET SAP UI5 CORE
          =====================================================
        */

        const core =
          window.sap?.ui?.getCore?.();


        if (!core) {

          throw new Error(
            "SAP UI5 Core not available"
          );
        }


        /*
          =====================================================
          GET UI5 CONTROL
          =====================================================
        */

        const controlId =
          inputId.replace(
            /-inner$/,
            ""
          );


        const control =
          core.byId(
            controlId
          );


        if (!control) {

          throw new Error(
            "SAP UI5 control not found: " +
            controlId
          );
        }


        console.log(
          "[COF AUTO PAGE BRIDGE] CONTROL FOUND",
          {
            controlId,

            type:
              control
                .getMetadata?.()
                ?.getName?.()
          }
        );


        /*
          =====================================================
          GET VALUE BINDING
          =====================================================
        */

        const binding =
          control.getBinding?.(
            "value"
          );


        if (!binding) {

          throw new Error(
            "Bid Amount value binding not found"
          );
        }


        const model =
          binding.getModel();


        const context =
          binding.getContext();


        if (
          !model ||
          !context
        ) {

          throw new Error(
            "SAP model or context not found"
          );
        }


        const contextPath =
          context.getPath();


        const bidPath =
          contextPath +
          "/BiddingAmount";


        const avgPath =
          contextPath +
          "/AvgWtBidAmount";


        console.log(
          "[COF AUTO PAGE BRIDGE] TARGET",
          {
            controlId,
            contextPath,
            bidPath,
            avgPath
          }
        );


        /*
          =====================================================
          ENABLE BID INPUT AND SET UI5 VALUE
          =====================================================
        */

        // Enable UI5 as well as the rendered textbox so a timer-disabled
        // Bid Amount can be filled immediately by RUN_NOW.
        control.setEnabled?.(true);

        const input =
          control.getDomRef?.("inner") ||
          document.getElementById(inputId);

        if (input) {
          input.disabled = false;
          input.removeAttribute("disabled");
        }

        control.setValue(
          newValue
        );


        console.log(
          "[COF AUTO PAGE BRIDGE] VALUE SET",
          {
            controlValue:
              control.getValue?.()
          }
        );


        /*
          =====================================================
          FIRE SAP CHANGE EVENT
          =====================================================

          VERY IMPORTANT:

          SAP's actual application handler expects:

              newValue

          NOT:

              value
        */

        control.fireChange({
          newValue:
            newValue
        });


        console.log(
          "[COF AUTO PAGE BRIDGE] CHANGE EVENT FIRED",
          {
            newValue
          }
        );


        /*
          =====================================================
          READ MODEL AFTER SAP CHANGE HANDLER
          =====================================================
        */

        const actualBid =
          model.getProperty(
            bidPath
          );


        const actualAvg =
          model.getProperty(
            avgPath
          );


        console.log(
          "[COF AUTO PAGE BRIDGE] MODEL AFTER CHANGE",
          {
            bidPath,
            bidValue:
              actualBid,

            avgPath,
            avgValue:
              actualAvg
          }
        );


        /*
          =====================================================
          SEND RESULT BACK TO CONTENT SCRIPT
          =====================================================
        */

        window.dispatchEvent(
          new CustomEvent(
            "COF_AUTO_SET_BID_RESULT",
            {
              detail: {
                requestId,

                success:
                  String(actualBid) ===
                  newValue,

                controlFound:
                  true,

                controlId,

                contextPath,

                bidPath,

                avgPath,

                bidValue:
                  actualBid,

                avgValue:
                  actualAvg,

                controlValue:
                  control.getValue?.()
              }
            }
          )
        );


      } catch (error) {

        console.error(
          "[COF AUTO PAGE BRIDGE] ERROR",
          error
        );


        window.dispatchEvent(
          new CustomEvent(
            "COF_AUTO_SET_BID_RESULT",
            {
              detail: {

                requestId,

                success:
                  false,

                controlFound:
                  false,

                error:
                  error.message
              }
            }
          )
        );
      }
    }
  );

    /*
    =========================================================
    SAP UI5 SAVE BUTTON BRIDGE
    =========================================================

    The DOM button click is not reliably triggering the
    SAP UI5 Save action.

    Therefore we access the actual UI5 Button in MAIN
    world and fire its press event.
  */

  window.addEventListener(
    "COF_AUTO_SAVE",
    (event) => {

      const detail =
        event.detail || {};

      const requestId =
        detail.requestId;

      const buttonId =
        detail.buttonId;

      console.log(
        "[COF AUTO PAGE BRIDGE] SAVE REQUEST RECEIVED",
        {
          requestId,
          buttonId
        }
      );


      try {

        /*
          Get SAP UI5 Core.
        */

        const core =
          window.sap?.ui?.getCore?.();


        if (!core) {

          throw new Error(
            "SAP UI5 Core not available"
          );
        }


        /*
          Get actual UI5 control.
        */

        const button =
          core.byId(
            buttonId
          );


        if (!button) {

          throw new Error(
            "SAP UI5 Save button not found: " +
            buttonId
          );
        }


        console.log(
          "[COF AUTO PAGE BRIDGE] SAVE CONTROL FOUND",
          {
            buttonId,

            type:
              button
                .getMetadata?.()
                ?.getName?.(),

            enabled:
              button.getEnabled?.()
          }
        );


        if (
          button.getEnabled &&
          !button.getEnabled()
        ) {

          throw new Error(
            "SAP Save button is disabled"
          );
        }


        /*
          =====================================================
          FIRE SAP UI5 PRESS EVENT
          =====================================================
        */

        button.firePress();


        console.log(
          "[COF AUTO PAGE BRIDGE] SAVE PRESS FIRED",
          {
            buttonId
          }
        );


        /*
          Tell content.js that the UI5 press was fired.
        */

        window.dispatchEvent(
          new CustomEvent(
            "COF_AUTO_SAVE_RESULT",
            {
              detail: {
                requestId,

                success:
                  true,

                buttonId,

                buttonType:
                  button
                    .getMetadata?.()
                    ?.getName?.()
              }
            }
          )
        );


      } catch (error) {

        console.error(
          "[COF AUTO PAGE BRIDGE] SAVE ERROR",
          error
        );


        window.dispatchEvent(
          new CustomEvent(
            "COF_AUTO_SAVE_RESULT",
            {
              detail: {

                requestId,

                success:
                  false,

                buttonId,

                error:
                  error.message
              }
            }
          )
        );
      }
    }
  );

    /*
    =========================================================
    SAP UI5 CONFIRMATION DIALOG - YES BUTTON
    =========================================================

    After Save, SAP opens:

      "Do you want to save ?"

    SAP generates different dialog/button IDs on each opening.
    Find the visible save dialog and its Yes button by text,
    then press the actual SAP UI5 control once it is ready.
  */

  const SAVE_CONFIRMATION_TIMEOUT_MS = 5000;

  const normalizeText = text =>
    (text || "").replace(/\s+/g, " ").trim();

  function isVisible(element) {
    if (
      !element.getClientRects().length ||
      element.closest("[aria-hidden='true']")
    ) {
      return false;
    }

    const style = window.getComputedStyle(element);
    return style.display !== "none" &&
      style.visibility !== "hidden" &&
      style.visibility !== "collapse";
  }

  function findSaveConfirmation(core) {
    const dialogs = document.querySelectorAll(
      "[role='dialog'], [role='alertdialog'], .sapMDialog"
    );

    for (const dialogElement of dialogs) {
      if (
        !isVisible(dialogElement) ||
        !/do\s+you\s+want\s+to\s+save\s*\?/i.test(
          normalizeText(dialogElement.textContent)
        )
      ) {
        continue;
      }

      const dialog = core.byId(dialogElement.id);
      if (dialog?.isOpen?.() === false) {
        continue;
      }

      for (const element of dialogElement.querySelectorAll("button")) {
        if (
          normalizeText(element.textContent).toLowerCase() !== "yes" ||
          !isVisible(element) ||
          element.disabled ||
          element.getAttribute("aria-disabled") === "true"
        ) {
          continue;
        }

        const button = core.byId(element.id);
        if (
          typeof button?.firePress !== "function" ||
          button.getEnabled?.() === false ||
          button.getVisible?.() === false ||
          normalizeText(button.getText?.() || element.textContent)
            .toLowerCase() !== "yes"
        ) {
          continue;
        }

        return {
          button,
          buttonId: element.id,
          dialogId: dialogElement.id
        };
      }
    }

    return null;
  }

  async function waitForSaveConfirmation(core) {
    const deadline = Date.now() + SAVE_CONFIRMATION_TIMEOUT_MS;

    while (Date.now() < deadline) {
      const confirmation = findSaveConfirmation(core);
      if (confirmation) {
        return confirmation;
      }

      await new Promise(resolve => setTimeout(resolve, 50));
    }

    throw new Error(
      "SAP save confirmation YES button was not ready within " +
      SAVE_CONFIRMATION_TIMEOUT_MS + " ms"
    );
  }

  window.addEventListener(
    "COF_AUTO_CONFIRM_YES",
    async (event) => {

      const detail =
        event.detail || {};

      const requestId =
        detail.requestId;


      console.log(
        "[COF AUTO PAGE BRIDGE] CONFIRM YES REQUEST RECEIVED",
        {
          requestId
        }
      );


      try {

        /*
          Get SAP UI5 Core.
        */

        const core =
          window.sap?.ui?.getCore?.();


        if (!core) {

          throw new Error(
            "SAP UI5 Core not available"
          );
        }


        const { button: yesButton, buttonId, dialogId } =
          await waitForSaveConfirmation(core);


        console.log(
          "[COF AUTO PAGE BRIDGE] YES BUTTON FOUND",
          {
            id:
              yesButton.getId?.(),

            type:
              yesButton
                .getMetadata?.()
                ?.getName?.(),

            enabled:
              yesButton.getEnabled?.(),

            text:
              yesButton.getText?.()
          }
        );


        /*
          =====================================================
          FIRE SAP UI5 PRESS
          =====================================================
        */

        yesButton.firePress();


        console.log(
          "[COF AUTO PAGE BRIDGE] YES PRESS FIRED",
          {
            buttonId:
              yesButton.getId?.()
          }
        );


        /*
          Tell content.js that YES was pressed.
        */

        window.dispatchEvent(
          new CustomEvent(
            "COF_AUTO_CONFIRM_YES_RESULT",
            {
              detail: {

                requestId,

                success:
                  true,

                buttonId,

                dialogId
              }
            }
          )
        );


      } catch (error) {

        console.error(
          "[COF AUTO PAGE BRIDGE] CONFIRM YES ERROR",
          error
        );


        window.dispatchEvent(
          new CustomEvent(
            "COF_AUTO_CONFIRM_YES_RESULT",
            {
              detail: {

                requestId,

                success:
                  false,

                error:
                  error.message
              }
            }
          )
        );
      }
    }
  );

})();
