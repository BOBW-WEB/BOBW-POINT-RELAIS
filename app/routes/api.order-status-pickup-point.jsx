// Endpoint appele par l'extension Customer Account "page de statut de la
// commande" (colissimo-order-status-ui) pour lire le point retrait deja
// sauvegarde. Distinct de api.pickup-point.jsx (appele par l'extension
// Checkout) car l'authentification est differente : session token Customer
// Account (authenticate.public.customerAccount), pas Checkout. Les deux
// routes lisent la meme table via getPickupPoint.

import { authenticateCustomerAccount } from "../customer-account-auth.server";
import { buildOrderGid } from "../colissimo-notes";
import { getPickupPoint } from "../pickup-point.server";

export async function loader({ request }) {
  // Preflight CORS (OPTIONS) : voir checkout-auth.server.js / api.pickup-point.jsx.
  const { cors } = await authenticateCustomerAccount(request);
  return cors(new Response(null, { status: 204 }));
}

export async function action({ request }) {
  const { sessionToken, cors } = await authenticateCustomerAccount(request);
  const shop = sessionToken.dest.includes("://")
    ? new URL(sessionToken.dest).hostname
    : sessionToken.dest;

  if (request.method !== "POST") {
    return cors(
      Response.json({ error: "method_not_allowed" }, { status: 405 }),
    );
  }

  const body = await request.json();
  const { orderId } = body;

  if (!orderId) {
    return cors(Response.json({ error: "missing_fields" }, { status: 400 }));
  }

  const orderGid = buildOrderGid(orderId);
  const pickupPoint = await getPickupPoint({ shop, orderId: orderGid });

  return cors(Response.json({ pickupPoint: pickupPoint || null }));
}
