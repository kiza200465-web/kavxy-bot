
import {
  verifyTelegramUser
} from "../lib/auth.mjs";

import {
  getOrCreateWallet,
  getDemoPinStatus,
  verifyDemoPin
} from "../lib/wallet.mjs";

function json(data, status = 200) {
  return new Response(
    JSON.stringify(data),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      }
    }
  );
}

export default async function handler(request) {

  if (request.method !== "POST") {
    return json({
      success: false,
      error: "Method not allowed"
    }, 405);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({
      success: false,
      error: "Invalid request"
    }, 400);
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return json({
      success: false,
      error: "Invalid request"
    }, 400);
  }

  const { initData, action } = body;

  let user;

  try {

    user = verifyTelegramUser(initData);

  } catch {

    return json({
      success: false,
      error: "Telegram authentication failed"
    }, 401);

  }

  try {

    switch (action) {

      // CUSTOMER ACCOUNT

      case "account": {

        const wallet =
          await getOrCreateWallet(user.id);

        return json({
          success: true,
          user: {
            id: user.id,
            firstName: user.firstName
          },
          wallet: {
            balance: wallet.balance,
            currency: wallet.currency,
            mode: "DEMO",
            status: wallet.status
          }
        });
      }

      // WALLET BALANCE

      case "balance": {

        const wallet =
          await getOrCreateWallet(user.id);

        return json({
          success: true,
          balance: wallet.balance,
          currency: wallet.currency,
          mode: "DEMO"
        });
      }

      // TRANSACTION HISTORY

      case "history": {

        const wallet =
          await getOrCreateWallet(user.id);

        return json({
          success: true,
          transactions:
            (wallet.transactions || []).slice(0, 50),
          mode: "DEMO"
        });
      }

      // DEMO PIN STATUS

      case "pin_status": {

        const result =
          await getDemoPinStatus(user.id);

        return json({
          success: true,
          ...result
        });
      }

      // DEMO PIN VERIFICATION

      case "verify_pin": {

        const { pin } = body;

        if (
          typeof pin !== "string" ||
          !/^\d{6}$/.test(pin)
        ) {
          return json({
            success: false,
            error: "Enter a 6-digit demo PIN"
          }, 400);
        }

        const result =
          await verifyDemoPin(user.id, pin);

        return json({
          success: true,
          verified: result.verified,
          message: result.message,
          mode: "DEMO",
          simulationOnly: true
        });
      }

      // UNKNOWN ACTION

      default:

        return json({
          success: false,
          error: "Unknown action"
        }, 400);
    }

  } catch {

    return json({
      success: false,
      error: "Server error"
    }, 500);

  }
}
