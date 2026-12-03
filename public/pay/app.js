
"use strict";

const tg = window.Telegram?.WebApp;
const API = "/.netlify/functions/payment";
const $ = (id) => document.getElementById(id);
const content = $("content");

let account = null;

if (tg) {
  tg.ready();
  tg.expand();
}

function money(amount) {
  return Number(amount).toLocaleString() + " MMK";
}

// ==============================
// BACKEND API
// ==============================

async function api(action, extra = {}) {

  if (!tg?.initData) {
    throw new Error(
      "Please open Kavxy Pay from Telegram Bot."
    );
  }

  const response = await fetch(API, {
    method: "POST",

    headers: {
      "Content-Type": "application/json"
    },

    body: JSON.stringify({
      ...extra,
      action,
      initData: tg.initData
    })
  });

  const data = await response.json();

  if (!response.ok || !data.success) {
    throw new Error(
      data.error || "Request failed"
    );
  }

  return data;
}

// ==============================
// PANEL
// ==============================

function showPanel(title, message) {

  content.replaceChildren();

  const panel = document.createElement("div");
  panel.className = "panel";

  const heading = document.createElement("h3");
  heading.textContent = title;

  const paragraph = document.createElement("p");
  paragraph.textContent = message;

  panel.append(heading, paragraph);
  content.appendChild(panel);

  return panel;
}

function showError(error) {

  const panel = showPanel(
    "Connection Error",
    error.message
  );

  const retry = document.createElement("button");

  retry.className = "primary-btn";
  retry.textContent = "Try Again";
  retry.onclick = loadAccount;

  panel.appendChild(retry);
}

// ==============================
// ACCOUNT
// ==============================

async function loadAccount() {

  account = null;

  $("balance").textContent = "Loading...";

  showPanel(
    "Connecting",
    "Loading your demo wallet..."
  );

  try {

    const data = await api("account");

    account = data;

    $("username").textContent =
      data.user.firstName || "Kavxy Customer";

    $("balance").textContent =
      money(data.wallet.balance);

    showHome();

  } catch (error) {

    $("balance").textContent = "Unavailable";
    showError(error);

  }
}

// ==============================
// HOME
// ==============================

function showHome() {

  if (!account) {
    return loadAccount();
  }

  const panel = showPanel(
    "Welcome to Kavxy Pay",
    "Your Telegram demo wallet is connected."
  );

  const button = document.createElement("button");

  button.className = "primary-btn";
  button.textContent = "Refresh Balance";
  button.onclick = refreshBalance;

  panel.appendChild(button);
}

// ==============================
// BALANCE
// ==============================

async function refreshBalance() {

  try {

    const data = await api("balance");

    $("balance").textContent =
      money(data.balance);

    if (account) {
      account.wallet.balance = data.balance;
    }

    showPanel(
      "Balance Updated",
      money(data.balance) + " — Demo only"
    );

  } catch (error) {
    showError(error);
  }
}

// ==============================
// TRANSACTION HISTORY
// ==============================

async function showHistory() {

  showPanel(
    "Transaction History",
    "Loading transactions..."
  );

  try {

    const data = await api("history");

    const panel = showPanel(
      "Transaction History",
      data.transactions.length
        ? "Demo transactions"
        : "No transactions yet."
    );

    for (const tx of data.transactions) {

      const row = document.createElement("div");
      row.className = "transaction";

      const details = document.createElement("div");

      const title = document.createElement("strong");
      title.textContent =
        tx.type || "Demo transaction";

      const date = document.createElement("p");

      date.textContent =
        tx.date || tx.createdAt || "";

      date.style.fontSize = "11px";
      date.style.color = "#94a3b8";

      const amount = document.createElement("strong");

      amount.textContent =
        (tx.amount > 0 ? "+" : "") +
        money(tx.amount);

      amount.style.color =
        tx.amount > 0 ? "#22c55e" : "#f87171";

      details.append(title, date);
      row.append(details, amount);

      panel.appendChild(row);
    }

  } catch (error) {
    showError(error);
  }
}

// ==============================
// DEMO TOP UP
// ==============================

function showTopUp() {

  showPanel(
    "Demo Top Up",
    "Backend demo top-up is not available yet. Do not transfer real money."
  );
}

// ==============================
// DEMO PIN KEYPAD
// ==============================

