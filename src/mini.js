// KAVXY V6.4.1
// MINI APP BACKEND
// DEMO ONLY

import legacy from "./v63.js";

const VERSION = "6.4.1";
const encoder = new TextEncoder();

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store"
    }
  });
}

function q(e, sql, ...values) {
  const s = e.DB.prepare(sql);

  return values.length ?
    s.bind(...values) : s;
}

// TELEGRAM AUTHENTICATION

async function verifyInitData(e, raw) {
  if (
    !e.BOT_TOKEN ||
    typeof raw !== "string" ||
    !raw ||
    raw.length > 16000
  ) return null;

  const p = new URLSearchParams(raw);
  const keys = [...p.keys()];

  if (new Set(keys).size !== keys.length)
    return null;

  const hash = p.get("hash");

  if (!hash || !/^[a-f0-9]{64}$/i.test(hash))
    return null;

  p.delete("hash");
  p.sort();

  const check = [...p.entries()]
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const algorithm = {
    name: "HMAC",
    hash: "SHA-256"
  };

  const initialKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode("WebAppData"),
    algorithm,
    false,
    ["sign"]
  );

  const secret = await crypto.subtle.sign(
    "HMAC",
    initialKey,
    encoder.encode(e.BOT_TOKEN)
  );

  const key = await crypto.subtle.importKey(
    "raw",
    secret,
    algorithm,
    false,
    ["verify"]
  );

  const signature = Uint8Array.from(
    hash.match(/../g).map(x => parseInt(x, 16))
  );

  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    signature,
    encoder.encode(check)
  );

  if (!valid) return null;

  const date = Number(p.get("auth_date"));
  const age = Math.floor(Date.now() / 1000) - date;

  if (
    !Number.isSafeInteger(date) ||
    age > 3600 ||
    age < -60
  ) return null;

  try {
    const user = JSON.parse(
      p.get("user") || "null"
    );

    if (
      !user ||
      !Number.isSafeInteger(user.id) ||
      user.id <= 0
    ) return null;

    return user;

  } catch {
    return null;
  }
}

// MINI APP API

async function miniAPI(request, e) {
  if (request.method !== "POST") {
    return json({
      success: false,
      message: "Method not allowed"
    }, 405);
  }

  try {
    const body = await request.json();

    const user = await verifyInitData(
      e, body?.initData
    );

    if (!user) {
      return json({
        success: false,
        message: "Reopen the Mini App from Telegram."
      }, 401);
    }

    const id = String(user.id);

    const profile = await q(e, `
      SELECT first_name, role,
        status, created_at
      FROM customers
      WHERE user_id=?
    `, id).first();

    if (!profile || profile.status !== "ACTIVE") {
      return json({
        success: false,
        message: "Open /start in the bot first."
      }, 403);
    }

    const wallet = await q(e, `
      SELECT balance,currency,status
      FROM wallets
      WHERE user_id=? AND mode='DEMO'
    `, id).first();

    const settings = await q(e, `
      SELECT language,announcements,
        promotions,price_updates,
        order_updates,show_game_images,
        show_package_images
      FROM customer_settings
      WHERE user_id=?
    `, id).first();

    const orders = await q(e, `
      SELECT o.id,o.status,o.total_price,
        o.created_at,
        g.name AS game_name,
        p.name AS package_name
      FROM orders o
      JOIN games g ON g.id=o.game_id
      JOIN packages p ON p.id=o.package_id
      WHERE o.customer_id=?
        AND o.mode='DEMO'
      ORDER BY o.created_at DESC,o.id DESC
      LIMIT 20
    `, id).all();

    const transactions = await q(e, `
      SELECT type,amount,created_at
      FROM transactions
      WHERE user_id=? AND mode='DEMO'
      ORDER BY created_at DESC,id DESC
      LIMIT 20
    `, id).all();

    const games = await q(e, `
      SELECT id,name
      FROM games
      WHERE active=1
      ORDER BY name,id
      LIMIT 50
    `).all();

    const packages = await q(e, `
      SELECT p.id,p.game_id,p.name,
      CASE WHEN c.role='RESELLER'
        AND EXISTS(
          SELECT 1 FROM resellers r
          WHERE r.user_id=c.user_id
          AND r.status='APPROVED'
        )
      THEN COALESCE(
        p.reseller_price,p.customer_price
      )
      ELSE p.customer_price
      END AS price
      FROM packages p
      JOIN games g ON g.id=p.game_id
      JOIN customers c ON c.user_id=?
      WHERE p.active=1
        AND g.active=1
        AND c.status='ACTIVE'
      ORDER BY p.game_id,price,p.id
      LIMIT 300
    `, id).all();

    const news = await q(e, `
      SELECT category,message,created_at
      FROM announcements
      WHERE status='PUBLISHED'
        AND (
          (category='ANNOUNCEMENT' AND ?=1)
          OR
          (category='PROMOTION' AND ?=1)
        )
      ORDER BY created_at DESC,id DESC
      LIMIT 10
    `,
      Number(settings?.announcements || 0),
      Number(settings?.promotions || 0)
    ).all();

    return json({
      success: true,
      version: VERSION,
      mode: "DEMO",
      profile,
      wallet,
      settings: settings || {},
      orders: orders.results,
      transactions: transactions.results,
      games: games.results,
      packages: packages.results,
      news: news.results
    });

  } catch {
    console.error("Mini App API failed");

    return json({
      success: false,
      message: "Mini App connection failed."
    }, 500);
  }
}

// CLOUDFLARE WORKER

export default {
  async fetch(request, e, ctx) {
    const path = new URL(request.url).pathname;

    if (path === "/mini/api") {
      return miniAPI(request, e);
    }

    if (path === "/health") {
      const res = await legacy.fetch(
        request, e, ctx
      );

      const old = await res.json();

      return json({
        ...old,
        version: VERSION,
        previousVersion: old.version,
        miniApp: "AVAILABLE",
        miniAppAuth: "TELEGRAM_INIT_DATA",
        miniAppMode: "READ_ONLY",
        mode: "DEMO"
      }, res.status);
    }

    return legacy.fetch(request, e, ctx);
  },

  async scheduled(controller, e, ctx) {
    return legacy.scheduled(
      controller, e, ctx
    );
  }
};

// END OF V6.4.1 MINI APP
