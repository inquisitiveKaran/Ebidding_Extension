const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const popupSource = fs.readFileSync(path.join(__dirname, "..", "popup.js"), "utf8");

async function openPopup(initialStorage = {}) {
  const storage = { ...initialStorage };
  const elements = Object.fromEntries(
    ["bids", "save", "test", "status", "enabled", "autoSubmit"].map(id => [id, {
      value: "",
      checked: false,
      textContent: "",
      listeners: {},
      addEventListener(name, callback) { this.listeners[name] = callback; }
    }])
  );
  const messages = [];
  let onReady;
  const context = vm.createContext({
    console: { log() {}, error() {} },
    document: {
      getElementById: id => elements[id],
      addEventListener: (name, callback) => { onReady = callback; }
    },
    chrome: {
      storage: { local: {
        get: async defaults => ({ ...defaults, ...storage }),
        set: async values => Object.assign(storage, values)
      } },
      tabs: {
        query: async () => [{ id: 42 }],
        sendMessage: async (tabId, message) => {
          messages.push({ tabId, ...message });
          return { message: "Run completed" };
        }
      }
    }
  });
  vm.runInContext(popupSource, context, { filename: "popup.js" });
  onReady();
  await new Promise(resolve => setImmediate(resolve));
  return {
    storage, elements, messages,
    click: id => elements[id].listeners.click()
  };
}

test("saves ID-only lines, trims whitespace, removes duplicates and preserves leading zeros", async () => {
  const popup = await openPopup();
  popup.elements.bids.value = " 5579620767 \r\n\r\n000102\n5579620767\n";
  popup.elements.enabled.checked = true;
  await popup.click("save");
  assert.deepEqual(Array.from(popup.storage.orderIds), ["5579620767", "000102"]);
  assert.equal(popup.storage.enabled, true);
  assert.match(popup.elements.status.textContent, /Saved 2 COF order ID\(s\)/);
  assert.equal(popup.storage.bids, undefined);
});

for (const text of ["5579620767,629", "COF123", "5579620767 5579620768"]) {
  test(`rejects invalid ID-only input ${JSON.stringify(text)} before saving or running`, async () => {
    const popup = await openPopup({ orderIds: ["5579620768"] });
    popup.elements.bids.value = text;
    for (const action of ["save", "test"]) {
      await popup.click(action);
      assert.match(popup.elements.status.textContent, /Line 1: enter only COF_ORDER_ID/);
      assert.deepEqual(popup.storage.orderIds, ["5579620768"]);
      assert.deepEqual(popup.messages, []);
    }
  });
}

test("Run test now saves the ID list before sending RUN_NOW", async () => {
  const popup = await openPopup();
  popup.elements.bids.value = "5579620767\n5579620768";
  await popup.click("test");
  assert.deepEqual(Array.from(popup.storage.orderIds), ["5579620767", "5579620768"]);
  assert.deepEqual(popup.messages, [{ tabId: 42, type: "RUN_NOW" }]);
  assert.equal(popup.elements.status.textContent, "Run completed");
});

test("loads old configurations as IDs without their old bid amounts", async () => {
  const popup = await openPopup({
    bidsText: "5579620767,629\n5579620768,700",
    bids: { "5579620767": "629", "5579620768": "700" }
  });
  assert.equal(popup.elements.bids.value, "5579620767\n5579620768");
  await popup.click("save");
  assert.deepEqual(Array.from(popup.storage.orderIds), ["5579620767", "5579620768"]);
});

test("loads the new ID list in preference to old configurations", async () => {
  const popup = await openPopup({ orderIds: [], bids: { "5579620767": "629" } });
  assert.equal(popup.elements.bids.value, "");
});
