
import {
  createHmac,
  timingSafeEqual
} from "node:crypto";

export function verifyTelegramUser(initData) {

  const token = process.env.9089260826:AAGaoHNaQpcGce9h6gmDsb21drk5ft7Zws0;

  if (!token) {
    throw new Error("Server configuration missing");
  }

  if (
    typeof initData !== "string" ||
    !initData ||
    initData.length > 16384
  ) {
    throw new Error("Invalid Telegram data");
  }

  const params = new URLSearchParams(initData);

  const keys = [...params.keys()];

  if (new Set(keys).size !== keys.length) {
    throw new Error("Duplicate parameters");
  }

  const hash = params.get("hash");

  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) {
    throw new Error("Invalid Telegram hash");
  }

  params.delete("hash");
  params.sort();

  const dataCheckString = [...params.entries()]
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = createHmac(
    "sha256",
    "WebAppData"
  )
    .update(token)
    .digest();

  const calculatedHash = createHmac(
    "sha256",
    secretKey
  )
    .update(dataCheckString)
    .digest();

  const receivedHash = Buffer.from(hash, "hex");

  if (!timingSafeEqual(
    calculatedHash,
    receivedHash
  )) {
    throw new Error("Authentication failed");
  }

  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);

  if (
    !Number.isSafeInteger(authDate) ||
    authDate <= 0 ||
    authDate > now + 30 ||
    now - authDate > 3600
  ) {
    throw new Error("Telegram session expired");
  }

  let user;

  try {
    user = JSON.parse(params.get("user") || "null");
  } catch {
    throw new Error("Invalid Telegram user");
  }

  if (
    !user ||
    !Number.isSafeInteger(user.id) ||
    user.id <= 0
  ) {
    throw new Error("User not found");
  }

  return {
    id: String(user.id),
    firstName: user.first_name || "",
    lastName: user.last_name || "",
    username: user.username || ""
  };
}
