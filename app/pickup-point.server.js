// Snapshot structure du point retrait/adresse Domicile choisi pour une
// commande, en parallele de la note texte (order-note.server.js). Sert a
// reafficher le point sur la page de statut de la commande sans redemander a
// l'API Colissimo (qui ne sait pas relire un point par son id, voir
// colissimo-client.server.js).

import prisma from "./db.server";

// Toujours appele cote client (api.save-pickup-point.jsx) : le choix du
// client est la verite, meme si un filet de secours webhook avait deja
// pose une ligne avant.
export async function upsertPickupPoint({ shop, orderId, point, domicileAddress }) {
  const data = point
    ? {
        isHome: false,
        colissimoId: String(point.id ?? ""),
        type: point.type || null,
        name: point.name || null,
        address1: point.address1 || null,
        address2: null,
        zipCode: point.zipCode || null,
        city: point.city || null,
        countryCode: point.countryCode || "FR",
        phone: point.phone || null,
        hours: point.hours || null,
      }
    : {
        isHome: true,
        colissimoId: null,
        type: null,
        name: domicileAddress.name || null,
        address1: domicileAddress.address1 || null,
        address2: domicileAddress.address2 || null,
        zipCode: domicileAddress.zipCode || null,
        city: domicileAddress.city || null,
        countryCode: "FR",
        phone: domicileAddress.phone || null,
        hours: null,
      };

  return prisma.pickupPoint.upsert({
    where: { shop_orderId: { shop, orderId } },
    create: { shop, orderId, updatedBy: "client", ...data },
    update: { updatedBy: "client", ...data },
  });
}

// Filet de secours (webhooks.orders.create.jsx) : ne pose une ligne que si
// aucune n'existe encore, pour ne jamais ecraser un choix client avec le
// point "le plus proche" devine automatiquement.
export async function insertPickupPointIfMissing({ shop, orderId, point, domicileAddress }) {
  const data = point
    ? {
        isHome: false,
        colissimoId: String(point.id ?? ""),
        type: point.type || null,
        name: point.name || null,
        address1: point.address1 || null,
        address2: null,
        zipCode: point.zipCode || null,
        city: point.city || null,
        countryCode: point.countryCode || "FR",
        phone: point.phone || null,
        hours: point.hours || null,
      }
    : {
        isHome: true,
        colissimoId: null,
        type: null,
        name: domicileAddress.name || null,
        address1: domicileAddress.address1 || null,
        address2: domicileAddress.address2 || null,
        zipCode: domicileAddress.zipCode || null,
        city: domicileAddress.city || null,
        countryCode: "FR",
        phone: domicileAddress.phone || null,
        hours: null,
      };

  return prisma.pickupPoint.upsert({
    where: { shop_orderId: { shop, orderId } },
    create: { shop, orderId, updatedBy: "webhook", ...data },
    update: {},
  });
}

export async function getPickupPoint({ shop, orderId }) {
  return prisma.pickupPoint.findUnique({
    where: { shop_orderId: { shop, orderId } },
  });
}
