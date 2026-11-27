// Webhook GDPR obligatoire : demande de suppression des données d'un client.
// La note de commande vit uniquement sur la commande Shopify elle-même (pas
// dans notre base), mais la table PickupPoint (snapshot du point
// retrait/adresse Domicile, nom/adresse/téléphone inclus - voir
// pickup-point.server.js) en contient : on supprime les lignes liées aux
// commandes listées par Shopify.
import { authenticateWebhook } from "../shopify-multi.server";
import { buildOrderGid } from "../colissimo-notes";
import db from "../db.server";

export const action = async ({ request }) => {
  const { shop, topic, payload } = await authenticateWebhook(request);
  console.log(`Received ${topic} webhook for ${shop}`);

  const orderIds = (payload.orders_to_redact || []).map((id) =>
    buildOrderGid(String(id)),
  );
  if (orderIds.length) {
    await db.pickupPoint.deleteMany({
      where: { shop, orderId: { in: orderIds } },
    });
  }

  return new Response();
};
