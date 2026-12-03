import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";

import {
  getCustomer
} from "./customers.mjs";

import {
  getGames
} from "./catalog.mjs";

import {
  createPriceSnapshot
} from "./reseller-prices.mjs";

import {
  getPaymentMethod
} from "./payment-methods.mjs";

import {
  getAdminReceipt
} from "./receipts.mjs";

const db = getStore({
  name: "kavxy-v6-orders",
  consistency: "strong"
});

function requireAdmin(userId) {
  if (
    !process.env.ADMIN_ID ||
    String(userId) !== String(process.env.ADMIN_ID)
  ) {
    throw new Error("Access denied");
  }
}

function orderKey(orderId) {
  const id = String(orderId || "");

  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    throw new Error("Invalid order ID");
  }

  return `order-${id}`;
}

// Internal server-side lookup
async function readOrder(orderId) {
  return await db.get(
    orderKey(orderId),
    { type: "json" }
  );
}

// Save order
async function saveOrder(order) {
  order.updatedAt = new Date().toISOString();

  await db.setJSON(
    orderKey(order.orderId),
    order
  );

  return order;
}

// Check order ownership
async function ownedOrder(orderId, userId) {
  const order = await readOrder(orderId);

  if (
    !order ||
    order.customerId !== String(userId)
  ) {
    throw new Error("Order not found");
  }

  return order;
}

// Remove private accounting information
function customerView(order) {
  const {
    unitCost,
    totalCost,
    grossProfit,
    reviewedBy,
    ...safeOrder
  } = order;

  return safeOrder;
}

// ========================
// CREATE DEMO ORDER
// ========================

export async function createOrder(
  userId,
  data
) {
  const customer = await getCustomer(userId);

  if (
    !customer ||
    customer.status !== "ACTIVE"
  ) {
    throw new Error("Active customer required");
  }

  const games = await getGames();

  const game = games.find(
    g => g.id === data.gameId &&
    g.active === true
  );

  if (!game) {
    throw new Error("Game unavailable");
  }

  const gameUserId = String(
    data.gameUserId || ""
  );

  const serverId = String(
    data.serverId || ""
  );

  if (!/^\d{3,20}$/.test(gameUserId)) {
    throw new Error("Invalid Game ID");
  }

  if (
    game.serverRequired &&
    !/^\d{1,10}$/.test(serverId)
  ) {
    throw new Error("Invalid Server ID");
  }

  // Real verification is not connected yet.
  // Only clearly labeled demo orders
  // are supported by this module.

  const snapshot = await createPriceSnapshot(
    userId,
    data.gameId,
    data.packageId,
    data.quantity ?? 1
  );

  if (snapshot.totalPrice <= 0) {
    throw new Error("Invalid order price");
  }

  const now = new Date().toISOString();

  const order = {
    ...snapshot,

    orderId:
      `KX-${randomUUID().slice(0, 16)}`,

    customerId: String(userId),
    gameName: game.name,
    gameUserId,

    serverId: game.serverRequired
      ? serverId
      : null,

    verificationStatus: "DEMO_UNVERIFIED",

    paymentMethod: null,
    paymentStatus: "UNPAID",
    receiptId: null,

    status: "AWAITING_PAYMENT",

    mode: "DEMO",
    currency: "MMK",

    createdAt: now,
    updatedAt: now,
    completedAt: null,

    history: [{
      status: "AWAITING_PAYMENT",
      at: now
    }]
  };

  await saveOrder(order);

  return customerView(order);
}

// ========================
// CUSTOMER ORDER ACCESS
// ========================

export async function getCustomerOrder(
  orderId,
  userId
) {
  const order = await ownedOrder(
    orderId,
    userId
  );

  return customerView(order);
}

// ========================
// PAYMENT METHOD
// ========================

