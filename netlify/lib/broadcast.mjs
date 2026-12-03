
import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";

import {
  getCustomer
} from "./customers.mjs";

import {
  isReseller
} from "./resellers.mjs";

import {
  canNotify
} from "./settings.mjs";

import {
  sendNotification
} from "./notifications.mjs";

const db = getStore({
  name: "kavxy-v6-broadcasts",
  consistency: "strong"
});

const customersDb = getStore({
  name: "kavxy-v6-customers",
  consistency: "strong"
});

const TYPES = [
  "announcements",
  "promotions",
  "priceUpdates"
];

function requireAdmin(userId) {
  if (
    !process.env.ADMIN_ID ||
    String(userId) !== String(process.env.ADMIN_ID)
  ) {
    throw new Error("Access denied");
  }
}

function broadcastKey(id) {
  const value = String(id || "");

  if (!/^BC-[a-zA-Z0-9-]{1,40}$/.test(value)) {
    throw new Error("Invalid broadcast ID");
  }

  return `broadcast-${value}`;
}

async function readBroadcast(id) {
  return await db.get(
    broadcastKey(id),
    { type: "json" }
  );
}

async function saveBroadcast(record) {
  record.updatedAt = new Date().toISOString();

  await db.setJSON(
    broadcastKey(record.broadcastId),
    record
  );

  return record;
}

// Create broadcast draft
export async function createBroadcast(
  adminId,
  data
) {
  requireAdmin(adminId);

  if (!TYPES.includes(data.type)) {
    throw new Error("Invalid broadcast type");
  }

  const audience = data.audience || "ALL";

  if (
    !["ALL", "CUSTOMERS", "RESELLERS", "SINGLE"]
      .includes(audience)
  ) {
    throw new Error("Invalid audience");
  }

  const mediaType = data.mediaType || "TEXT";

  if (
    !["TEXT", "PHOTO", "VIDEO"]
      .includes(mediaType)
  ) {
    throw new Error("Invalid media type");
  }

  const text = String(data.text || "").trim();

  const maxLength =
    mediaType === "TEXT" ? 4096 : 1024;

  if (
    text.length > maxLength ||
    (mediaType === "TEXT" && !text)
  ) {
    throw new Error("Invalid message");
  }

  const fileId = mediaType === "TEXT"
    ? null
    : String(data.fileId || "");

  if (
    mediaType !== "TEXT" &&
    (
      !fileId ||
      fileId.length > 2048 ||
      /\s/.test(fileId) ||
      /^https?:/i.test(fileId)
    )
  ) {
    throw new Error("Invalid media file");
  }

  let targetUserId = null;

  if (audience === "SINGLE") {
    targetUserId = String(
      data.targetUserId || ""
    );

    if (!/^[1-9]\d{0,19}$/.test(targetUserId)) {
      throw new Error("Invalid target user");
    }

    if (!(await getCustomer(targetUserId))) {
      throw new Error("Customer not found");
    }
  }

  const now = new Date().toISOString();

  const record = {
    broadcastId:
      `BC-${randomUUID().slice(0, 16)}`,

    type: data.type,
    audience,
    targetUserId,
    mediaType,
    text,
    fileId,

    status: "DRAFT",

    createdBy: String(adminId),
    createdAt: now,
    updatedAt: now,

    recipients: [],
    cursor: 0,

    stats: {
      total: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
      unknown: 0
    }
  };

  return await saveBroadcast(record);
}

// Check recipient eligibility
async function eligible(record, userId) {
  const customer = await getCustomer(userId);

  if (!customer || customer.status !== "ACTIVE") {
    return false;
  }

  if (!(await canNotify(userId, record.type))) {
    return false;
  }

  if (record.audience === "RESELLERS") {
    return await isReseller(userId);
  }

  if (record.audience === "CUSTOMERS") {
    return !(await isReseller(userId));
  }

  if (record.audience === "SINGLE") {
    return userId === record.targetUserId;
  }

  return true;
}

// Collect opted-in recipients
async function collectRecipients(record) {
  if (record.audience === "SINGLE") {
    return await eligible(
      record,
      record.targetUserId
    )
      ? [record.targetUserId]
      : [];
  }

  const recipients = new Set();

  for await (
    const page of customersDb.list({
      prefix: "customer-",
      paginate: true
    })
  ) {
    for (const blob of page.blobs) {
      const customer = await customersDb.get(
        blob.key,
        { type: "json" }
      );

      if (!customer?.userId) continue;

      const id = String(customer.userId);

      if (await eligible(record, id)) {
        recipients.add(id);
      }
    }
  }

  return [...recipients];
}

// Confirm broadcast after preview
export async function confirmBroadcast(
  broadcastId,
  adminId
) {
  requireAdmin(adminId);

  const record = await readBroadcast(broadcastId);

  if (!record || record.status !== "DRAFT") {
    throw new Error("Invalid broadcast status");
  }

  record.recipients =
    await collectRecipients(record);

  record.stats.total =
    record.recipients.length;

  record.status =
    record.recipients.length > 0
      ? "READY"
      : "COMPLETED";

  record.confirmedAt =
    new Date().toISOString();

  return await saveBroadcast(record);
}

