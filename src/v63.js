// KAVXY V6.3.0
// SINGLE MESSAGE NAVIGATION
// DEMO ONLY

import legacy from "./v6217.js";

const VERSION = "6.3.0";

async function api(e, method, data = {}) {
  const response = await fetch(
    `https://api.telegram.org/bot${e.BOT_TOKEN}/${method}`,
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
    const error = new Error(
      result.description || "Telegram API failed"
    );

    error.code = result.error_code || response.status;

    throw error;
  }

  return result.result;
}

// CLEAN MENU DESIGN

function cleanMenu(method, data) {
  const d = { ...data };

  if (
    method === "sendMessage" &&
    d.reply_markup?.inline_keyboard &&
    typeof d.text === "string"
  ) {
    d.text = d.text
      .replace(
        "KAVXY GAME SHOP V6.2.17",
        "🎮 KAVXY GAME SHOP"
      )
      .replace(
        "Version: 6.2.17",
        `Version: ${VERSION}`
      )
      .replace(
        "Kavxy 6.2.17",
        `Kavxy ${VERSION}`
      );
  }

  return d;
}

// REMOVE REPLACED BOT MENU

async function retireMenu(e, message) {
  if (!message?.message_id) return;

  const data = {
    chat_id: message.chat.id,
    message_id: message.message_id
  };

  try {
    await api(e, "deleteMessage", data);
  } catch {
    try {
      await api(e, "editMessageReplyMarkup", {
        ...data,
        reply_markup: {
          inline_keyboard: []
        }
      });
    } catch {}
  }
}

// REQUEST-SCOPED NAVIGATION

function navigation(e, update) {
  const cb = update.callback_query;

  const botId = String(e.BOT_TOKEN).split(":")[0];

  let current = null;

  if (
    cb?.message?.chat?.type === "private" &&
    cb.message.date &&
    cb.from &&
    cb.message.from?.is_bot &&
    String(cb.message.from.id) === botId &&
    String(cb.message.chat.id) === String(cb.from.id)
  ) {
    current = cb.message;
  }

  return async function(method, input = {}) {
    const data = cleanMenu(method, input);

    const isMenu =
      ["sendMessage", "sendPhoto"].includes(method) &&
      Array.isArray(
        data.reply_markup?.inline_keyboard
      );

    if (
      !current ||
      !isMenu ||
      String(data.chat_id) !==
        String(current.chat.id)
    ) {
      return api(e, method, data);
    }

    const previous = current;

    const target = {
      chat_id: current.chat.id,
      message_id: current.message_id
    };

    try {
      let edited;

      if (method === "sendPhoto") {
        edited = await api(e, "editMessageMedia", {
          ...target,
          media: {
            type: "photo",
            media: data.photo,
            caption: data.caption || ""
          },
          reply_markup: data.reply_markup
        });

      } else if (
        typeof current.text === "string"
      ) {
        edited = await api(e, "editMessageText", {
          ...target,
          text: data.text,
          reply_markup: data.reply_markup
        });
      }

      if (edited) {
        if (typeof edited === "object") {
          current = edited;
        }

        return edited;
      }

    } catch (error) {
      if (
        /message is not modified/i.test(
          error.message
        )
      ) {
        return current;
      }

      if (error.code !== 400) {
        throw error;
      }
    }

    // PHOTO TO TEXT OR EDIT FALLBACK

    const next = await api(e, method, data);

    if (
      next?.message_id &&
      next.message_id !== previous.message_id
    ) {
      current = next;

      await retireMenu(e, previous);
    }

    return next;
  };
}

// WORKER

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;

    if (path === "/health") {
      const response = await legacy.fetch(
        request, env, ctx
      );

      const old = await response.json();

      return Response.json({
        ...old,
        version: VERSION,
        legacyVersion: old.version,
        navigationMode: "EDIT_OR_REPLACE",
        mode: "DEMO"
      }, {
        status: response.status,
        headers: {
          "Cache-Control": "no-store"
        }
      });
    }

    if (
      path === "/webhook" &&
      request.method === "POST" &&
      env.WEBHOOK_SECRET &&
      request.headers.get(
        "X-Telegram-Bot-Api-Secret-Token"
      ) === env.WEBHOOK_SECRET
    ) {
      try {
        const update =
          await request.clone().json();

        const scoped = Object.create(env);

        scoped.NAV_TELEGRAM =
          navigation(env, update);

        return await legacy.fetch(
          request, scoped, ctx
        );

      } catch {
        console.error(
          "V6.3 navigation failed"
        );

        return new Response(
          "Processing failed",
          { status: 500 }
        );
      }
    }

    return legacy.fetch(request, env, ctx);
  },

  async scheduled(controller, env, ctx) {
    return legacy.scheduled(
      controller, env, ctx
    );
  }
};

// END OF V6.3.0
