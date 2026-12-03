
import { getStore } from "@netlify/blobs";

const db = getStore({
  name: "kavxy-v6-customers",
  consistency: "strong"
});

function customerKey(userId) {
  const id = String(userId);

  if (!/^[1-9]\d{0,19}$/.test(id)) {
    throw new Error("Invalid customer ID");
  }

  return `customer-${id}`;
}

export async function getCustomer(userId) {
  return await db.get(customerKey(userId), {
    type: "json"
  });
}

export async function registerCustomer(user) {
  const key = customerKey(user.id);
  const existing = await getCustomer(user.id);
  const now = new Date().toISOString();

  const customer = {
    ...(existing || {
      userId: String(user.id),
      role: "CUSTOMER",
      status: "ACTIVE",
      mode: "DEMO",
      createdAt: now,
      settings: {
        language: "my",
        announcements: true,
        promotions: false,
        priceUpdates: false,
        orderUpdates: true,
        showGameImages: true,
        showPackageImages: true
      }
    }),
    firstName: String(
      user.first_name || ""
    ),
    username: String(
      user.username || ""
    ),
    lastActiveAt: now
  };

  await db.setJSON(key, customer);

  return customer;
}

export async function updateCustomerSettings(
  userId,
  changes
) {
  const customer = await getCustomer(userId);

  if (!customer) {
    throw new Error("Customer not found");
  }

  const allowed = [
    "announcements",
    "promotions",
    "priceUpdates",
    "orderUpdates",
    "showGameImages",
    "showPackageImages"
  ];

  const settings = {
    ...customer.settings
  };

  for (const key of allowed) {
    if (typeof changes[key] === "boolean") {
      settings[key] = changes[key];
    }
  }

  if (["my", "en"].includes(changes.language)) {
    settings.language = changes.language;
  }

  customer.settings = settings;
  customer.updatedAt = new Date().toISOString();

  await db.setJSON(
    customerKey(userId),
    customer
  );

  return customer;
}

export async function getCustomerSettings(userId) {
  const customer = await getCustomer(userId);

  return customer?.settings || null;
}
