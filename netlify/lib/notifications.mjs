
import { getStore } from "@netlify/blobs";

import {
  getCustomer
} from "./customers.mjs";

import {
  canNotify
} from "./settings.mjs";

const db = getStore({
  name: "kavxy-v6-notifications",
  consistency: "strong"
});

const TYPES = [
  "announcements",
  "promotions",
  "priceUpdates",
  "orderUpdates"
];

// Telegram API request
async function telegram(method, payload) {
  const token = process.env.BOT_TOKEN;

  if (!token) {
    throw new Error("Bot token not configured");
  }

  const response = await fetch(
    `https://api.telegram.org/bot${token}/${method}`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json"
      },

      body: JSON.stringify(payload),

      signal: AbortSignal.timeout(8000)
    }
  );

  const data = await response.json();

  if (!response.ok || !data.ok) {
    return {
      success: false,
      errorCode:
        data.error_code || response.status,

      retryAfter:
        data.parameters?.retry_after || null
    };
  }

  return {
    success: true,
    messageId: data.result?.message_id
  };
}

// Send notification
export async function sendNotification(
  userId,
  type,
  content
) {
  if (!TYPES.includes(type)) {
    throw new Error("Invalid notification type");
  }

  const customer = await getCustomer(userId);

  if (!customer || customer.status !== "ACTIVE") {
    return {
      success: false,
      skipped: true,
      reason: "INACTIVE_CUSTOMER"
    };
  }

  if (!(await canNotify(userId, type))) {
    return {
      success: false,
      skipped: true,
      reason: "NOTIFICATIONS_DISABLED"
    };
  }

  const text = String(content?.text || "").trim();

  const mediaType = content?.mediaType || "TEXT";

  if (
    !["TEXT", "PHOTO", "VIDEO"].includes(mediaType)
  ) {
    throw new Error("Invalid media type");
  }

  const chatId = String(userId);

  const limit = mediaType === "TEXT"
    ? 4096
    : 1024;

  if (text.length > limit) {
    throw new Error("Notification too long");
  }

  let method;
  let payload;

  if (mediaType === "TEXT") {
    if (!text) {
      throw new Error("Message required");
    }

    method = "sendMessage";

    payload = {
      chat_id: chatId,
      text
    };

  } else {
    const fileId = String(
      content.fileId || ""
    );

    if (
      !fileId ||
      fileId.length > 2048 ||
      /\s/.test(fileId) ||
      /^https?:/i.test(fileId)
    ) {
      throw new Error("Invalid media file ID");
    }

    method = mediaType === "PHOTO"
      ? "sendPhoto"
      : "sendVideo";

    payload = {
      chat_id: chatId,
      caption: text
    };

    if (mediaType === "PHOTO") {
      payload.photo = fileId;
    } else {
      payload.video = fileId;
    }
  }

  try {
    const result = await telegram(
      method,
      payload
    );

    if (result.success) {
      // Store delivery information only.
      try {
        await db.setJSON(
          `last-${chatId}`,
          {
            type,
            mediaType,
            sentAt: new Date().toISOString()
          }
        );
      } catch {
        // Delivery succeeded even if logging failed.
      }
    }

    return result;

  } catch {
    return {
      success: false,
      deliveryUnknown: true,
      reason: "NETWORK_OR_TIMEOUT"
    };
  }
}

// Order status notification
export async function notifyOrderStatus(
  userId,
  order
) {
  if (
    !order ||
    String(order.customerId) !== String(userId) ||
    order.mode !== "DEMO"
  ) {
    throw new Error("Invalid order");
  }

  const text = [
    "📦 KAVXY ORDER UPDATE",
    "",
    `Order ID: ${order.orderId}`,
    `Game: ${order.gameName}`,
    `Package: ${order.packageName}`,
    `Status: ${order.status}`,
    "",
    "Demo Order"
  ].join("\n");

  return await sendNotification(
    userId,
    "orderUpdates",
    {
      mediaType: "TEXT",
      text
    }
  );
      }
