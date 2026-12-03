
"use strict";

const tg = window.Telegram?.WebApp;

if (tg) {
  tg.ready();
  tg.expand();
}

const $ = (id) => document.getElementById(id);

// Temporary demo account
const account = {
  name: "Kavxy Customer",
  balance: 50000,
  pin: "123456",
  transactions: []
};

const content = $("content");

function money(amount) {
  return Number(amount).toLocaleString() + " MMK";
}

function updateBalance() {
  $("balance").textContent = money(account.balance);
}

function addTransaction(type, amount) {
  account.transactions.unshift({
    id: crypto.randomUUID(),
    type,
    amount,
    date: new Date().toLocaleString()
  });
}

function showHome() {
  content.innerHTML = `
    <div class="panel">
      <h3>Welcome to Kavxy Pay</h3>
      <p>Your personal demo wallet.</p>

      <button class="primary-btn" id="demoBuy">
        Test Shop Payment — 5,000 MMK
      </button>
    </div>
  `;

  $("demoBuy").onclick = showPayment;
}

function showTopUp() {
  content.innerHTML = `
    <div class="panel">
      <h3>Demo Wallet Top Up</h3>

      <p>Simulation only. No real money.</p>

      <input
        id="amount"
        type="number"
        min="1000"
        max="100000"
        step="1000"
        placeholder="Demo amount"
      >

      <button class="primary-btn" id="addBalance">
        Add Demo Balance
      </button>
    </div>
  `;

  $("addBalance").onclick = () => {
    const amount = Number($("amount").value);

    if (
      !Number.isSafeInteger(amount) ||
      amount < 1000 ||
      amount > 100000 ||
      amount % 1000 !== 0
    ) {
      alert("Enter a valid demo amount.");
      return;
    }

    account.balance += amount;

    addTransaction("Demo Top Up", amount);

    updateBalance();
    showHistory();
  };
}

function showHistory() {
  content.innerHTML = `
    <div class="panel" id="historyPanel">
      <h3>Transaction History</h3>
    </div>
  `;

  const panel = $("historyPanel");

  if (!account.transactions.length) {
    const p = document.createElement("p");
    p.textContent = "No transactions yet.";
    panel.appendChild(p);
    return;
  }

  account.transactions.forEach((tx) => {
    const row = document.createElement("div");
    row.className = "transaction";

    const details = document.createElement("div");

    const title = document.createElement("strong");
    title.textContent = tx.type;

    const date = document.createElement("p");
    date.textContent = tx.date;
    date.style.fontSize = "11px";
    date.style.color = "#94a3b8";

    const amount = document.createElement("strong");

    amount.textContent =
      (tx.amount > 0 ? "+" : "") + money(tx.amount);

    amount.style.color =
      tx.amount > 0 ? "#22c55e" : "#f87171";

    details.append(title, date);
    row.append(details, amount);
    panel.appendChild(row);
  });
}

function showSecurity() {
  content.innerHTML = `
    <div class="panel">
      <h3>Demo PIN Security</h3>

      <p>Test PIN: 123456</p>

      <p style="margin-top:12px;color:#94a3b8">
        Never enter your real banking PIN,
        password or OTP.
      </p>
    </div>
  `;
}

function showPayment() {
  const price = 5000;

  content.innerHTML = `
    <div class="panel">
      <h3>Confirm Demo Payment</h3>

      <p>Kavxy Game Shop</p>

      <h2 style="margin:20px 0">
        5,000 MMK
      </h2>

      <p>Use the test PIN: 123456</p>

      <input
        id="paymentPin"
        type="password"
        inputmode="numeric"
        maxlength="6"
        autocomplete="off"
        placeholder="6-digit demo PIN"
      >

      <button class="primary-btn" id="confirmPay">
        Confirm Demo Payment
      </button>
    </div>
  `;

  $("confirmPay").onclick = () => {
    const pin = $("paymentPin").value;

    if (!/^\d{6}$/.test(pin)) {
      alert("Enter 6 digits.");
      return;
    }

    if (pin !== account.pin) {
      $("paymentPin").value = "";
      alert("Incorrect demo PIN.");
      return;
    }

    if (account.balance < price) {
      alert("Insufficient demo balance.");
      return;
    }

    $("confirmPay").disabled = true;

    account.balance -= price;

    addTransaction("Demo Shop Payment", -price);

    updateBalance();

    content.innerHTML = `
      <div class="panel">
        <h3 style="color:#22c55e">
          Demo Payment Successful
        </h3>

        <h2>5,000 MMK</h2>

        <p style="margin-top:15px">
          Remaining demo balance:
          ${money(account.balance)}
        </p>

        <button class="primary-btn" id="viewHistory">
          View Transaction
        </button>
      </div>
    `;

    $("viewHistory").onclick = showHistory;
  };
}

function showProfile() {
  content.innerHTML = `
    <div class="panel">
      <h3>My Account</h3>

      <p>Account type: Personal Demo</p>

      <p style="margin-top:12px">
        Status: Simulation
      </p>

      <p style="margin-top:12px">
        Currency: MMK (Demo)
      </p>
    </div>
  `;
}

$("topup").onclick = showTopUp;
$("history").onclick = showHistory;
$("security").onclick = showSecurity;

$("home").onclick = showHome;
$("wallet").onclick = showTopUp;
$("transactions").onclick = showHistory;
$("profile").onclick = showProfile;

updateBalance();
showHome();