export async function selectOrderPayment(
  orderId,
  userId,
  methodId
) {
  const order = await ownedOrder(
    orderId,
    userId
  );

  if (
    ![
      "AWAITING_PAYMENT",
      "AWAITING_RECEIPT"
    ].includes(order.status)
  ) {
    throw new Error("Cannot change payment");
  }

  const method = await getPaymentMethod(
    methodId
  );

  if (!method || !method.enabled) {
    throw new Error("Payment unavailable");
  }

  order.paymentMethod = method.id;
  order.status = "AWAITING_RECEIPT";

  order.history.push({
    status: order.status,
    at: new Date().toISOString()
  });

  await saveOrder(order);

  return customerView(order);
}

// ========================
// ATTACH DEMO RECEIPT
// ========================

// Call only with a receipt returned by
// the server-side submitReceipt function.

export async function attachOrderReceipt(
  orderId,
  userId,
  receipt
) {
  const order = await ownedOrder(
    orderId,
    userId
  );

  if (
    order.status !== "AWAITING_RECEIPT"
  ) {
    throw new Error("Invalid order status");
  }

  if (
    !receipt ||
    receipt.orderId !== order.orderId ||
    receipt.customerId !== String(userId) ||
    receipt.paymentMethod !== order.paymentMethod ||
    receipt.amount !== order.totalPrice ||
    receipt.status !== "PENDING" ||
    receipt.mode !== "DEMO"
  ) {
    throw new Error("Invalid receipt");
  }

  order.receiptId = receipt.receiptId;
  order.paymentStatus = "UNDER_REVIEW";
  order.status = "PAYMENT_REVIEW";

  order.history.push({
    status: order.status,
    at: new Date().toISOString()
  });

  await saveOrder(order);

  return customerView(order);
}

// ========================
// ADMIN ORDER ACCESS
// ========================

export async function getAdminOrder(
  orderId,
  adminId
) {
  requireAdmin(adminId);

  return await readOrder(orderId);
}

// ========================
// ADMIN PAYMENT REVIEW
// ========================

// Synchronize a receipt already reviewed
// by the receipts.mjs module.

export async function applyReceiptDecision(
  orderId,
  adminId
) {
  requireAdmin(adminId);

  const order = await readOrder(orderId);

  if (
    !order ||
    order.status !== "PAYMENT_REVIEW"
  ) {
    throw new Error("Invalid order status");
  }

  const receipt = await getAdminReceipt(
    order.receiptId,
    adminId
  );

  if (
    !receipt ||
    receipt.orderId !== order.orderId ||
    receipt.customerId !== order.customerId ||
    receipt.amount !== order.totalPrice ||
    receipt.paymentMethod !== order.paymentMethod ||
    receipt.mode !== "DEMO"
  ) {
    throw new Error("Invalid receipt");
  }

  switch (receipt.status) {
    case "APPROVED":
      order.paymentStatus = "DEMO_APPROVED";
      order.status = "PROCESSING";
      break;

    case "REJECTED":
      order.paymentStatus = "REJECTED";
      order.status = "REJECTED";
      break;

    case "RESUBMIT":
      order.paymentStatus = "UNPAID";
      order.status = "AWAITING_RECEIPT";
      order.receiptId = null;
      break;

    default:
      throw new Error("Receipt not reviewed");
  }

  order.reviewedBy = String(adminId);

  order.history.push({
    status: order.status,
    at: new Date().toISOString()
  });

  return await saveOrder(order);
}

// ========================
// COMPLETE DEMO ORDER
// ========================

export async function completeOrder(
  orderId,
  adminId
) {
  requireAdmin(adminId);

  const order = await readOrder(orderId);

  if (!order) {
    throw new Error("Order not found");
  }

  if (order.status === "COMPLETED") {
    return order;
  }

  if (
    order.mode !== "DEMO" ||
    order.status !== "PROCESSING" ||
    order.paymentStatus !== "DEMO_APPROVED"
  ) {
    throw new Error("Order cannot be completed");
  }

  const now = new Date().toISOString();

  order.status = "COMPLETED";
  order.completedAt = now;
  order.reviewedBy = String(adminId);

  order.history.push({
    status: "COMPLETED",
    at: now
  });

  return await saveOrder(order);
}

