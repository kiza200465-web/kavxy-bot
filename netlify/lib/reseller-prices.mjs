
import { getStore } from "@netlify/blobs";

import {
  getPackages
} from "./catalog.mjs";

import {
  getAccountRole
} from "./resellers.mjs";

const db = getStore({
  name: "kavxy-v6-prices",
  consistency: "strong"
});

// Admin permission
function requireAdmin(userId) {
  if (
    !process.env.ADMIN_ID ||
    String(userId) !== String(process.env.ADMIN_ID)
  ) {
    throw new Error("Access denied");
  }
}

// Validate catalog ID
function validateId(value) {
  const id = String(value || "");

  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    throw new Error("Invalid ID");
  }

  return id;
}

// Generate database key
function priceKey(gameId, packageId) {
  return (
    `price-${validateId(gameId)}` +
    `:${validateId(packageId)}`
  );
}

// Validate demo price
function validatePrice(value) {
  if (
    typeof value !== "number" &&
    typeof value !== "string"
  ) {
    throw new Error("Invalid price");
  }

  if (
    typeof value === "string" &&
    !/^\d+$/.test(value.trim())
  ) {
    throw new Error("Invalid price");
  }

  const price = Number(value);

  if (
    !Number.isSafeInteger(price) ||
    price < 0 ||
    price > 1000000000
  ) {
    throw new Error("Invalid price");
  }

  return price;
}

// Find catalog package
async function findPackage(
  gameId,
  packageId
) {
  const gid = validateId(gameId);
  const pid = validateId(packageId);

  const packages = await getPackages(gid);

  const item = packages.find(
    p => p.id === pid
  );

  if (!item) {
    throw new Error("Package not found");
  }

  return item;
}

// Internal pricing lookup
async function readPrices(
  gameId,
  packageId
) {
  const item = await findPackage(
    gameId,
    packageId
  );

  const saved = await db.get(
    priceKey(gameId, packageId),
    { type: "json" }
  );

  return {
    gameId,
    packageId,
    packageName: item.name,
    active: item.active === true,

    costPrice:
      saved?.costPrice ?? null,

    customerPrice:
      saved?.customerPrice ??
      validatePrice(item.price),

    resellerPrice:
      saved?.resellerPrice ?? null,

    currency: "MMK",
    mode: "DEMO",

    updatedAt:
      saved?.updatedAt ?? null
  };
}

// Admin pricing details
export async function getAdminPrices(
  gameId,
  packageId,
  adminId
) {
  requireAdmin(adminId);

  const p = await readPrices(
    gameId,
    packageId
  );

  return {
    ...p,

    customerProfit:
      p.costPrice === null
        ? null
        : p.customerPrice - p.costPrice,

    resellerProfit:
      p.costPrice === null ||
      p.resellerPrice === null
        ? null
        : p.resellerPrice - p.costPrice
  };
}

// Update demo prices
export async function updatePrices(
  gameId,
  packageId,
  changes,
  adminId
) {
  requireAdmin(adminId);

  const current = await readPrices(
    gameId,
    packageId
  );

  const next = {
    costPrice: current.costPrice,
    customerPrice: current.customerPrice,
    resellerPrice: current.resellerPrice
  };

  const allowed = [
    "costPrice",
    "customerPrice",
    "resellerPrice"
  ];

  for (const key of allowed) {
    if (Object.hasOwn(changes, key)) {
      next[key] = validatePrice(
        changes[key]
      );
    }
  }

  if (next.customerPrice <= 0) {
    throw new Error(
      "Customer price must be positive"
    );
  }

  if (
    next.resellerPrice !== null &&
    next.resellerPrice <= 0
  ) {
    throw new Error(
      "Reseller price must be positive"
    );
  }

  if (
    next.costPrice !== null &&
    next.customerPrice < next.costPrice
  ) {
    throw new Error(
      "Customer price is below cost"
    );
  }

  if (
    next.resellerPrice !== null &&
    next.resellerPrice > next.customerPrice
  ) {
    throw new Error(
      "Reseller price exceeds customer price"
    );
  }

  if (
    next.costPrice !== null &&
    next.resellerPrice !== null &&
    next.resellerPrice < next.costPrice
  ) {
    throw new Error(
      "Reseller price is below cost"
    );
  }

  const record = {
    ...next,
    gameId,
    packageId,
    currency: "MMK",
    mode: "DEMO",
    updatedBy: String(adminId),
    updatedAt: new Date().toISOString()
  };

  await db.setJSON(
    priceKey(gameId, packageId),
    record
  );

  return await getAdminPrices(
    gameId,
    packageId,
    adminId
  );
}

