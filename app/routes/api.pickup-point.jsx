// Endpoint appele par le bloc "page de statut de la commande" (OrderStatus.jsx)
// pour reafficher le point retrait/l'adresse Domicile deja sauvegarde pour
// cette commande. Meme protection Session Token que les autres routes
// checkout : authenticateCheckout derive le shop du token signe, jamais du
// corps de la requete (voir api.save-pickup-point.jsx pour le rationale).

import { authenticateCheckout } from "../checkout-auth.server";
import { buildOrderGid } from "../colissimo-notes";
import { getPickupPoint } from "../pickup-point.server";

export async function loader({ request }) {
  // Preflight CORS (OPTIONS) : voir api.save-pickup-point.jsx.
  const { cors } = await authenticateCheckout(request);
  return cors(new Response(null, { status: 204 }));
}

export async function action({ request }) {
  const { sessionToken, cors } = await authenticateCheckout(request);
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
