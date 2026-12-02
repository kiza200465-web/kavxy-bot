import { getStore } from "@netlify/blobs";

const TOKEN = process.env.BOT_TOKEN;
const SECRET = process.env.WEBHOOK_SECRET;
const ADMIN = process.env.ADMIN_ID;

const games = {
  ML: {
    name: "Mobile Legends",
    items: ["86 Diamonds", "172 Diamonds", "257 Diamonds"]
  },
  PUBG: {
    name: "PUBG Mobile",
    items: ["60 UC", "325 UC", "660 UC"]
  },
  FF: {
    name: "Free Fire",
    items: ["100 Diamonds", "310 Diamonds", "520 Diamonds"]
  }
};

async function api(method, data) {
  const response = await fetch(
    `https://api.telegram.org/bot${TOKEN}/${method}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(data)
    }
  );

  const result = await response.json();

  if (!result.ok) {
    throw new Error(`Telegram API failed: ${method}`);
  }

  return result.result;
}

async function send(id, text, buttons) {
  return api("sendMessage", {
    chat_id: id,
    text,
    ...(buttons && {
      reply_markup: {
        inline_keyboard: buttons
      }
    })
  });
}

async function menu(id) {
  await send(
    id,
    "🎮 KAVXY GAME SHOP\n\n" +
    "မင်္ဂလာပါ။ Kavxy မှ ကြိုဆိုပါတယ်။\n\n" +
    "Game ရွေးချယ်ပါ။\n\n" +
    "🧪 Demo Mode",
    [
      [{ text: "💎 Mobile Legends", callback_data: "ML" }],
      [{ text: "🔥 PUBG Mobile", callback_data: "PUBG" }],
      [{ text: "🎯 Free Fire", callback_data: "FF" }]
    ]
  );
}

function details(order) {
  return (
    `🆔 Order ID: ${order.orderId}\n` +
    `🎮 Game: ${games[order.game].name}\n` +
    `📦 Package: ${order.package}\n` +
    `👤 User ID: ${order.userId}\n` +
    (order.serverId
      ? `🌐 Server ID: ${order.serverId}\n`
      : "")
  );
}

async function summary(id, state) {
  await send(
    id,
    "📋 ORDER SUMMARY\n\n" +
    details(state) +
    "\n🧪 Demo Order Only",
    [
      [{
        text: "📨 Submit Order",
        callback_data: `SUBMIT_${state.orderId}`
      }],
      [{
        text: "❌ Cancel Order",
        callback_data: "CANCEL"
      }]
    ]
  );
}

export default async function (request) {

  if (request.method === "GET") {
    return new Response("Kavxy Bot V3 is online");
  }

  if (request.method !== "POST") {
    return new Response("Method not allowed", {
      status: 405
    });
  }

  if (!TOKEN || !SECRET || !ADMIN) {
    return new Response("Missing configuration", {
      status: 503
    });
  }

  if (
    request.headers.get(
      "X-Telegram-Bot-Api-Secret-Token"
    ) !== SECRET
  ) {
    return new Response("Unauthorized", {
      status: 403
    });
  }

  try {

    const sessions = getStore({
      name: "kavxy-v3-sessions",
      consistency: "strong"
    });

    const orders = getStore({
      name: "kavxy-v3-orders",
      consistency: "strong"
    });

    const update = await request.json();
    const msg = update.message;
    const cb = update.callback_query;

    if (msg && msg.chat.type === "private") {

      const id = msg.chat.id;
      const key = String(id);
      const text = (msg.text || "").trim();

      if (text === "/start") {
        await sessions.delete(key);
        await menu(id);
        return new Response("OK");
      }

      if (text === "/id") {
        await send(id, `Telegram ID: ${id}`);
        return new Response("OK");
      }

      if (text === "/cancel") {
        await sessions.delete(key);
        await send(id, "❌ Draft cancelled.");
        await menu(id);
        return new Response("OK");
      }

      const state = await sessions.get(key, {
        type: "json"
      });

      if (!state) {
        await menu(id);
        return new Response("OK");
      }

      if (state.step === "USER_ID") {

        if (!/^\d{3,20}$/.test(text)) {
          await send(id, "⚠️ Game User ID ပြန်ထည့်ပါ။");
          return new Response("OK");
        }

        state.userId = text;

        if (state.game === "ML") {

          state.step = "SERVER_ID";
          await sessions.setJSON(key, state);

          await send(
            id,
            "🌐 Server ID ထည့်ပါ။\nဥပမာ - 1234"
          );

        } else {

          state.step = "SUBMIT";
          await sessions.setJSON(key, state);
          await summary(id, state);
        }

      } else if (state.step === "SERVER_ID") {

        if (!/^\d{1,10}$/.test(text)) {
          await send(id, "⚠️ Server ID ပြန်ထည့်ပါ။");
          return new Response("OK");
        }

        state.serverId = text;
        state.step = "SUBMIT";

        await sessions.setJSON(key, state);
        await summary(id, state);

      } else if (state.step === "SUBMIT") {

        await summary(id, state);
      }
    }

    if (cb && cb.message?.chat.type === "private") {

      const id = cb.message.chat.id;
      const key = String(id);
      const data = cb.data || "";

      // ADMIN APPROVAL SECURITY

      if (
        data.startsWith("APPROVE_") ||
        data.startsWith("REJECT_")
      ) {

        if (
          String(cb.from.id) !== String(ADMIN) ||
          String(id) !== String(ADMIN)
        ) {

          await api("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "Admin access only",
            show_alert: true
          });

          return new Response("OK");
        }

        await api("answerCallbackQuery", {
          callback_query_id: cb.id
        });

        const orderId = data.split("_")[1];

        const order = await orders.get(orderId, {
          type: "json"
        });

        if (!order || order.status !== "PENDING") {

          await send(
            id,
            "⚠️ Order already processed or not found."
          );

          return new Response("OK");
        }

        const approved = data.startsWith("APPROVE_");

        order.status = approved
          ? "CONFIRMED"
          : "REJECTED";

        order.updatedAt = new Date().toISOString();

        await orders.setJSON(orderId, order);

        const result =
          (approved
            ? "✅ ORDER CONFIRMED\n\n"
            : "❌ ORDER REJECTED\n\n") +
          details(order) +
          `\nStatus: ${order.status}\n` +
          "🧪 Demo only";

        try {
          await api("editMessageText", {
            chat_id: id,
            message_id: cb.message.message_id,
            text: result,
            reply_markup: {
              inline_keyboard: []
            }
          });
        } catch {
          await send(id, result);
        }

        try {
          await send(
            order.customerId,
            result +
            (approved
              ? "\n\nAdmin မှ အတည်ပြုပြီးပါပြီ။"
              : "\n\nAdmin မှ ငြင်းပယ်လိုက်ပါသည်။"),
            [
              [{
                text: "🏠 Main Menu",
                callback_data: "HOME"
              }]
            ]
          );
        } catch {
          await send(id, "Customer notification failed.");
        }

        return new Response("OK");
      }

      await api("answerCallbackQuery", {
        callback_query_id: cb.id
      });

      if (data === "HOME" || data === "CANCEL") {

        await sessions.delete(key);

        if (data === "CANCEL") {
          await send(id, "❌ Draft cancelled.");
        }

        await menu(id);

      } else if (Object.hasOwn(games, data)) {

        await sessions.delete(key);

        const game = games[data];

        await send(
          id,
          `🎮 ${game.name}\n\nPackage ရွေးပါ။`,
          [
            ...game.items.map((item, i) => [
              {
                text: item,
                callback_data: `ORDER_${data}_${i}`
              }
            ]),
            [{
              text: "⬅ Back",
              callback_data: "HOME"
            }]
          ]
        );

      } else if (data.startsWith("ORDER_")) {

        const [, game, index] = data.split("_");

        if (
          !Object.hasOwn(games, game) ||
          !games[game].items[Number(index)]
        ) {
          return new Response("OK");
        }

        const state = {
          orderId: `KX-${update.update_id}`,
          game,
          package: games[game].items[Number(index)],
          step: "USER_ID"
        };

        await sessions.setJSON(key, state);

        await send(
          id,
          "👤 Game User ID ထည့်ပါ။\n\n" +
          "ဥပမာ - 123456789\n" +
          "စမ်းသပ်ရန် ID အတုသာ အသုံးပြုပါ။",
          [
            [{
              text: "❌ Cancel",
              callback_data: "CANCEL"
            }]
          ]
        );

      } else if (data.startsWith("SUBMIT_")) {

        const state = await sessions.get(key, {
          type: "json"
        });

        if (
          !state ||
          state.step !== "SUBMIT" ||
          data !== `SUBMIT_${state.orderId}`
        ) {
          await send(id, "⚠️ Order expired.");
          return new Response("OK");
        }

        const existing = await orders.get(
          state.orderId,
          { type: "json" }
        );

        if (existing) {
          await send(id, "Order already submitted.");
          return new Response("OK");
        }

        const order = {
          orderId: state.orderId,
          customerId: id,
          game: state.game,
          package: state.package,
          userId: state.userId,
          serverId: state.serverId || null,
          status: "PENDING",
          createdAt: new Date().toISOString()
        };

        await orders.setJSON(order.orderId, order);

        await sessions.delete(key);

        try {
          await send(
            ADMIN,
            "🔔 NEW DEMO ORDER\n\n" +
            details(order) +
            "\n⏳ Status: PENDING",
            [
              [
                {
                  text: "✅ Confirm",
                  callback_data: `APPROVE_${order.orderId}`
                },
                {
                  text: "❌ Reject",
                  callback_data: `REJECT_${order.orderId}`
                }
              ]
            ]
          );
        } catch {
          console.error("Admin notification failed");

          await send(
            id,
            "Order saved, but admin notification failed."
          );

          return new Response("OK");
        }

        await send(
          id,
          "📨 ORDER SUBMITTED\n\n" +
          details(order) +
          "\n⏳ Status: PENDING\n\n" +
          "Admin အတည်ပြုချက်ကို စောင့်ဆိုင်းပေးပါ။",
          [
            [{
              text: "🏠 Main Menu",
              callback_data: "HOME"
            }]
          ]
        );
      }
    }

    return new Response("OK");

  } catch (error) {

    console.error("Bot error:", error.name);

    return new Response("Bot error", {
      status: 500
    });
  }
  }
            
