import { getStore } from "@netlify/blobs";

const db = getStore({
  name: "kavxy-v6-payment-methods",
  consistency: "strong"
});

const DEFAULT_METHODS = [
  {
    id: "KBZPAY",
    name: "KBZPay",
    icon: "💙",
    enabled: true,
    mode: "DEMO"
  },
  {
    id: "WAVE",
    name: "Wave Money",
    icon: "💛",
    enabled: true,
    mode: "DEMO"
  },
  {
    id: "KAVXY",
    name: "Kavxy Pay",
    icon: "💜",
    enabled: true,
    mode: "DEMO"
  }
];

function requireAdmin(userId) {
  if (
    !process.env.ADMIN_ID ||
    String(userId) !== String(process.env.ADMIN_ID)
  ) {
    throw new Error("Access denied");
  }
}

// Get all payment methods
export async function getPaymentMethods() {
  const saved = await db.get(
    "methods",
    { type: "json" }
  );

  return DEFAULT_METHODS.map(method => ({
    ...method,
    enabled:
      typeof saved?.[method.id] === "boolean"
        ? saved[method.id]
        : method.enabled
  }));
}

// Get enabled methods
export async function getActivePaymentMethods() {
  const methods = await getPaymentMethods();

  return methods.filter(
    method => method.enabled
  );
}

// Find payment method
export async function getPaymentMethod(id) {
  const methods = await getPaymentMethods();

  return methods.find(
    method => method.id === id
  ) || null;
}

// Enable or disable payment method
export async function setPaymentEnabled(
  methodId,
  enabled,
  adminId
) {
  requireAdmin(adminId);

  if (
    !DEFAULT_METHODS.some(
      method => method.id === methodId
    )
  ) {
    throw new Error("Invalid payment method");
  }

  if (typeof enabled !== "boolean") {
    throw new Error("Invalid status");
  }

  const saved = await db.get(
    "methods",
    { type: "json" }
  ) || {};

  saved[methodId] = enabled;

  await db.setJSON("methods", saved);

  return await getPaymentMethod(methodId);
}

// Customer payment keyboard
export async function buildPaymentMenu() {
  const methods =
    await getActivePaymentMethods();

  return {
    inline_keyboard: [
      ...methods.map(method => [{
        text:
          `${method.icon} ${method.name} Demo`,
        callback_data:
          `PM:SELECT:${method.id}`
      }]),
      [{
        text: "❌ Cancel Order",
        callback_data: "PM:CANCEL"
      }]
    ]
  };
}

// Admin payment settings
export async function buildPaymentAdminMenu(
  adminId
) {
  requireAdmin(adminId);

  const methods = await getPaymentMethods();

  return {
    inline_keyboard: [
      ...methods.map(method => [{
        text:
          `${method.name}: ` +
          (method.enabled
            ? "🟢 ON"
            : "🔴 OFF"),

        callback_data:
          `PA:TOGGLE:${method.id}`
      }]),
      [{
        text: "📋 Review Demo Receipts",
        callback_data: "PA:RECEIPTS"
      }],
      [{
        text: "⬅️ Back to Admin",
        callback_data: "PA:BACK"
      }]
    ]
  };
}

// Payment instructions
export async function buildPaymentInstructions(
  methodId,
  orderId,
  amount
) {
  const method =
    await getPaymentMethod(methodId);

  if (!method || !method.enabled) {
    throw new Error("Payment method unavailable");
  }

  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0
  ) {
    throw new Error("Invalid amount");
  }

  return [
    "💳 KAVXY DEMO PAYMENT",
    "",
    `Order ID: ${orderId}`,
    `Method: ${method.name}`,
    `Amount: ${amount.toLocaleString()} MMK`,
    "",
    "စမ်းသပ်ပြေစာပုံ ပေးပို့ပါ။",
    "",
    "Simulation Only",
    "ငွေအစစ် မလွှဲပါနှင့်။",
    "ပြေစာအစစ်၊ PIN၊ OTP မပေးပို့ပါနှင့်။"
  ].join("\n");
        }

