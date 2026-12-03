
import { getStore } from "@netlify/blobs";

import {
  getGames,
  addGame,
  getPackages,
  addPackage,
  updatePackage,
  deletePackage,
  formatPrice
} from "../lib/catalog.mjs";

// ==============================
// CONFIGURATION
// ==============================

const TOKEN = process.env.BOT_TOKEN;
const SECRET = process.env.WEBHOOK_SECRET;
const ADMIN = process.env.ADMIN_ID;

const PAY_URL =
  "https://kavxy-bot.netlify.app/pay/";

const isAdmin = id =>
  String(id) === String(ADMIN);

const btn = (text, callback_data) => ({
  text,
  callback_data
});

const walletBtn = (text) => ({
  text,
  web_app: {
    url: PAY_URL
  }
});

// ==============================
// TELEGRAM API
// ==============================

async function api(method, data) {
  const res = await fetch(
    `https://api.telegram.org/bot${TOKEN}/${method}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(data)
    }
  );

  const result = await res.json();

  if (!result.ok) {
    throw new Error("Telegram API error");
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

function store(name) {
  return getStore({
    name,
    consistency: "strong"
  });
}

// ==============================
// MAIN MENU
// ==============================

async function menu(id) {
  const games = await getGames();

  const buttons = games
    .filter(g => g.active)
    .map(g => [
      btn("🎮 " + g.name, `G:${g.id}`)
    ]);

  buttons.push([
    walletBtn("💳 Kavxy Pay Demo Wallet")
  ]);

  buttons.push([
    btn("📋 My Orders", "MY")
  ]);

  if (isAdmin(id)) {
    buttons.push([
      btn("👑 Admin Panel", "ADMIN")
    ]);
  }

  await send(
    id,
    "🎮 KAVXY GAME SHOP\n\n" +
    "Game ရွေးချယ်ပါ။\n\n" +
    "💳 Kavxy Pay Demo Wallet\n\n" +
    "🧪 Demo Mode — ငွေအစစ်မသုံးပါ။",
    buttons
  );
}

// ==============================
// DEMO WALLET
// ==============================

async function openWallet(id) {
  await send(
    id,
    "💳 KAVXY PAY\n\n" +
    "Demo Balance\n" +
    "Transaction History\n" +
    "Demo Code Verification\n\n" +
    "🧪 Simulation only.\n" +
    "Do not transfer real money.",
    [
      [walletBtn("💳 Open Kavxy Pay")],
      [btn("🏠 Main Menu", "HOME")]
    ]
  );
}

// ==============================
// ADMIN PANEL
// ==============================

async function adminPanel(id) {
  if (!isAdmin(id)) return;

  await send(
    id,
    "👑 KAVXY ADMIN PANEL",
    [
      [btn("➕ Add Game", "A:GAME")],
      [btn("📦 Manage Packages", "A:PACK")],
      [btn("⏳ Pending Orders", "A:LIST:PENDING")],
      [btn("✅ Confirmed Orders", "A:LIST:CONFIRMED")],
      [btn("❌ Rejected Orders", "A:LIST:REJECTED")],
      [btn("📊 Statistics", "A:STATS")],
      [walletBtn("💳 Demo Wallet")],
      [btn("🏠 Main Menu", "HOME")]
    ]
  );
}

async function manageGames(id) {
  const games = await getGames();

  await send(
    id,
    "🎮 Manage Packages\n\nGame ရွေးပါ။",
    [
      ...games.map(g => [
        btn(g.name, `A:G:${g.id}`)
      ]),
      [btn("⬅ Back", "ADMIN")]
    ]
  );
}

async function managePackages(id, gameId) {
  const packages = await getPackages(gameId);

  await send(
    id,
    "📦 PACKAGE MANAGEMENT",
    [
      [btn("➕ Add Package", `A:ADD:${gameId}`)],

      ...packages.map(p => [
        btn(
          `${p.active ? "🟢" : "🔴"} ${p.name} — ${formatPrice(p.price)}`,
          `A:P:${gameId}:${p.id}`
        )
      ]),

      [btn("⬅ Back", "A:PACK")]
    ]
  );
}

async function packagePanel(id, gameId, packageId) {
  const packages = await getPackages(gameId);

  const p = packages.find(
    x => x.id === packageId
  );

  if (!p) {
    return send(id, "Package not found.");
  }

  await send(
    id,
    "📦 " + p.name +
    "\n💰 " + formatPrice(p.price) +
    "\nStatus: " +
    (p.active ? "Active" : "Disabled"),
    [
      [btn("💰 Change Price", `A:PRICE:${gameId}:${p.id}`)],

      [btn("✏️ Edit Name", `A:NAME:${gameId}:${p.id}`)],

      [btn(
        p.active ? "🔴 Disable" : "🟢 Enable",
        `A:TOGGLE:${gameId}:${p.id}`
      )],

      [btn("🗑 Delete", `A:DELETE:${gameId}:${p.id}`)],

      [btn("⬅ Back", `A:G:${gameId}`)]
    ]
  );
}

// ==============================
// ORDER DETAILS
// ==============================

function details(o) {
  return (
    `🆔 Order: ${o.orderId}\n` +
    `🎮 Game: ${o.gameName}\n` +
    `📦 Package: ${o.packageName}\n` +
    `💰 Price: ${formatPrice(o.price)}\n` +
    `👤 User ID: ${o.userId}\n` +
    (o.serverId
      ? `🌐 Server ID: ${o.serverId}\n`
      : "") +
    `📋 Status: ${o.status || "DRAFT"}\n` +
    "🧪 Demo Only"
  );
}

async function orderSummary(id, state) {
  await send(
    id,
    "📋 ORDER SUMMARY\n\n" +
    details(state),
    [
      [btn("📨 Submit Order", `SUB:${state.orderId}`)],
      [btn("❌ Cancel", "HOME")]
    ]
  );
}

async function allOrders(db) {
  const result = [];

  for await (const page of db.list({
    paginate: true
  })) {
    for (const blob of page.blobs) {
      const order = await db.get(blob.key, {
        type: "json"
      });

      if (order) {
        result.push(order);
      }
    }
  }

  return result.sort(
    (a, b) =>
      String(b.createdAt).localeCompare(
        String(a.createdAt)
      )
  );
}

async function notifyAdmin(order) {
  await send(
    ADMIN,
    "🔔 NEW DEMO ORDER\n\n" +
    details(order),
    [
      [
        btn("✅ Confirm", `A:OK:${order.orderId}`),
        btn("❌ Reject", `A:NO:${order.orderId}`)
      ]
    ]
  );
}

// ==============================
// MAIN WEBHOOK
// ==============================

export default async function (request) {

  if (request.method === "GET") {
    return new Response(
      "Kavxy Bot V5 Demo Wallet Online"
    );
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

    // Keep existing databases.

    const sessions = store("kavxy-v4-sessions");
    const orders = store("kavxy-v4-orders");

    const update = await request.json();

    const msg = update.message;
    const cb = update.callback_query;

    // ==========================
    // TEXT MESSAGES
    // ==========================

    if (msg && msg.chat.type === "private") {

      const id = msg.chat.id;
      const key = String(id);
      const text = (msg.text || "").trim();

      if (text === "/start" || text === "/cancel") {

        await sessions.delete(key);
        await menu(id);

        return new Response("OK");
      }

      if (text === "/wallet" || text === "/pay") {

        await openWallet(id);

        return new Response("OK");
      }

      if (text === "/id") {

        await send(id, `Telegram ID: ${id}`);

        return new Response("OK");
      }

      if (text === "/admin") {

        if (!isAdmin(id)) {

          await send(id, "⛔ Admin access only.");

        } else {

          await sessions.delete(key);
          await adminPanel(id);
        }

        return new Response("OK");
      }

      const state = await sessions.get(key, {
        type: "json"
      });

      if (!state) {

        await menu(id);

        return new Response("OK");
      }

      // ========================
      // ADMIN INPUT
      // ========================

      if (state.step.startsWith("A_")) {

        if (!isAdmin(id)) {
          return new Response("OK");
        }

        if (
          ["A_GAME", "A_ADD_NAME", "A_NAME"]
            .includes(state.step) &&
          (!text || text.length > 80)
        ) {

          await send(
            id,
            "အမည် ၁ မှ ၈၀ စာလုံးအတွင်း ထည့်ပါ။"
          );

          return new Response("OK");
        }

        if (state.step === "A_GAME") {

          state.name = text;
          state.step = "A_SERVER";

          await sessions.setJSON(key, state);

          await send(
            id,
            "Server ID လိုအပ်ပါသလား?",
            [
              [btn("Yes", "A:SERVER:YES")],
              [btn("No", "A:SERVER:NO")],
              [btn("Cancel", "ADMIN")]
            ]
          );

        } else if (state.step === "A_ADD_NAME") {

          state.name = text;
          state.step = "A_ADD_PRICE";

          await sessions.setJSON(key, state);

          await send(
            id,
            "💰 Demo ဈေးနှုန်း (Ks) ထည့်ပါ။"
          );

        } else if (
          state.step === "A_ADD_PRICE" ||
          state.step === "A_PRICE"
        ) {

          const price = Number(text);

          if (
            !/^\d+$/.test(text) ||
            !Number.isSafeInteger(price) ||
            price <= 0
          ) {

            await send(
              id,
              "⚠️ မှန်ကန်သော ဈေးနှုန်းထည့်ပါ။"
            );

            return new Response("OK");
          }

          if (state.step === "A_ADD_PRICE") {

            await addPackage(
              state.gameId,
              state.name,
              price
            );

          } else {

            await updatePackage(
              state.gameId,
              state.packageId,
              { price }
            );
          }

          await sessions.delete(key);

          await send(id, "✅ Saved successfully.");

          await managePackages(id, state.gameId);

        } else if (state.step === "A_NAME") {

          await updatePackage(
            state.gameId,
            state.packageId,
            { name: text }
          );

          await sessions.delete(key);

          await send(
            id,
            "✅ Package name updated."
          );

          await managePackages(id, state.gameId);
        }

        return new Response("OK");
      }

      // ========================
      // CUSTOMER INPUT
      // ========================

      if (state.step === "USER_ID") {

        if (!/^\d{3,20}$/.test(text)) {

          await send(
            id,
            "⚠️ Game User ID ပြန်ထည့်ပါ။"
          );

          return new Response("OK");
        }

        state.userId = text;

        if (state.serverRequired) {

          state.step = "SERVER_ID";

          await sessions.setJSON(key, state);

          await send(
            id,
            "🌐 စမ်းသပ်ရန် Server ID အတုထည့်ပါ။"
          );

        } else {

          state.step = "SUBMIT";

          await sessions.setJSON(key, state);

          await orderSummary(id, state);
        }

      } else if (state.step === "SERVER_ID") {

        if (!/^\d{1,10}$/.test(text)) {

          await send(
            id,
            "⚠️ Server ID ပြန်ထည့်ပါ။"
          );

          return new Response("OK");
        }

        state.serverId = text;
        state.step = "SUBMIT";

        await sessions.setJSON(key, state);

        await orderSummary(id, state);
      }

      return new Response("OK");
    }

    // ==========================
    // BUTTON CALLBACKS
    // ==========================

    if (cb && cb.message?.chat.type === "private") {

      const id = cb.message.chat.id;
      const key = String(id);

      const data = cb.data || "";
      const parts = data.split(":");

      const adminAction =
        data === "ADMIN" ||
        data.startsWith("A:");

      if (
        adminAction &&
        (!isAdmin(cb.from.id) || !isAdmin(id))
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

      if (data === "HOME") {

        await sessions.delete(key);
        await menu(id);

      } else if (data === "ADMIN") {

        await sessions.delete(key);
        await adminPanel(id);

      } else if (data === "A:GAME") {

        await sessions.setJSON(key, {
          step: "A_GAME"
        });

        await send(
          id,
          "🎮 Game အသစ်အမည်ထည့်ပါ။"
        );

      } else if (data.startsWith("A:SERVER:")) {

        const state = await sessions.get(key, {
          type: "json"
        });

        if (state?.step === "A_SERVER") {

          await addGame(
            state.name,
            parts[2] === "YES"
          );

          await sessions.delete(key);

          await send(id, "✅ New game added.");

          await adminPanel(id);
        }

      } else if (data === "A:PACK") {

        await manageGames(id);

      } else if (
        parts[0] === "A" &&
        parts[1] === "G"
      ) {

        await managePackages(id, parts[2]);

      } else if (
        parts[0] === "A" &&
        parts[1] === "P"
      ) {

        await packagePanel(
          id,
          parts[2],
          parts[3]
        );

      } else if (
        parts[0] === "A" &&
        parts[1] === "ADD"
      ) {

        await sessions.setJSON(key, {
          step: "A_ADD_NAME",
          gameId: parts[2]
        });

        await send(
          id,
          "📦 Package အသစ်အမည်ထည့်ပါ။"
        );

      } else if (
        parts[0] === "A" &&
        ["PRICE", "NAME"].includes(parts[1])
      ) {

        await sessions.setJSON(key, {
          step: `A_${parts[1]}`,
          gameId: parts[2],
          packageId: parts[3]
        });

        await send(
          id,
          parts[1] === "PRICE"
            ? "💰 Demo ဈေးနှုန်းအသစ်ထည့်ပါ။"
            : "✏️ Package အမည်အသစ်ထည့်ပါ။"
        );

      } else if (
        parts[0] === "A" &&
        parts[1] === "TOGGLE"
      ) {

        const packages =
          await getPackages(parts[2]);

        const p = packages.find(
          x => x.id === parts[3]
        );

        if (p) {

          await updatePackage(
            parts[2],
            parts[3],
            { active: !p.active }
          );

          await packagePanel(
            id,
            parts[2],
            parts[3]
          );
        }

      } else if (
        parts[0] === "A" &&
        parts[1] === "DELETE"
      ) {

        await send(
          id,
          "⚠️ Package ဖျက်ရန် သေချာပါသလား?",
          [
            [btn(
              "🗑 Yes, Delete",
              `A:DELYES:${parts[2]}:${parts[3]}`
            )],
            [btn("Cancel", `A:G:${parts[2]}`)]
          ]
        );

      } else if (
        parts[0] === "A" &&
        parts[1] === "DELYES"
      ) {

        await deletePackage(
          parts[2],
          parts[3]
        );

        await send(id, "✅ Package deleted.");

        await managePackages(id, parts[2]);

      // ========================
      // GAME SELECTION
      // ========================

      } else if (parts[0] === "G") {

        const games = await getGames();

        const game = games.find(
          g => g.id === parts[1] && g.active
        );

        if (!game) {

          await menu(id);

          return new Response("OK");
        }

        const packages = (
          await getPackages(game.id)
        ).filter(p => p.active);

        await send(
          id,
          "🎮 " + game.name +
          (packages.length
            ? "\nPackage ရွေးပါ။"
            : "\nPackage မရှိသေးပါ။"),
          [
            ...packages.map(p => [
              btn(
                `${p.name} — ${formatPrice(p.price)}`,
                `P:${game.id}:${p.id}`
              )
            ]),

            [btn("⬅ Back", "HOME")]
          ]
        );

      // ========================
      // PACKAGE SELECTION
      // ========================

      } else if (parts[0] === "P") {

        const games = await getGames();

        const game = games.find(
          g => g.id === parts[1] && g.active
        );

        const packages =
          await getPackages(parts[1]);

        const p = packages.find(
          x => x.id === parts[2] && x.active
        );

        if (!game || !p) {

          await send(
            id,
            "Package unavailable."
          );

          return new Response("OK");
        }

        await sessions.setJSON(key, {

          step: "USER_ID",

          orderId: `KX-${update.update_id}`,

          gameId: game.id,
          gameName: game.name,

          packageId: p.id,
          packageName: p.name,

          price: p.price,

          serverRequired: game.serverRequired
        });

        await send(
          id,
          "👤 စမ်းသပ်ရန် Game User ID အတုထည့်ပါ။",
          [[btn("❌ Cancel", "HOME")]]
        );

      // ========================
      // SUBMIT ORDER
      // ========================

      } else if (parts[0] === "SUB") {

        const state = await sessions.get(key, {
          type: "json"
        });

        if (
          !state ||
          state.step !== "SUBMIT" ||
          state.orderId !== parts[1]
        ) {

          await send(id, "Order expired.");

          return new Response("OK");
        }

        const packages = await getPackages(
          state.gameId
        );

        const p = packages.find(
          x =>
            x.id === state.packageId &&
            x.active
        );

        if (!p || p.price !== state.price) {

          await sessions.delete(key);

          await send(
            id,
            "Package သို့မဟုတ် ဈေးနှုန်း ပြောင်းလဲသွားပါသည်။ ပြန်ရွေးပါ။"
          );

          await menu(id);

          return new Response("OK");
        }

        const existing = await orders.get(
          state.orderId,
          { type: "json" }
        );

        if (existing) {

          await send(
            id,
            "Order already submitted."
          );

          return new Response("OK");
        }

        const order = {

          ...state,

          customerId: id,

          status: "PENDING",

          createdAt: new Date().toISOString()
        };

        delete order.step;

        await orders.setJSON(
          order.orderId,
          order
        );

        await sessions.delete(key);

        try {

          await notifyAdmin(order);

        } catch {

          console.error(
            "Admin notification failed"
          );
        }

        await send(
          id,
          "📨 ORDER SUBMITTED\n\n" +
          details(order) +
          "\n\nAdmin အတည်ပြုချက် စောင့်ပါ။",
          [
            [btn("🏠 Main Menu", "HOME")]
          ]
        );

      // ========================
      // ADMIN ORDER CONFIRMATION
      // ========================

      } else if (
        parts[0] === "A" &&
        ["OK", "NO"].includes(parts[1])
      ) {

        const order = await orders.get(
          parts[2],
          { type: "json" }
        );

        if (!order || order.status !== "PENDING") {

          await send(
            id,
            "Order already processed."
          );

          return new Response("OK");
        }

        order.status = parts[1] === "OK"
          ? "CONFIRMED"
          : "REJECTED";

        order.updatedAt =
          new Date().toISOString();

        await orders.setJSON(
          order.orderId,
          order
        );

        try {

          await send(
            order.customerId,
            "🔔 ORDER UPDATE\n\n" +
            details(order)
          );

        } catch {

          await send(
            id,
            "Customer notification failed."
          );
        }

        await send(
          id,
          "✅ Order updated\n\n" +
          details(order)
        );

      // ========================
      // CUSTOMER ORDERS
      // ========================

      } else if (data === "MY") {

        const list = (await allOrders(orders))
          .filter(
            o => String(o.customerId) === key
          )
          .slice(0, 10);

        await send(
          id,
          "📋 MY ORDERS\n\n" +
          (list.length
            ? list.map(details).join(
                "\n\n────────\n\n"
              )
            : "Order မရှိသေးပါ။"),
          [
            [walletBtn("💳 Demo Wallet")],
            [btn("🏠 Main Menu", "HOME")]
          ]
        );

      // ========================
      // ADMIN ORDER LIST
      // ========================

      } else if (data.startsWith("A:LIST:")) {

        const list = (await allOrders(orders))
          .filter(o => o.status === parts[2])
          .slice(0, 10);

        await send(
          id,
          `📋 ${parts[2]} ORDERS\n` +
          `Showing: ${list.length}`
        );

        for (const order of list) {

          if (order.status === "PENDING") {

            await notifyAdmin(order);

          } else {

            await send(id, details(order));
          }
        }

        await adminPanel(id);

      // ========================
      // ADMIN STATISTICS
      // ========================

      } else if (data === "A:STATS") {

        const list = await allOrders(orders);

        const count = status =>
          list.filter(
            o => o.status === status
          ).length;

        await send(
          id,
          "📊 DEMO ORDER STATISTICS\n\n" +
          `Total: ${list.length}\n` +
          `Pending: ${count("PENDING")}\n` +
          `Confirmed: ${count("CONFIRMED")}\n` +
          `Rejected: ${count("REJECTED")}`,
          [[btn("⬅ Back", "ADMIN")]]
        );
      }
    }

    return new Response("OK");

  } catch (error) {

    console.error("V5 Error:", error.name);

    return new Response("Bot error", {
      status: 500
    });
  }
}
