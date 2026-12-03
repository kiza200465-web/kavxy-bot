
async function telegram(env, method, data = {}) {
  const response = await fetch(
    `https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(data)
    }
  );

  const result = await response.json();

  if (!response.ok || !result.ok) {
    throw new Error("Telegram API request failed");
  }

  return result.result;
}

function sendMessage(env, chatId, text, keyboard) {
  return telegram(env, "sendMessage", {
    chat_id: chatId,
    text,
    ...(keyboard ? {
      reply_markup: {
        inline_keyboard: keyboard
      }
    } : {})
  });
}

function isAdmin(env, userId) {
  return Boolean(env.ADMIN_ID) &&
    String(userId) === String(env.ADMIN_ID);
}

async function mainMenu(env, chatId) {
  return sendMessage(
    env,
    chatId,
    "🎮 KAVXY GAME SHOP V6\n\n" +
    "မင်္ဂလာပါ။ Kavxy Game Shop မှ ကြိုဆိုပါတယ်။\n\n" +
    "🧪 Demo Mode Only",
    [
      [
        {
          text: "🎮 Game Top Up",
          callback_data: "GAMES"
        }
      ],
      [
        {
          text: "👤 My Account",
          callback_data: "ACCOUNT"
        }
      ],
      [
        {
          text: "ℹ️ About",
          callback_data: "ABOUT"
        }
      ]
    ]
  );
}

async function adminMenu(env, chatId) {
  return sendMessage(
    env,
    chatId,
    "👑 KAVXY V6 ADMIN PANEL\n\n" +
    "☁️ Cloudflare Workers\n" +
    "🗄 D1 Database\n" +
    "🧪 Demo Mode",
    [
      [
        {
          text: "🎮 Game Management",
          callback_data: "ADMIN_GAMES"
        }
      ],
      [
        {
          text: "📊 Database Status",
          callback_data: "ADMIN_DB"
        }
      ],
      [
        {
          text: "🏠 Main Menu",
          callback_data: "HOME"
        }
      ]
    ]
  );
}

async function showGames(env, chatId, admin = false) {
  const { results } = await env.DB.prepare(
    "SELECT id, name FROM games " +
    "WHERE active = 1 ORDER BY name"
  ).all();

  const games = results.map(
    game => `🎮 ${game.name}`
  ).join("\n");

  return sendMessage(
    env,
    chatId,
    (admin
      ? "👑 Game Management\n\n"
      : "🎮 Available Games\n\n") +
    (games || "No active games") +
    "\n\nPackage integration coming next.",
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

async function handleUpdate(update, env) {
  const message = update.message;

  if (message && message.chat?.type === "private") {
    const chatId = message.chat.id;
    const userId = message.from?.id;
    const text = String(message.text || "").trim();

    if (text === "/start") {
      return mainMenu(env, chatId);
    }

    if (text === "/admin") {
      if (!isAdmin(env, userId)) {
        return sendMessage(
          env,
          chatId,
          "⛔ Access denied."
        );
      }

      return adminMenu(env, chatId);
    }
  }

  const cb = update.callback_query;

  if (!cb) return;

  await telegram(env, "answerCallbackQuery", {
    callback_query_id: cb.id
  });

  if (cb.message?.chat?.type !== "private") {
    return;
  }

  const chatId = cb.message.chat.id;
  const userId = cb.from.id;
  const action = cb.data;

  if (
    action?.startsWith("ADMIN_") &&
    !isAdmin(env, userId)
  ) {
    return sendMessage(
      env,
      chatId,
      "⛔ Access denied."
    );
  }

  switch (action) {
    case "HOME":
      return mainMenu(env, chatId);

    case "GAMES":
      return showGames(env, chatId);

    case "ACCOUNT":
      return sendMessage(
        env,
        chatId,
        `👤 Telegram ID: ${userId}\n` +
        "🧪 Account Mode: DEMO"
      );

    case "ABOUT":
      return sendMessage(
        env,
        chatId,
        "Kavxy Game Shop V6\n" +
        "Cloudflare Workers + D1\n" +
        "Simulation only."
      );

    case "ADMIN_GAMES":
      return showGames(env, chatId, true);

    case "ADMIN_DB":
      await env.DB.prepare("SELECT 1").first();

      return sendMessage(
        env,
        chatId,
        "🗄 D1 Database: Connected"
      );

    default:
      return;
  }
}

async function healthCheck(env) {
  let database = "Connection failed";
  let telegramStatus = "Not configured";

  const configured = Boolean(
    env.BOT_TOKEN &&
    env.ADMIN_ID &&
    env.WEBHOOK_SECRET
  );

  // D1 Database Test
  try {
    await env.DB.prepare("SELECT 1").first();
    database = "Connected";
  } catch {
    console.error("Database health check failed");
  }

  // Telegram API Token Test
  if (env.BOT_TOKEN) {
    try {
      const bot = await telegram(env, "getMe");

      telegramStatus = bot.is_bot
        ? "Connected"
        : "Failed";

    } catch {
      telegramStatus = "Connection failed";
      console.error("Telegram health check failed");
    }
  }

  const success =
    database === "Connected" &&
    telegramStatus === "Connected" &&
    configured;

  return Response.json(
    {
      success,
      project: "Kavxy V6",
      platform: "Cloudflare Workers",
      database,
      configured,
      telegram: telegramStatus,
      mode: "DEMO"
    },
    {
      status: success ? 200 : 503,
      headers: {
        "Cache-Control": "no-store"
      }
    }
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Health Check
    if (url.pathname === "/health") {
      return healthCheck(env);
    }

    // Telegram Webhook
    if (url.pathname === "/webhook") {
      if (request.method !== "POST") {
        return new Response(
          "Method Not Allowed",
          { status: 405 }
        );
      }

      if (
        !env.WEBHOOK_SECRET ||
        request.headers.get(
          "X-Telegram-Bot-Api-Secret-Token"
        ) !== env.WEBHOOK_SECRET
      ) {
        return new Response(
          "Forbidden",
          { status: 403 }
        );
      }

      try {
        const update = await request.json();

        await handleUpdate(update, env);

        return new Response("OK");

      } catch {
        console.error("Webhook processing failed");

        return new Response(
          "Processing failed",
          { status: 500 }
        );
      }
    }

    // Static Website Assets
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response(
      "Kavxy V6 Cloudflare Online"
    );
  }
};
  