// Send a small batch.
// Call serially from a background worker.
export async function sendBroadcastBatch(
  broadcastId,
  adminId
) {
  requireAdmin(adminId);

  const record = await readBroadcast(broadcastId);

  if (
    !record ||
    !["READY", "PAUSED"].includes(record.status)
  ) {
    throw new Error("Broadcast is not ready");
  }

  if (
    record.retryAt &&
    Date.now() < Date.parse(record.retryAt)
  ) {
    return record;
  }

  record.status = "SENDING";
  record.retryAt = null;

  await saveBroadcast(record);

  // Small batches reduce function timeout risk.
  const end = Math.min(
    record.cursor + 3,
    record.recipients.length
  );

  while (record.cursor < end) {
    const userId =
      record.recipients[record.cursor];

    // Recheck settings before every send.
    if (!(await eligible(record, userId))) {
      record.stats.skipped++;
      record.cursor++;

      await saveBroadcast(record);
      continue;
    }

    const result = await sendNotification(
      userId,
      record.type,
      {
        mediaType: record.mediaType,
        text: record.text,
        fileId: record.fileId
      }
    );

    // Respect Telegram rate limits.
    if (result.errorCode === 429) {
      const seconds = Math.max(
        1,
        Number(result.retryAfter) || 60
      );

      record.retryAt = new Date(
        Date.now() + seconds * 1000
      ).toISOString();

      record.status = "PAUSED";

      return await saveBroadcast(record);
    }

    if (result.success) {
      record.stats.sent++;

    } else if (result.skipped) {
      record.stats.skipped++;

    } else if (result.deliveryUnknown) {
      record.stats.unknown++;

    } else {
      record.stats.failed++;
    }

    record.cursor++;

    await saveBroadcast(record);

    await new Promise(
      resolve => setTimeout(resolve, 150)
    );
  }

  record.status =
    record.cursor >= record.recipients.length
      ? "COMPLETED"
      : "READY";

  if (record.status === "COMPLETED") {
    record.completedAt =
      new Date().toISOString();
  }

  return await saveBroadcast(record);
}

// Cancel draft or queued broadcast
export async function cancelBroadcast(
  broadcastId,
  adminId
) {
  requireAdmin(adminId);

  const record = await readBroadcast(broadcastId);

  if (
    !record ||
    !["DRAFT", "READY", "PAUSED"]
      .includes(record.status)
  ) {
    throw new Error("Cannot cancel broadcast");
  }

  record.status = "CANCELLED";

  return await saveBroadcast(record);
}

// Admin broadcast details
export async function getBroadcast(
  broadcastId,
  adminId
) {
  requireAdmin(adminId);

  return await readBroadcast(broadcastId);
}

// Broadcast history
export async function listBroadcasts(adminId) {
  requireAdmin(adminId);

  const records = [];

  for await (
    const page of db.list({
      prefix: "broadcast-",
      paginate: true
    })
  ) {
    for (const blob of page.blobs) {
      const record = await db.get(
        blob.key,
        { type: "json" }
      );

      if (!record) continue;

      records.push({
        broadcastId: record.broadcastId,
        type: record.type,
        audience: record.audience,
        status: record.status,
        stats: record.stats,
        createdAt: record.createdAt
      });
    }
  }

  return records.sort(
    (a, b) =>
      new Date(b.createdAt) -
      new Date(a.createdAt)
  );
}

// Admin broadcast menu
export function buildBroadcastMenu(adminId) {
  requireAdmin(adminId);

  return {
    inline_keyboard: [
      [{
        text: "📝 Text Broadcast",
        callback_data: "BC:TEXT"
      }],
      [{
        text: "🖼 Photo Broadcast",
        callback_data: "BC:PHOTO"
      }],
      [{
        text: "🎬 Video Broadcast",
        callback_data: "BC:VIDEO"
      }],
      [{
        text: "🎁 Promotions",
        callback_data: "BC:PROMOTION"
      }],
      [{
        text: "💰 Price Updates",
        callback_data: "BC:PRICE"
      }],
      [{
        text: "🛠 Maintenance Notice",
        callback_data: "BC:MAINTENANCE"
      }],
      [{
        text: "👤 Specific Customer",
        callback_data: "BC:SINGLE"
      }],
      [{
        text: "🏪 Reseller Broadcast",
        callback_data: "BC:RESELLERS"
      }],
      [{
        text: "📊 Broadcast History",
        callback_data: "BC:HISTORY"
      }],
      [{
        text: "⬅️ Back to Admin",
        callback_data: "BC:BACK"
      }]
    ]
  };
}

// Preview confirmation buttons
export function buildBroadcastConfirmMenu(
  broadcastId,
  adminId
) {
  requireAdmin(adminId);
  broadcastKey(broadcastId);

  return {
    inline_keyboard: [
      [{
        text: "✅ Confirm Broadcast",
        callback_data:
          `BC:SEND:${broadcastId}`
      }],
      [{
        text: "❌ Cancel Broadcast",
        callback_data:
          `BC:CANCEL:${broadcastId}`
      }]
    ]
  };
  }
