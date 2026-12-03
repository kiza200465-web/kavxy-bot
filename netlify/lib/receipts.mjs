
import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";

import {
  extractPhoto
} from "./images.mjs";

import {
  getPaymentMethod
} from "./payment-methods.mjs";

const db = getStore({
  name: "kavxy-v6-receipts",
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

function validateId(value) {
  const id = String(value || "");

  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    throw new Error("Invalid ID");
  }

  return id;
}

function receiptKey(receiptId) {
  return `receipt-${validateId(receiptId)}`;
}

// Internal receipt lookup
async function readReceipt(receiptId) {
  return await db.get(
    receiptKey(receiptId),
    { type: "json" }
  );
}

// Submit demo receipt
// Order must come from server-side storage.
export async function submitReceipt(
  order,
  userId,
  message
) {
  if (
    !order ||
    String(order.customerId) !== String(userId)
  ) {
    throw new Error("Access denied");
  }

  if (
    String(message?.from?.id) !== String(userId) ||
    String(message?.chat?.id) !== String(userId) ||
    message?.chat?.type !== "private"
  ) {
    throw new Error("Invalid message");
  }

  if (
    order.mode !== "DEMO" ||
    order.status !== "AWAITING_RECEIPT"
  ) {
    throw new Error("Invalid order status");
  }

  const method = await getPaymentMethod(
    order.paymentMethod
  );

  if (!method || !method.enabled) {
    throw new Error("Payment method unavailable");
  }

  const photo = extractPhoto(message);

  if (!photo) {
    throw new Error("Please upload a demo image");
  }

  if (
    !photo.fileUniqueId ||
    photo.fileSize > 10 * 1024 * 1024
  ) {
    throw new Error("Invalid receipt image");
  }

  const orderId = validateId(order.orderId);

  const amount = order.totalPrice;

  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0
  ) {
    throw new Error("Invalid order amount");
  }

  const existing = await db.get(
    `order-${orderId}`,
    { type: "json" }
  );

  if (existing?.receiptId) {
    const previous = await readReceipt(
      existing.receiptId
    );

    if (
      previous &&
      ["PENDING", "APPROVED"]
        .includes(previous.status)
    ) {
      throw new Error("Receipt already submitted");
    }
  }

  // Basic duplicate image detection
  const duplicateKey =
    `image-${validateId(photo.fileUniqueId)}`;

  const duplicate = await db.get(
    duplicateKey,
    { type: "json" }
  );

  if (duplicate) {
    throw new Error("Image already submitted");
  }

  const receiptId =
    `RC-${randomUUID().slice(0, 12)}`;

  const now = new Date().toISOString();

  const receipt = {
    receiptId,
    orderId,
    customerId: String(userId),
    paymentMethod: method.id,
    amount,
    currency: "MMK",

    fileId: photo.fileId,
    fileUniqueId: photo.fileUniqueId,

    status: "PENDING",
    mode: "DEMO",

    createdAt: now,
    updatedAt: now
  };

  await db.setJSON(
    receiptKey(receiptId),
    receipt
  );

  await db.setJSON(
    `order-${orderId}`,
    { receiptId }
  );

  await db.setJSON(
    duplicateKey,
    { receiptId, orderId }
  );

  return receipt;
}

// Customer receipt access
export async function getCustomerReceipt(
  receiptId,
  userId
) {
  const receipt = await readReceipt(receiptId);

  if (
    !receipt ||
    receipt.customerId !== String(userId)
  ) {
    throw new Error("Receipt not found");
  }

  return {
    receiptId: receipt.receiptId,
    orderId: receipt.orderId,
    amount: receipt.amount,
    paymentMethod: receipt.paymentMethod,
    status: receipt.status,
    mode: receipt.mode,
    createdAt: receipt.createdAt
  };
}

// Admin receipt access
export async function getAdminReceipt(
  receiptId,
  adminId
) {
  requireAdmin(adminId);

  return await readReceipt(receiptId);
}

// Review demo receipt
export async function reviewReceipt(
  receiptId,
  adminId,
  decision,
  reason = ""
) {
  requireAdmin(adminId);

  if (
    !["APPROVED", "REJECTED", "RESUBMIT"]
      .includes(decision)
  ) {
    throw new Error("Invalid decision");
  }

  const receipt = await readReceipt(receiptId);

  if (!receipt || receipt.mode !== "DEMO") {
    throw new Error("Receipt not found");
  }

  if (receipt.status !== "PENDING") {
    throw new Error("Receipt already reviewed");
  }

  receipt.status = decision;

  receipt.reviewReason =
    String(reason).trim().slice(0, 300);

  receipt.reviewedBy = String(adminId);

  receipt.reviewedAt =
    new Date().toISOString();

  receipt.updatedAt =
    receipt.reviewedAt;

  await db.setJSON(
    receiptKey(receiptId),
    receipt
  );

  return receipt;
}

// List receipts for admin
export async function listReceipts(
  adminId,
  status = "ALL"
) {
  requireAdmin(adminId);

  const receipts = [];

  for await (
    const page of db.list({
      prefix: "receipt-",
      paginate: true
    })
  ) {
    for (const blob of page.blobs) {
      const receipt = await db.get(
        blob.key,
        { type: "json" }
      );

      if (
        receipt &&
        (
          status === "ALL" ||
          receipt.status === status
        )
      ) {
        receipts.push(receipt);
      }
    }
  }

  return receipts.sort(
    (a, b) =>
      new Date(b.createdAt) -
      new Date(a.createdAt)
  );
}

// Admin review keyboard
export function buildReceiptReviewMenu(
  receiptId,
  adminId
) {
  requireAdmin(adminId);

  const id = validateId(receiptId);

  return {
    inline_keyboard: [
      [{
        text: "✅ Approve Demo Receipt",
        callback_data: `RC:OK:${id}`
      }],
      [{
        text: "❌ Reject Receipt",
        callback_data: `RC:NO:${id}`
      }],
      [{
        text: "🔄 Request New Receipt",
        callback_data: `RC:NEW:${id}`
      }]
    ]
  };
  }
      
