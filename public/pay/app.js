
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

async function api(action) {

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
      title.textContent = tx.type || "Demo transaction";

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

function showTopUp() {

  showPanel(
    "Demo Top Up",
    "Backend demo top-up is not available yet. Do not transfer real money."
  );
}

function showSecurity() {

  showPanel(
    "Demo PIN Security",
    "Demo PIN verification is coming soon. Never enter a real banking PIN or OTP."
  );
}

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

$("topup").onclick = showTopUp;
$("history").onclick = showHistory;
$("security").onclick = showSecurity;

$("home").onclick = showHome;
$("wallet").onclick = refreshBalance;
$("transactions").onclick = showHistory;
$("profile").onclick = showProfile;

loadAccount();
