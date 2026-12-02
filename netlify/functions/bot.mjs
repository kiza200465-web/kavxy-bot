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
    throw new Error("Telegram API error");
  }

  return result.result;
}

async function send(id, text, buttons) {
  return api("sendMessage", {
    chat_id: id,
    text: text,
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
    "🎮 Kavxy Game Top-up\n\n" +
    "မင်္ဂလာပါ။ Kavxy မှ ကြိုဆိုပါတယ်။\n" +
    "Game ရွေးချယ်ပါ။\n\n" +
    "🧪 Demo Mode",
    [
      [{ text: "💎 Mobile Legends", callback_data: "ML" }],
      [{ text: "🔥 PUBG Mobile", callback_data: "PUBG" }],
      [{ text: "🎯 Free Fire", callback_data: "FF" }]
    ]
  );
}

export default async function (request) {
  if (request.method === "GET") {
    return new Response("Kavxy Bot is online");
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
    const update = await request.json();
    const msg = update.message;
    const cb = update.callback_query;

    if (msg && msg.chat.type === "private") {
      const id = msg.chat.id;

      if (msg.text === "/id") {
        await send(id, `Telegram ID: ${id}`);
      } else {
        await menu(id);
      }
    }

    if (cb && cb.message?.chat.type === "private") {
      const id = cb.message.chat.id;
      const data = cb.data || "";

      await api("answerCallbackQuery", {
        callback_query_id: cb.id
      });

      if (data === "HOME") {
        await menu(id);

      } else if (Object.hasOwn(games, data)) {
        const game = games[data];

        await send(
          id,
          `🎮 ${game.name}\nPackage ရွေးပါ။`,
          [
            ...game.items.map((item, i) => [
              {
                text: item,
                callback_data: `ORDER_${data}_${i}`
              }
            ]),
            [{ text: "⬅ Back", callback_data: "HOME" }]
          ]
        );

      } else if (data.startsWith("ORDER_")) {
        const [, game, index] = data.split("_");

        if (
          Object.hasOwn(games, game) &&
          games[game].items[Number(index)]
        ) {
          const order =
            "🧪 Kavxy Test Order\n\n" +
            `Game: ${games[game].name}\n` +
            `Package: ${games[game].items[Number(index)]}\n` +
            `Order ID: ${update.update_id}\n` +
            "Status: Demo only";

          if (ADMIN) {
            await send(ADMIN, order);
          }

          await send(
            id,
            order,
            [
              [{
                text: "🏠 Main Menu",
                callback_data: "HOME"
              }]
            ]
          );
        }
      }
    }

    return new Response("OK");

  } catch {
    return new Response("Bot error", {
      status: 500
    });
  }
  }
