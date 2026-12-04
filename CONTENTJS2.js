async function fastExecute(manual=false) {
  if (started && !manual) return {message:"Already executed."};
  started = true;
log("EXECUTE STARTED...");
  try {
    const cfg = await chrome.storage.local.get({bids:{}, autoSubmit:false});
    const bids = cfg.bids || {};
    if (!Object.keys(bids).length) {
      return {message: await result("No bids configured.")};
    }

    // Tiny readiness wait: required because SAP UI5 can render immediately after timer change.
    let table = getTable();
    let rows = table ? getRows(table) : [];

    for (let i=0; i<40 && !rows.length; i++) {
      await sleep(25);
      table = getTable();
      rows = table ? getRows(table) : [];
    }

    if (!rows.length) {
      return {message: await result("STOPPED — table rows not ready.")};
    }

    let filled = 0;

    // ONE PASS through rows.
    for (const row of rows) {
      const id = configuredIdInRow(norm(row.innerText), bids);
      if (!id) continue;

      const input = getEditableInput(row);
      if (!input) continue;

      setValue(input, bids[id]);
      filled++;
    }

    if (cfg.autoSubmit) {
      // Allow UI5 event processing without a long verification phase.
      await sleep(0);
      const save = getSaveButton();
      if (!save) {
        return {message: await result(`Filled ${filled} configured row(s). Save button not found.`)};
      }
      save.click();
      return {message: await result(`FAST RUN — filled ${filled} row(s), clicked Save.`)};
    }

    return {message: await result(`FAST RUN — filled ${filled} row(s). Auto-submit OFF.`)};
  } catch (e) {
    return {message: await result(`ERROR — ${e.message}`)};
  }
}

function getTable() {
  
  for (const s of TABLE_SELECTORS) {
    
    const el = document.querySelector(s);
    if (el) return el;
  }
  return null;
}

function getRows(table) {
  return [...table.querySelectorAll("tbody tr, tr.sapMListTblRow, [role='row']")]
    .filter(r => norm(r.innerText));
}

function getEditableInput(row) {
  const inputs = row.querySelectorAll("input");
  log("3333333333");
  for (const input of inputs) {
    if (!input.disabled && !input.readOnly) return input;
  }
  return null;
}

function setValue(input, value) {
  // First try SAP UI5 public control API.
  try {
    const control = window.sap?.ui?.getCore?.().byId?.(input.id);
    if (control?.setValue) {
      control.setValue(String(value));
      control.fireChange?.({value:String(value)});
      return;
    }
  } catch (_) {}

  // Fallback: native setter + events.
  const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  d.set.call(input, String(value));
  input.dispatchEvent(new Event("input", {bubbles:true}));
  input.dispatchEvent(new Event("change", {bubbles:true}));
}