// Set cost price
export async function setCostPrice(
  gameId,
  packageId,
  price,
  adminId
) {
  return await updatePrices(
    gameId,
    packageId,
    { costPrice: price },
    adminId
  );
}

// Set customer price
export async function setCustomerPrice(
  gameId,
  packageId,
  price,
  adminId
) {
  return await updatePrices(
    gameId,
    packageId,
    { customerPrice: price },
    adminId
  );
}

// Set reseller price
export async function setResellerPrice(
  gameId,
  packageId,
  price,
  adminId
) {
  return await updatePrices(
    gameId,
    packageId,
    { resellerPrice: price },
    adminId
  );
}

// Remove special reseller price
export async function resetResellerPrice(
  gameId,
  packageId,
  adminId
) {
  requireAdmin(adminId);

  const p = await readPrices(
    gameId,
    packageId
  );

  await db.setJSON(
    priceKey(gameId, packageId),
    {
      gameId,
      packageId,
      costPrice: p.costPrice,
      customerPrice: p.customerPrice,
      resellerPrice: null,
      currency: "MMK",
      mode: "DEMO",
      updatedBy: String(adminId),
      updatedAt: new Date().toISOString()
    }
  );

  return true;
}

// Resolve price using account role
export async function getSellingPrice(
  userId,
  gameId,
  packageId
) {
  const p = await readPrices(
    gameId,
    packageId
  );

  if (!p.active) {
    throw new Error("Package unavailable");
  }

  const role = await getAccountRole(userId);

  const specialPrice =
    role === "RESELLER" &&
    p.resellerPrice !== null;

  return {
    gameId,
    packageId,
    packageName: p.packageName,

    price: specialPrice
      ? p.resellerPrice
      : p.customerPrice,

    priceType: specialPrice
      ? "RESELLER"
      : "CUSTOMER",

    currency: "MMK",
    mode: "DEMO"
  };
}

// Internal server-side order snapshot
// Never return this object to customers
export async function createPriceSnapshot(
  userId,
  gameId,
  packageId,
  quantity = 1
) {
  const qty = Number(quantity);

  if (
    !Number.isSafeInteger(qty) ||
    qty < 1 ||
    qty > 100
  ) {
    throw new Error("Invalid quantity");
  }

  const p = await readPrices(
    gameId,
    packageId
  );

  if (!p.active) {
    throw new Error("Package unavailable");
  }

  const role = await getAccountRole(userId);

  const specialPrice =
    role === "RESELLER" &&
    p.resellerPrice !== null;

  const unitPrice = specialPrice
    ? p.resellerPrice
    : p.customerPrice;

  const totalPrice = unitPrice * qty;

  const totalCost =
    p.costPrice === null
      ? null
      : p.costPrice * qty;

  return {
    gameId,
    packageId,
    packageName: p.packageName,
    accountRole: role,

    priceType: specialPrice
      ? "RESELLER"
      : "CUSTOMER",

    quantity: qty,
    unitPrice,
    unitCost: p.costPrice,
    totalPrice,
    totalCost,

    grossProfit:
      totalCost === null
        ? null
        : totalPrice - totalCost,

    currency: "MMK",
    mode: "DEMO",
    capturedAt: new Date().toISOString()
  };
}

// Admin pricing keyboard
export function buildPriceAdminMenu(
  gameId,
  packageId,
  adminId
) {
  requireAdmin(adminId);

  const gid = validateId(gameId);
  const pid = validateId(packageId);

  const suffix = `${gid}:${pid}`;

  return {
    inline_keyboard: [
      [{
        text: "📦 Change Cost Price",
        callback_data: `PR:COST:${suffix}`
      }],
      [{
        text: "👤 Change Customer Price",
        callback_data: `PR:SALE:${suffix}`
      }],
      [{
        text: "🏪 Change Reseller Price",
        callback_data: `PR:RS:${suffix}`
      }],
      [{
        text: "📊 View Profit",
        callback_data: `PR:PROFIT:${suffix}`
      }],
      [{
        text: "🔄 Reset Reseller Price",
        callback_data: `PR:RESET:${suffix}`
      }],
      [{
        text: "⬅️ Back to Admin",
        callback_data: "PR:BACK"
      }]
    ]
  };
    }
    
