const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const bridgeSource = fs.readFileSync(
  path.join(__dirname, "..", "pageBridge.js"), "utf8"
);
const contentSource = fs.readFileSync(
  path.join(__dirname, "..", "content.js"), "utf8"
);

function createClock() {
  let now = 0;
  let nextId = 0;
  const timers = new Map();
  const flush = () => new Promise(resolve => setImmediate(resolve));

  return {
    get now() { return now; },
    setTimeout(callback, delay) {
      const id = ++nextId;
      timers.set(id, { at: now + delay, callback });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    async advance(duration) {
      const end = now + duration;
      await flush();
      while (true) {
        const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        now = next[1].at;
        timers.delete(next[0]);
        next[1].callback();
        await flush();
      }
      now = end;
      await flush();
    }
  };
}

function createEnvironment() {
  const clock = createClock();
  const controls = new Map();
  const dialogs = [];
  const presses = [];
  const window = new EventTarget();
  window.location = { href: "https://example.test/bidding" };
  window.sap = { ui: { getCore: () => ({ byId: id => controls.get(id) }) } };
  window.getComputedStyle = element => element.style;

  const document = {
    querySelectorAll: () => dialogs,
    querySelector: () => null,
    getElementById: () => null
  };
  const context = vm.createContext({
    window,
    document,
    CustomEvent,
    console: { log() {}, error() {} },
    Date: class extends Date { static now() { return clock.now; } },
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout
  });
  vm.runInContext(bridgeSource, context, { filename: "pageBridge.js" });

  function element(id, textContent) {
    return {
      id,
      textContent,
      visible: true,
      ariaHidden: false,
      disabled: false,
      ariaDisabled: false,
      style: { display: "block", visibility: "visible" },
      getClientRects() { return this.visible ? [{}] : []; },
      closest() { return this.ariaHidden ? this : null; },
      getAttribute(name) {
        return name === "aria-disabled" && this.ariaDisabled ? "true" : null;
      }
    };
  }

  function addDialog(id, yesId, prompt = "Do you want to save ?") {
    const yes = element(yesId, "\n Yes \n");
    const no = element(`${yesId}-no`, "No");
    const dialog = element(id, `${prompt}\n Please check the Bid amount. Yes No`);
    dialog.querySelectorAll = () => [no, yes];
    const dialogControl = { isOpen: () => true };
    const yesControl = {
      getId: () => yesId,
      getText: () => "Yes",
      getEnabled: () => true,
      getVisible: () => true,
      firePress: () => presses.push(yesId)
    };
    controls.set(id, dialogControl);
    controls.set(yesId, yesControl);
    controls.set(no.id, { firePress: () => presses.push(no.id) });
    dialogs.push(dialog);
    return { dialog, yes, no, yesControl, dialogControl };
  }

  let requestNumber = 0;
  function confirm() {
    const requestId = `confirm-${++requestNumber}`;
    const pending = new Promise(resolve => {
      const handler = event => {
        if (event.detail.requestId !== requestId) return;
        window.removeEventListener("COF_AUTO_CONFIRM_YES_RESULT", handler);
        resolve(event.detail);
      };
      window.addEventListener("COF_AUTO_CONFIRM_YES_RESULT", handler);
    });
    window.dispatchEvent(new CustomEvent("COF_AUTO_CONFIRM_YES", {
      detail: { requestId }
    }));
    return pending;
  }

  return {
    clock, controls, dialogs, presses, window, document, context,
    addDialog, confirm
  };
}

for (const initiallyDisabled of [false, true]) {
test(`fills an ${initiallyDisabled ? "initially disabled" : "enabled"} bid, presses Save, then presses the delayed Yes once`, async () => {
  const env = createEnvironment();
  const stale = env.addDialog("__info0", "__mbox-btn-0");
  stale.dialog.visible = false;

  const attributes = new Set(initiallyDisabled ? ["disabled"] : []);
  const input = {
    id: "__xmlview0--idBidAmount-0-inner",
    value: "",
    get disabled() { return attributes.has("disabled"); },
    set disabled(value) {
      if (value) attributes.add("disabled");
      else attributes.delete("disabled");
    },
    removeAttribute: name => attributes.delete(name)
  };
  env.document.getElementById = id => id === input.id ? input : null;
  const row = {
    innerText: "5579620767 Line no 000102",
    outerHTML: "<tr></tr>",
    offsetParent: {},
    querySelector: selector => selector.includes("idUtclOrdAckCol_41")
      ? { textContent: "744" } : input
  };
  const otherInput = { disabled: true, value: "" };
  const otherRow = {
    ...row,
    innerText: "1111111111 Line no 000103",
    querySelector: () => otherInput
  };
  const table = { querySelectorAll: () => [otherRow, row] };
  const save = { id: "__xmlview0--idUtclsaveTxt", innerText: "Save" };
  env.document.querySelector = selector =>
    selector === `#${save.id}` ? save :
      selector.includes("idUtclVCVendorAssignmentTable") ? table : null;

  const model = { bid: "", getProperty: key => key.endsWith("/BiddingAmount") ? model.bid : "100" };
  let enabled = !initiallyDisabled;
  env.controls.set(input.id.replace(/-inner$/, ""), {
    getBinding: () => ({
      getModel: () => model,
      getContext: () => ({ getPath: () => "/rows/0" })
    }),
    getEnabled: () => enabled,
    setEnabled: value => { enabled = value; },
    setValue: value => {
      assert.equal(enabled, true, "SAP control must be enabled before filling");
      assert.equal(input.disabled, false, "HTML input must be enabled before filling");
      input.value = value;
    },
    getValue: () => input.value,
    fireChange: ({ newValue }) => { model.bid = newValue; }
  });
  env.controls.set(save.id, {
    firePress() {
      assert.equal(model.bid, "730");
      env.presses.push("Save");
      env.clock.setTimeout(() => {
        const popup = env.addDialog("__info1", "__mbox-btn-1");
        // Keep the supplied No ID alongside the current Yes ID.
        popup.no.id = "__mbox-btn-2";
        env.controls.set(popup.no.id, {
          firePress: () => env.presses.push(popup.no.id)
        });
      }, 1500);
    }
  });

  let listener;
  const storage = { orderIds: ["5579620767"], autoSubmit: false };
  env.context.chrome = {
    storage: { local: {
      get: async defaults => ({ ...defaults, ...storage }),
      set: async values => Object.assign(storage, values)
    } },
    runtime: { onMessage: { addListener: callback => { listener = callback; } } }
  };
  vm.runInContext(contentSource, env.context, { filename: "content.js" });
  const response = new Promise(resolve => {
    assert.equal(listener({ type: "RUN_NOW" }, {}, resolve), true);
  });

  await env.clock.advance(2000);
  assert.match((await response).message, /YES confirmation pressed/);
  assert.equal(input.value, "730");
  assert.equal(enabled, true);
  assert.equal(attributes.has("disabled"), false);
  assert.equal(otherInput.disabled, true);
  assert.equal(otherInput.value, "");
  assert.deepEqual(env.presses, ["Save", "__mbox-btn-1"]);
  await env.clock.advance(10000);
  assert.deepEqual(env.presses, ["Save", "__mbox-btn-1"]);
});
}

function prepareBidExecution(specifications, configuration) {
  const env = createEnvironment();
  const bidRows = specifications.map(({ orderId, freight }, index) => {
    const input = {
      id: `__xmlview9--idBidAmount-${index}-inner`,
      value: "",
      disabled: true,
      removeAttribute(name) {
        if (name === "disabled") this.disabled = false;
      }
    };
    const model = { bid: "", getProperty: key =>
      key.endsWith("/BiddingAmount") ? model.bid : "100" };
    let enabled = false;
    env.controls.set(input.id.replace(/-inner$/, ""), {
      getBinding: () => ({
        getModel: () => model,
        getContext: () => ({ getPath: () => `/rows/${index}` })
      }),
      setEnabled: value => { enabled = value; },
      getDomRef: () => input,
      setValue: value => {
        assert.equal(enabled, true);
        assert.equal(input.disabled, false);
        input.value = value;
      },
      getValue: () => input.value,
      fireChange: ({ newValue }) => { model.bid = newValue; }
    });
    const row = {
      innerText: `${orderId} Freight ${freight ?? ""}`,
      outerHTML: "<tr></tr>",
      offsetParent: {},
      querySelector(selector) {
        if (selector === "input[id*='--idBidAmount-'][id$='-inner']") {
          return input;
        }
        assert.equal(selector, "td[data-sap-ui-column$='--idUtclOrdAckCol_41']");
        return freight === null ? null : { textContent: freight };
      }
    };
    return { row, input, model };
  });

  const table = { querySelectorAll: () => bidRows.map(entry => entry.row) };
  const save = { id: "__xmlview0--idUtclsaveTxt", innerText: "Save" };
  env.document.querySelector = selector =>
    selector === `#${save.id}` ? save :
      selector.includes("idUtclVCVendorAssignmentTable") ? table : null;
  env.controls.set(save.id, {
    firePress() {
      env.presses.push("Save");
      env.addDialog("__info1", "__mbox-btn-1");
    }
  });

  let listener;
  const storage = configuration ?? { orderIds: specifications.map(row => row.orderId) };
  env.context.chrome = {
    storage: { local: {
      get: async defaults => ({ ...defaults, ...storage }),
      set: async values => Object.assign(storage, values)
    } },
    runtime: { onMessage: { addListener: callback => { listener = callback; } } }
  };
  vm.runInContext(contentSource, env.context, { filename: "content.js" });
  const runNow = () => new Promise(resolve => {
    assert.equal(listener({ type: "RUN_NOW" }, {}, resolve), true);
  });
  return { ...env, bidRows, runNow };
}

test("calculates each configured row's freight separately, including flooring and formatted decimals", async () => {
  const env = prepareBidExecution([
    { orderId: "5579620767", freight: "744" },
    { orderId: "5579620768", freight: "750" },
    { orderId: "5579620769", freight: " 1,234.50 \n" },
    { orderId: "5579620770", freight: "49" },
    { orderId: "1111111111", freight: "900" }
  ], { orderIds: ["5579620767", "5579620768", "5579620769", "5579620770"] });
  const response = env.runNow();
  await env.clock.advance(0);
  assert.match((await response).message, /filled 4 row\(s\)/);
  assert.deepEqual(env.bidRows.map(entry => entry.input.value), ["730", "735", "1210.5", "49", ""]);
  assert.deepEqual(env.bidRows.map(entry => entry.model.bid), ["730", "735", "1210.5", "49", ""]);
  assert.equal(env.bidRows[4].input.disabled, true);
  assert.deepEqual(env.presses, ["Save", "__mbox-btn-1"]);
});

for (const freight of [null, "", "744abc", "-744", "Infinity"]) {
  test(`skips and reports ${JSON.stringify(freight)} freight without filling or saving`, async () => {
    const env = prepareBidExecution([{ orderId: "5579620767", freight }]);
    const response = env.runNow();
    await env.clock.advance(0);
    const { message } = await response;
    assert.match(message, /Save was not clicked/);
    assert.match(message, /Skipped: COF 5579620767: (Freight amount cell not found|Invalid freight amount)/);
    assert.equal(env.bidRows[0].input.value, "");
    assert.equal(env.bidRows[0].input.disabled, true);
    assert.deepEqual(env.presses, []);
  });
}

test("reports invalid freight alongside successful rows", async () => {
  const env = prepareBidExecution([
    { orderId: "5579620767", freight: "744" },
    { orderId: "5579620768", freight: "unavailable" }
  ]);
  const response = env.runNow();
  await env.clock.advance(0);
  const { message } = await response;
  assert.match(message, /filled 1 row\(s\)/);
  assert.match(message, /Skipped: COF 5579620768: Invalid freight amount/);
  assert.deepEqual(env.bidRows.map(entry => entry.input.value), ["730", ""]);
});

test("uses legacy configured IDs but ignores their saved amounts", async () => {
  const env = prepareBidExecution(
    [{ orderId: "5579620767", freight: "744" }],
    { bids: { "5579620767": "629" } }
  );
  const response = env.runNow();
  await env.clock.advance(0);
  assert.match((await response).message, /YES confirmation pressed/);
  assert.equal(env.bidRows[0].input.value, "730");
});

test("an empty new ID list takes precedence over legacy saved bids", async () => {
  const env = prepareBidExecution(
    [{ orderId: "5579620767", freight: "744" }],
    { orderIds: [], bids: { "5579620767": "629" } }
  );
  const response = env.runNow();
  await env.clock.advance(0);
  assert.match((await response).message, /No COF order IDs configured/);
  assert.equal(env.bidRows[0].input.value, "");
  assert.deepEqual(env.presses, []);
});

test("finds new generated IDs on subsequent popup openings", async () => {
  const env = createEnvironment();
  const first = env.addDialog("__info7", "__mbox-btn-31");
  const pending = env.confirm();
  await env.clock.advance(0);
  assert.equal((await pending).buttonId, "__mbox-btn-31");

  first.dialog.ariaHidden = true;
  env.addDialog("__info8", "__mbox-btn-44");
  const second = env.confirm();
  await env.clock.advance(0);
  assert.equal((await second).dialogId, "__info8");
  assert.deepEqual(env.presses, ["__mbox-btn-31", "__mbox-btn-44"]);
});

test("waits for the popup to open and its visible Yes button to become enabled", async () => {
  const env = createEnvironment();
  const popup = env.addDialog("__info1", "__mbox-btn-1");
  let open = false;
  let enabled = false;
  popup.dialogControl.isOpen = () => open;
  popup.yesControl.getEnabled = () => enabled;
  popup.yes.style.visibility = "hidden";
  popup.yes.ariaDisabled = true;

  const pending = env.confirm();
  await env.clock.advance(500);
  assert.deepEqual(env.presses, []);
  open = true;
  popup.yes.style.visibility = "visible";
  await env.clock.advance(500);
  assert.deepEqual(env.presses, []);
  popup.yes.ariaDisabled = false;
  await env.clock.advance(500);
  assert.deepEqual(env.presses, []);
  enabled = true;
  await env.clock.advance(50);
  assert.equal((await pending).success, true);
  assert.deepEqual(env.presses, ["__mbox-btn-1"]);
});

test("times out without pressing Yes in an unrelated popup or No in a save popup", async () => {
  const env = createEnvironment();
  env.addDialog("unrelated", "other-yes", "Do you want to delete ?");
  const popup = env.addDialog("__info1", "__mbox-btn-1");
  popup.yes.textContent = "No";
  const pending = env.confirm();

  await env.clock.advance(5000);
  const result = await pending;
  assert.equal(result.success, false);
  assert.match(result.error, /5000 ms/);
  assert.deepEqual(env.presses, []);
  env.addDialog("too-late", "late-yes");
  await env.clock.advance(1000);
  assert.deepEqual(env.presses, []);
});

test("reports a failed press without retrying the confirmation", async () => {
  const env = createEnvironment();
  const popup = env.addDialog("__info1", "__mbox-btn-1");
  let attempts = 0;
  popup.yesControl.firePress = () => {
    attempts++;
    throw new Error("SAP press failed");
  };
  const pending = env.confirm();
  await env.clock.advance(10000);
  const result = await pending;
  assert.equal(result.success, false);
  assert.equal(result.error, "SAP press failed");
  assert.equal(attempts, 1);
});
