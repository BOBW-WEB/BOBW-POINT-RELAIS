// Route interne (reseau prive Railway, jamais exposee publiquement en
// pratique - voir Railway private networking) appelee par l'outil
// d'onboarding (BOBW-AUTH) quand une nouvelle boutique recoit sa propre app
// "bobw-point-relais" (une app par boutique, creee dans sa propre
// organisation - voir shopify-multi.server.js pour le pourquoi).
//
// N'execute PAS `shopify app deploy` ici : un compte de service Shopify est
// scope a une seule organisation, or chaque boutique a son app dans sa
// propre organisation - un seul jeton ne peut donc pas couvrir les 300.
// Confirme empiriquement le 2026-11-27 : tenter de deployer directement
// depuis Railway echoue avec "Authorization is required... the current
// environment does not support interactive prompts" (pas de session CLI
// authentifiee sur ce conteneur). On enregistre juste les identifiants en
// base et on renvoie une commande prete a coller, a executer par un humain
// deja authentifie (session CLI perso, qui elle fonctionne sur toutes les
// organisations).
//
// Protection : un secret partage en header, en plus du reseau prive. Ce
// n'est volontairement pas authenticate.admin/webhook (ce n'est pas une
// requete Shopify) - c'est un appel interne entre nos deux projets.

import { upsertRegistration } from "../shopify-multi.server";

export async function loader() {
  return new Response(null, { status: 405 });
}

export async function action({ request }) {
  if (request.method !== "POST") {
    return Response.json({ error: "method_not_allowed" }, { status: 405 });
  }

  const expectedSecret = process.env.INTERNAL_API_SECRET;
  const providedSecret = request.headers.get("X-Internal-Secret");
  if (!expectedSecret || providedSecret !== expectedSecret) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { shop: rawShop, clientId, clientSecret } = body;

  if (!rawShop || !clientId || !clientSecret) {
    return Response.json({ error: "missing_fields" }, { status: 400 });
  }

  const shop = rawShop.includes(".myshopify.com")
    ? rawShop
    : `${rawShop}.myshopify.com`;

  await upsertRegistration({ shop, clientId, clientSecret });

  const appUrl = process.env.SHOPIFY_APP_URL || "";
  // Flux OAuth classique (necessaire pour une toute premiere installation -
  // /auth?shop=... ne marche que pour une app deja installee, puisqu'il
  // passe par l'echange de token qui suppose une session/un id_token deja
  // valides). redirect_uri doit matcher exactement /auth/callback (voir
  // shopify.app.bobw-point-relais.toml) pour que notre code prenne la main
  // au retour de Shopify.
  const scopes = (process.env.SCOPES || "read_orders,write_orders").trim();
  const redirectUri = `${appUrl}/auth/callback`;
  const installUrl =
    `https://${shop}/admin/oauth/authorize` +
    `?client_id=${encodeURIComponent(clientId)}` +
    `&scope=${encodeURIComponent(scopes)}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}`;

  return Response.json({
    success: true,
    installUrl,
    deployCommand: `npx shopify app deploy --client-id ${clientId} --config bobw-point-relais --no-input --allow-updates`,
  });
}
