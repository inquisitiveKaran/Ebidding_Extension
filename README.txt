COF BID AUTOFILL — FAST VERSION 2.0

1. EDIT manifest.json
Replace:
  https://YOUR-SAP-HOST/*
with the exact SAP website origin, for example:
  https://portal.example.com/*

2. INSTALL
Chrome:
  chrome://extensions/
Edge:
  edge://extensions/

Turn ON Developer mode -> Load unpacked -> select this folder.

3. CONFIGURE
Open the bidding page, refresh once, click extension icon.
Enter:
  5576497222
  5576579570

Enter one COF_ORDER_ID per line, without an amount.
For each matching row, the extension reads the Freight column
(SAP column idUtclOrdAckCol_41) and calculates:
  deduction = Math.floor(freight * 0.02)
  bid amount = freight - deduction
For example, freight 744 gives deduction 14 and bid amount 730.
Rows with missing or invalid freight are skipped and reported.

Click Save configuration.
Click Run test now to fill the configured rows, press Save, and confirm Yes.
Run test now enables disabled Bid Amount inputs before filling them.

4. CURRENT TEST MODE
Run test now executes immediately without waiting for the timer.
Timer monitoring is diagnostic and does not execute bids automatically.
The current test flow always presses Save and confirms Yes after filling,
including when the Automatically click Save checkbox is unchecked.

5. FAST EXECUTION
- Reads table rows
- One pass through rows
- Looks up configured COF ID
- Reads that row's Freight column and calculates the bid amount
- Enables the Bid Amount input and updates it through SAP UI5
- Verifies the SAP model, presses Save, and confirms Yes
- Stops

6. FIRST TEST
Reload the extension and refresh the bidding page after updating these files.
Enter one COF order ID per line and click Run test now.
Check that the entered bid matches freight - Math.floor(freight * 0.02).
Existing saved configurations load as IDs only; old bid amounts are ignored.
