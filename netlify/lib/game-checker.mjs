
const MYANMAR_DIGITS = "၀၁၂၃၄၅၆၇၈၉";

// Convert Myanmar digits
export function normalizeInput(input) {
  return String(input || "")
    .replace(/[၀-၉]/g, digit =>
      String(MYANMAR_DIGITS.indexOf(digit))
    )
    .trim();
}

// Parse Game ID and Server ID
export function parseGameAccount(
  input,
  serverRequired = true
) {
  const text = normalizeInput(input);

  if (text.length > 100) {
    return null;
  }

  // PUBG, Free Fire and other games
  if (!serverRequired) {
    if (!/^\d{3,20}$/.test(text)) {
      return null;
    }

    return {
      userId: text,
      serverId: null
    };
  }

  // Mobile Legends
  const match = text.match(
    /^(\d{3,20})(?:\s*\(\s*(\d{1,10})\s*\)|(?:\s*[,/-]\s*|\s+)(\d{1,10}))$/
  );

  if (!match) return null;

  return {
    userId: match[1],
    serverId: match[2] || match[3]
  };
}

// Checker configuration
export function getCheckerConfig() {
  return {
    enabled:
      process.env.ML_CHECKER_ENABLED === "true",

    required:
      process.env.ML_CHECKER_REQUIRED !== "false",

    configured:
      Boolean(process.env.ML_CHECKER_API_URL),

    timeout: 10000
  };
}

// Standard verification result
function result(status, message, extra = {}) {
  return {
    ...extra,
    status,
    verified: status === "VERIFIED",
    message,
    checkedAt: new Date().toISOString()
  };
}

// Account verification
export async function verifyGameAccount({
  gameId,
  userId,
  serverId
}) {
  const config = getCheckerConfig();

  if (!/^\d{3,20}$/.test(String(userId))) {
    return result(
      "INVALID_INPUT",
      "Invalid Game ID"
    );
  }

  if (gameId !== "ML") {
    return result(
      "UNSUPPORTED",
      "Account checker is not available for this game"
    );
  }

  if (!/^\d{1,10}$/.test(String(serverId))) {
    return result(
      "INVALID_INPUT",
      "Invalid Server ID"
    );
  }

  if (!config.enabled) {
    return result(
      "DISABLED",
      "Account checker is currently unavailable"
    );
  }

  if (!config.configured) {
    return result(
      "NOT_CONFIGURED",
      "Account checker API is not configured"
    );
  }

  // Authorized provider integration
  // must be implemented using its
  // official API documentation.

  return result(
    "PROVIDER_NOT_READY",
    "Account verification provider is not connected"
  );
}

// Generate account input message
export function buildAccountPrompt(
  gameName,
  serverRequired
) {
  if (serverRequired) {
    return [
      `🎮 Game: ${gameName}`,
      "",
      "Game ID နှင့် Server ID",
      "တစ်ခါတည်း ပေးပို့ပါ။",
      "",
      "ဥပမာ:",
      "123456789 (1234)",
      "123456789 1234",
      "",
      "Password, PIN, OTP မပေးပို့ပါနှင့်။"
    ].join("\n");
  }

  return [
    `🎮 Game: ${gameName}`,
    "",
    "Game ID ပေးပို့ပါ။",
    "",
    "ဥပမာ: 123456789",
    "",
    "Password, PIN, OTP မပေးပို့ပါနှင့်။"
  ].join("\n");
}

// Account confirmation keyboard
export function buildAccountConfirmMenu() {
  return {
    inline_keyboard: [
      [{
        text: "✅ Confirm & Continue",
        callback_data: "C:CONFIRM"
      }],
      [{
        text: "✏️ Change Game ID",
        callback_data: "C:CHANGE"
      }],
      [{
        text: "❌ Cancel Order",
        callback_data: "C:CANCEL"
      }]
    ]
  };
}

// Checker retry keyboard
export function buildCheckerRetryMenu() {
  return {
    inline_keyboard: [
      [{
        text: "🔄 Retry Verification",
        callback_data: "C:RETRY"
      }],
      [{
        text: "✏️ Change Game ID",
        callback_data: "C:CHANGE"
      }],
      [{
        text: "❌ Cancel Order",
        callback_data: "C:CANCEL"
      }]
    ]
  };
    }
