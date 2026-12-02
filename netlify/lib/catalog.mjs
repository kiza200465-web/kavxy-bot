
import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";

function database() {
  return getStore({
    name: "kavxy-catalog",
    consistency: "strong"
  });
}

export async function getGames() {
  const db = database();

  const games = await db.get("games", {
    type: "json"
  });

  return games ?? [
    {
      id: "ML",
      name: "Mobile Legends",
      serverRequired: true,
      active: true
    },
    {
      id: "PUBG",
      name: "PUBG Mobile",
      serverRequired: false,
      active: true
    },
    {
      id: "FF",
      name: "Free Fire",
      serverRequired: false,
      active: true
    }
  ];
}

export async function addGame(name, serverRequired = false) {
  name = String(name).trim();

  if (!name || name.length > 80) {
    throw new Error("Invalid game name");
  }

  const games = await getGames();

  const game = {
    id: randomUUID().slice(0, 12),
    name,
    serverRequired,
    active: true
  };

  games.push(game);

  await database().setJSON("games", games);

  return game;
}

export async function getPackages(gameId) {
  return await database().get(
    `packages-${gameId}`,
    { type: "json" }
  ) ?? [];
}

function validatePrice(price) {
  const value = Number(price);

  if (
    !Number.isSafeInteger(value) ||
    value <= 0
  ) {
    throw new Error("Invalid price");
  }

  return value;
}

export async function addPackage(gameId, name, price) {
  const games = await getGames();

  if (!games.some(g => g.id === gameId)) {
    throw new Error("Game not found");
  }

  name = String(name).trim();

  if (!name || name.length > 80) {
    throw new Error("Invalid package name");
  }

  const packages = await getPackages(gameId);

  const item = {
    id: randomUUID().slice(0, 12),
    name,
    price: validatePrice(price),
    active: true,
    createdAt: new Date().toISOString()
  };

  packages.push(item);

  await database().setJSON(
    `packages-${gameId}`,
    packages
  );

  return item;
}

export async function updatePackage(
  gameId,
  packageId,
  changes
) {
  const packages = await getPackages(gameId);

  const item = packages.find(
    p => p.id === packageId
  );

  if (!item) {
    throw new Error("Package not found");
  }

  if (changes.price !== undefined) {
    item.price = validatePrice(changes.price);
  }

  if (changes.name !== undefined) {
    const name = String(changes.name).trim();

    if (!name || name.length > 80) {
      throw new Error("Invalid package name");
    }

    item.name = name;
  }

  if (typeof changes.active === "boolean") {
    item.active = changes.active;
  }

  item.updatedAt = new Date().toISOString();

  await database().setJSON(
    `packages-${gameId}`,
    packages
  );

  return item;
}

export async function deletePackage(
  gameId,
  packageId
) {
  const packages = await getPackages(gameId);

  const updated = packages.filter(
    p => p.id !== packageId
  );

  await database().setJSON(
    `packages-${gameId}`,
    updated
  );
}

export function formatPrice(price) {
  return Number(price).toLocaleString("en-US") + " Ks";
}