// ========================
// CANCEL ORDER
// ========================

export async function cancelOrder(
  orderId,
  userId
) {
  const order = await ownedOrder(
    orderId,
    userId
  );

  if (
    ![
      "AWAITING_PAYMENT",
      "AWAITING_RECEIPT"
    ].includes(order.status)
  ) {
    throw new Error("Order cannot be cancelled");
  }

  order.status = "CANCELLED";

  order.history.push({
    status: "CANCELLED",
    at: new Date().toISOString()
  });

  await saveOrder(order);

  return customerView(order);
}

// ========================
// ORDER LIST
// ========================

async function readAllOrders() {
  const orders = [];

  for await (
    const page of db.list({
      prefix: "order-",
      paginate: true
    })
  ) {
    for (const blob of page.blobs) {
      const order = await db.get(
        blob.key,
        { type: "json" }
      );

      if (order) orders.push(order);
    }
  }

  return orders.sort(
    (a, b) =>
      new Date(b.createdAt) -
      new Date(a.createdAt)
  );
}

// Customer order history
export async function getMyOrders(userId) {
  const orders = await readAllOrders();

  return orders
    .filter(
      o => o.customerId === String(userId)
    )
    .slice(0, 50)
    .map(customerView);
}

// Admin order list
export async function listOrders(
  adminId,
  status = "ALL"
) {
  requireAdmin(adminId);

  const orders = await readAllOrders();

  return orders.filter(
    o => status === "ALL" ||
    o.status === status
  );
}

// Completed orders for accounting
export async function getCompletedOrders(
  adminId,
  startTime,
  endTime
) {
  requireAdmin(adminId);

  const start = Date.parse(startTime);
  const end = Date.parse(endTime);

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start >= end
  ) {
    throw new Error("Invalid report period");
  }

  const orders = await listOrders(
    adminId,
    "COMPLETED"
  );

  return orders.filter(order => {
    const time = Date.parse(
      order.completedAt
    );

    return (
      order.mode === "DEMO" &&
      time >= start &&
      time < end
    );
  });
}

// ========================
// ADMIN ORDER STATISTICS
// ========================

export async function getOrderStats(adminId) {
  const orders = await listOrders(adminId);

  const count = status =>
    orders.filter(
      o => o.status === status
    ).length;

  return {
    total: orders.length,
    awaitingPayment: count("AWAITING_PAYMENT"),
    awaitingReceipt: count("AWAITING_RECEIPT"),
    paymentReview: count("PAYMENT_REVIEW"),
    processing: count("PROCESSING"),
    completed: count("COMPLETED"),
    rejected: count("REJECTED"),
    cancelled: count("CANCELLED")
  };
}

// ========================
// ADMIN ORDER MENU
// ========================

export function buildOrderAdminMenu(adminId) {
  requireAdmin(adminId);

  return {
    inline_keyboard: [
      [{
        text: "📋 All Orders",
        callback_data: "O:LIST:ALL"
      }],
      [{
        text: "💳 Awaiting Payment",
        callback_data: "O:LIST:AWAITING_PAYMENT"
      }],
      [{
        text: "🖼 Awaiting Receipt",
        callback_data: "O:LIST:AWAITING_RECEIPT"
      }],
      [{
        text: "🔍 Payment Review",
        callback_data: "O:LIST:PAYMENT_REVIEW"
      }],
      [{
        text: "⏳ Processing",
        callback_data: "O:LIST:PROCESSING"
      }],
      [{
        text: "✅ Completed",
        callback_data: "O:LIST:COMPLETED"
      }],
      [{
        text: "❌ Rejected",
        callback_data: "O:LIST:REJECTED"
      }],
      [{
        text: "🔎 Search Order",
        callback_data: "O:SEARCH"
      }],
      [{
        text: "📊 Order Statistics",
        callback_data: "O:STATS"
      }],
      [{
        text: "⬅️ Back to Admin",
        callback_data: "O:BACK"
      }]
    ]
  };
    }
    
