
import { getStore } from "@netlify/blobs";

const db = getStore({
  name: "kavxy-demo-wallets",
  consistency: "strong"
});

function walletKey(userId) {
  const id = String(userId);

  if (!/^[1-9]\d{0,19}$/.test(id)) {
    throw new Error("Invalid user ID");
  }

  return `wallet-${id}`;
}

export async function getWallet(userId) {
  const key = walletKey(userId);

  const wallet = await db.get(key, {
    type: "json"
  });

  return wallet || null;
}

export async function createWallet(userId) {
  const key = walletKey(userId);

  const existing = await getWallet(userId);

  if (existing) {
    return existing;
  }

  const wallet = {
    userId: String(userId),
    balance: 50000,
    currency: "MMK",
    mode: "DEMO",
    status: "ACTIVE",
    transactions: [],
    createdAt: new Date().toISOString()
  };

  await db.setJSON(key, wallet);

  return wallet;
}

export async function getOrCreateWallet(userId) {
  const wallet = await getWallet(userId);

  if (wallet) {
    return wallet;
  }

  return createWallet(userId);
}

export async function getWalletBalance(userId) {
  const wallet = await getOrCreateWallet(userId);

  return {
    balance: wallet.balance,
    currency: wallet.currency,
    mode: wallet.mode,
    status: wallet.status
  };
}

export async function getWalletHistory(userId) {
  const wallet = await getOrCreateWallet(userId);

  return wallet.transactions || [];
}

// =================================
// DEMO PIN SIMULATION
// =================================

export async function getDemoPinStatus(userId) {
  const wallet = await getOrCreateWallet(userId);

  return {
    enabled: wallet.mode === "DEMO",
    mode: "DEMO",
    simulationOnly: true,
    pinLength: 6
  };
}

export async function verifyDemoPin(userId, pin) {
  const wallet = await getOrCreateWallet(userId);

  if (wallet.mode !== "DEMO") {
    throw new Error("Demo accounts only");
  }

  if (wallet.status !== "ACTIVE") {
    throw new Error("Wallet is not active");
  }

  const verified =
    typeof pin === "string" &&
    pin === "123456";

  return {
    verified,
    mode: "DEMO",
    simulationOnly: true,
    message: verified
      ? "Demo PIN verified"
      : "Incorrect demo PIN"
  };
}