async function showSecurity() {

  const panel = showPanel(
    "Demo PIN Verification",
    "Use the public test code 123456 only. Never enter a real banking PIN or OTP."
  );

  let pin = "";
  let busy = false;

  const dots = document.createElement("div");
  dots.className = "pin-dots";

  const indicators = [];

  for (let i = 0; i < 6; i++) {

    const dot = document.createElement("span");

    dot.className = "pin-dot";
    dot.textContent = "○";

    indicators.push(dot);
    dots.appendChild(dot);
  }

  const status = document.createElement("p");

  status.className = "pin-status";
  status.textContent = "Checking demo status...";
  status.setAttribute("aria-live", "polite");

  const keypad = document.createElement("div");
  keypad.className = "pin-keypad";

  const keys = [
    "1", "2", "3",
    "4", "5", "6",
    "7", "8", "9",
    "Clear", "0", "⌫"
  ];

  const buttons = [];

  function updateDots() {

    indicators.forEach((dot, index) => {

      dot.textContent =
        index < pin.length ? "●" : "○";

      dot.classList.toggle(
        "filled",
        index < pin.length
      );
    });
  }

  function setDisabled(value) {

    buttons.forEach(button => {
      button.disabled = value;
    });
  }

  async function verifyPin() {

    if (busy || pin.length !== 6) {
      return;
    }

    // Only the documented public demo code
    // is sent to the server.

    if (pin !== "123456") {

      pin = "";
      updateDots();

      status.textContent =
        "Incorrect test code. Use 123456.";

      status.style.color = "#f87171";

      return;
    }

    busy = true;
    setDisabled(true);

    status.textContent = "Verifying demo code...";
    status.style.color = "#94a3b8";

    try {

      const data = await api("verify_pin", {
        pin: "123456"
      });

      if (data.verified === true) {

        status.textContent =
          "✓ Demo verification successful";

        status.style.color = "#22c55e";

      } else {

        status.textContent =
          "Demo verification failed";

        status.style.color = "#f87171";
      }

    } catch (error) {

      status.textContent = error.message;
      status.style.color = "#f87171";

    } finally {

      pin = "";
      busy = false;

      updateDots();
      setDisabled(false);
    }
  }

  for (const key of keys) {

    const button = document.createElement("button");

    button.type = "button";
    button.className = "pin-key";
    button.textContent = key;
    button.disabled = true;

    button.onclick = () => {

      if (busy) return;

      status.textContent = "Enter test code 123456";
      status.style.color = "#94a3b8";

      if (key === "Clear") {

        pin = "";

      } else if (key === "⌫") {

        pin = pin.slice(0, -1);

      } else if (pin.length < 6) {

        pin += key;
      }

      updateDots();

      if (pin.length === 6) {
        verifyPin();
      }
    };

    buttons.push(button);
    keypad.appendChild(button);
  }

  panel.append(dots, status, keypad);

  const back = document.createElement("button");

  back.className = "primary-btn";
  back.textContent = "Back to Home";
  back.onclick = showHome;

  panel.appendChild(back);

  try {

    const data = await api("pin_status");

    if (
      data.enabled !== true ||
      data.simulationOnly !== true
    ) {
      throw new Error("Demo verification unavailable");
    }

    status.textContent = "Enter test code 123456";

    setDisabled(false);

  } catch (error) {

    status.textContent = error.message;
    status.style.color = "#f87171";
  }
}

// ==============================
// PROFILE
// ==============================

function showProfile() {

  if (!account) {
    return loadAccount();
  }

  const panel = showPanel(
    "My Demo Account",
    account.user.firstName || "Kavxy Customer"
  );

  const fields = [
    "Telegram ID: " + account.user.id,
    "Account Mode: DEMO",
    "Currency: MMK",
    "Status: " + account.wallet.status
  ];

  for (const value of fields) {

    const p = document.createElement("p");

    p.textContent = value;
    p.style.marginTop = "12px";

    panel.appendChild(p);
  }
}

// ==============================
// NAVIGATION
// ==============================

$("topup").onclick = showTopUp;
$("history").onclick = showHistory;
$("security").onclick = showSecurity;

$("home").onclick = showHome;
$("wallet").onclick = refreshBalance;
$("transactions").onclick = showHistory;
$("profile").onclick = showProfile;

loadAccount();
    
