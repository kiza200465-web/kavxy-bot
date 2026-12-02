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
    "ဝယ်ယူလိုသော Game ကို ရွေးချယ်ပါ။\n\n" +
    "🧪 Demo Mode",
    [
      [{ text: "💎 Mobile Legends", callback_data: "ML" }],
      [{ text: "🔥 PUBG Mobile", callback_data: "PUBG" }],
      [{ text: "🎯 Free Fire", callback_data: "FF" }]
    ]
  );
}

async function confirmOrder(id, state) {
  await send(
    id,
    "📋 Order Confirmation\n\n" +
    `🎮 Game: ${games[state.game].name}\n` +
    `📦 Package: ${state.package}\n` +
    `👤 User ID: ${state.userId}\n` +
    (state.serverId
      ? `🌐 Server ID: ${state.serverId}\n`
      : "") +
    "\nအချက်အလက်များ မှန်ကန်ပါသလား?\n" +
    "🧪 Demo Order Only",
    [
      [
        {
          text: "✅ Confirm",
          callback_data: `CONFIRM_${state.orderId}`
        }
      ],
      [
        {
          text: "❌ Cancel",
          callback_data: "CANCEL"
        }
      ]
    ]
  );
}

export default async function (request) {

  if (request.method === "GET") {
    return new Response("Kavxy Bot V2 is online");
  }

  if (request.method !== "POST") {
    return new Response("Method not allowed", {
      status: 405
    });
  }

  if (!TOKEN || !SECRET) {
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
      name: "kavxy-sessions",
      consistency: "strong"
    });

    const orders = getStore({
      name: "kavxy-orders",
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
        await send(id, "❌ Order cancelled.");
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
          await send(id, "⚠️ မှန်ကန်သော Game User ID ထည့်ပါ။");
          return new Response("OK");
        }

        state.userId = text;

        if (state.game === "ML") {
          state.step = "SERVER_ID";
          await sessions.setJSON(key, state);

          await send(
            id,
            "🌐 Server ID ထည့်ပါ။\n\nဥပမာ - 1234"
          );

        } else {
          state.step = "CONFIRM";
          await sessions.setJSON(key, state);
          await confirmOrder(id, state);
        }

      } else if (state.step === "SERVER_ID") {

        if (!/^\d{1,10}$/.test(text)) {
          await send(id, "⚠️ မှန်ကန်သော Server ID ထည့်ပါ။");
          return new Response("OK");
        }

        state.serverId = text;
        state.step = "CONFIRM";

        await sessions.setJSON(key, state);
        await confirmOrder(id, state);

      } else if (state.step === "CONFIRM") {
        await confirmOrder(id, state);
      }
    }

    if (cb && cb.message?.chat.type === "private") {

      const id = cb.message.chat.id;
      const key = String(id);
      const data = cb.data || "";

      await api("answerCallbackQuery", {
        callback_query_id: cb.id
      });

      if (data === "HOME" || data === "CANCEL") {

        await sessions.delete(key);

        if (data === "CANCEL") {
          await send(id, "❌ Order cancelled.");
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
            [
              {
                text: "⬅ Back",
                callback_data: "HOME"
              }
            ]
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
          game,
          package: games[game].items[Number(index)],
          step: "USER_ID",
          orderId: `KX-${update.update_id}`
        };

        await sessions.setJSON(key, state);

        await send(
          id,
          "👤 Game User ID ထည့်ပါ။\n\n" +
          "ဥပမာ - 123456789\n\n" +
          "စမ်းသပ်ရန် ID အတုသာ အသုံးပြုပါ။",
          [
            [
              {
                text: "❌ Cancel",
                callback_data: "CANCEL"
              }
            ]
          ]
        );

      } else if (data.startsWith("CONFIRM_")) {

        const state = await sessions.get(key, {
          type: "json"
        });

        if (
          !state ||
          state.step !== "CONFIRM" ||
          data !== `CONFIRM_${state.orderId}`
        ) {
          await send(id, "⚠️ Order expired.");
          return new Response("OK");
        }

        const existing = await orders.get(
          state.orderId,
          { type: "json" }
        );

        if (existing) {
          await sessions.delete(key);
          await send(id, "ℹ️ Order already saved.");
          return new Response("OK");
        }

        const order = {
          orderId: state.orderId,
          game: games[state.game].name,
          package: state.package,
          userId: state.userId,
          serverId: state.serverId || null,
          status: "DEMO",
          createdAt: new Date().toISOString()
        };

        await orders.setJSON(order.orderId, order);
        await sessions.delete(key);

        const receipt =
          "🧪 KAVXY DEMO ORDER\n\n" +
          `🆔 Order ID: ${order.orderId}\n` +
          `🎮 Game: ${order.game}\n` +
          `📦 Package: ${order.package}\n` +
          `👤 User ID: ${order.userId}\n` +
          (order.serverId
            ? `🌐 Server ID: ${order.serverId}\n`
            : "") +
          "\n📋 Status: Demo only\n" +
          "ငွေပေးချေရန် မလိုအပ်ပါ။";

        if (ADMIN) {
          try {
            await send(
              ADMIN,
              "🔔 NEW DEMO ORDER\n\n" + receipt
            );
          } catch {
            console.error("Admin notification failed");
          }
        }

        await send(
          id,
          "✅ Demo Order Saved!\n\n" + receipt,
          [
            [
              {
                text: "🏠 Main Menu",
                callback_data: "HOME"
              }
            ]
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
          
