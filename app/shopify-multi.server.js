// Authentification multi-tenant : chaque boutique a sa PROPRE app Shopify
// (client_id/secret), creee dans sa propre organisation Dev Dashboard (voir
// AppRegistration dans prisma/schema.prisma - decision du 2026-11-27, suite a
// la decouverte que la distribution custom ne peut pas traverser les
// organisations, meme avec IP allowlist).
//
// Principe : pour chaque requete, on determine D'ABORD quelle boutique/app
// est concernee, PUIS on construit/recupere l'instance shopifyApp() qui porte
// le bon secret, et on delegue la vraie verification a cette instance (jamais
// a nous-memes). On ne fait JAMAIS confiance a un identifiant lu avant
// verification cryptographique - on l'utilise uniquement pour savoir QUEL
// secret utiliser pour verifier.
import "@shopify/shopify-app-react-router/adapters/node";
import {
  ApiVersion,
  AppDistribution,
  DeliveryMethod,
  shopifyApp,
} from "@shopify/shopify-app-react-router/server";
import { LoginErrorType } from "@shopify/shopify-app-react-router/server";
import { PrismaSessionStorage } from "@shopify/shopify-app-session-storage-prisma";
import prisma from "./db.server";

const instanceCache = new Map(); // `${clientId}:${clientSecret}` -> instance shopifyApp()

function buildShopifyApp({ clientId, clientSecret }) {
  const shopify = shopifyApp({
    apiKey: clientId,
    apiSecretKey: clientSecret,
    apiVersion: ApiVersion.July26,
    scopes: process.env.SCOPES?.split(","),
    appUrl: process.env.SHOPIFY_APP_URL || "",
    authPathPrefix: "/auth",
    sessionStorage: new PrismaSessionStorage(prisma),
    distribution: AppDistribution.SingleMerchant,
    webhooks: {
      ORDERS_CREATE: {
        deliveryMethod: DeliveryMethod.Http,
        callbackUrl: "/webhooks/orders/create",
      },
      APP_UNINSTALLED: {
        deliveryMethod: DeliveryMethod.Http,
        callbackUrl: "/webhooks/app/uninstalled",
      },
      APP_SCOPES_UPDATE: {
        deliveryMethod: DeliveryMethod.Http,
        callbackUrl: "/webhooks/app/scopes_update",
      },
    },
    hooks: {
      afterAuth: async ({ session }) => {
        await shopify.registerWebhooks({ session });
      },
    },
    future: {
      expiringOfflineAccessTokens: false,
    },
  });
  return shopify;
}

function getInstance({ clientId, clientSecret }) {
  // Cle = clientId + clientSecret (pas clientId seul) : si une boutique est
  // reenregistree avec un secret corrige, il faut reconstruire l'instance au
  // lieu de reutiliser celle - perimee - batie avec l'ancien secret. Un
  // process Railway tourne en continu, donc sans ca, une correction en base
  // ne prend jamais effet tant que le service ne redemarre pas (bug constate
  // le 2026-12-02 sur sinik-store : secret corrige en base, mais l'app
  // continuait d'echouer car l'instance mise en cache gardait l'ancien).
  const cacheKey = `${clientId}:${clientSecret}`;
  let instance = instanceCache.get(cacheKey);
  if (!instance) {
    instance = buildShopifyApp({ clientId, clientSecret });
    instanceCache.set(cacheKey, instance);
  }
  return instance;
}

export async function getRegistrationByShop(shop) {
  return prisma.appRegistration.findUnique({ where: { shop } });
}

export async function getRegistrationByClientId(clientId) {
  return prisma.appRegistration.findUnique({ where: { clientId } });
}

export async function upsertRegistration({ shop, clientId, clientSecret }) {
  return prisma.appRegistration.upsert({
    where: { shop },
    create: { shop, clientId, clientSecret },
    update: { clientId, clientSecret },
  });
}

// Decode le payload d'un JWT SANS verifier sa signature. Usage strictement
// limite a lire le claim "aud" (= client_id de l'app, voir doc Shopify) pour
// savoir quel secret utiliser - la vraie verification cryptographique se
// fait ensuite via l'instance shopifyApp() correspondante. Ne jamais faire
// confiance au contenu retourne par cette fonction pour autre chose que du
// routage.
function decodeJwtPayloadUnsafe(token) {
  try {
    const payloadB64 = token.split(".")[1];
    const normalized = payloadB64.replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(normalized, "base64").toString("utf8");
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function getBearerToken(request) {
  const header = request.headers.get("Authorization");
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length);
}

const PREFLIGHT_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "7200",
};

function corsJsonError(status, error) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

// Rattrape les reponses jetees par le SDK Shopify qui n'ont pas de header
// CORS (401 token invalide, 410 "bot") : voir checkout-auth.server.js /
// customer-account-auth.server.js, dont cette fonction reprend exactement la
// logique, generalisee.
async function callExtensionAuth(instance, methodName, request) {
  try {
    return await instance.authenticate.public[methodName](request);
  } catch (error) {
    if (!(error instanceof Response) || error.headers.has("Access-Control-Allow-Origin")) {
      throw error;
    }
    if (error.status === 401) {
      throw corsJsonError(401, "invalid_session_token");
    }
    const headers = new Headers(error.headers);
    headers.set("Access-Control-Allow-Origin", "*");
    throw new Response(error.body, {
      status: error.status,
      statusText: error.statusText,
      headers,
    });
  }
}

async function authenticateExtension(request, methodName) {
  if (request.method === "OPTIONS") {
    throw new Response(null, { status: 204, headers: PREFLIGHT_HEADERS });
  }

  const token = getBearerToken(request);
  if (!token) {
    throw corsJsonError(401, "missing_session_token");
  }

  const payload = decodeJwtPayloadUnsafe(token);
  const clientId = payload?.aud;
  if (!clientId) {
    throw corsJsonError(401, "invalid_session_token");
  }

  const registration = await getRegistrationByClientId(clientId);
  if (!registration) {
    throw corsJsonError(401, "unknown_app");
  }

  const instance = getInstance(registration);
  return callExtensionAuth(instance, methodName, request);
}

// authenticate.public.checkout(request) multi-tenant : resout d'abord quelle
// boutique/app est concernee (via le claim "aud" du token, non verifie a ce
// stade), puis delegue la vraie verification a l'instance correspondante.
export function authenticateCheckout(request) {
  return authenticateExtension(request, "checkout");
}

export function authenticateCustomerAccount(request) {
  return authenticateExtension(request, "customerAccount");
}

function resolveShopFromRequest(request) {
  const url = new URL(request.url);
  const shopParam = url.searchParams.get("shop");
  if (shopParam) return shopParam;

  const idToken = url.searchParams.get("id_token");
  if (idToken) {
    const payload = decodeJwtPayloadUnsafe(idToken);
    if (payload?.dest) {
      return payload.dest.includes("://")
        ? new URL(payload.dest).hostname
        : payload.dest;
    }
  }
  return null;
}

export async function authenticateWebhook(request) {
  const shop = request.headers.get("X-Shopify-Shop-Domain");
  if (!shop) {
    throw new Response("Missing shop header", { status: 400 });
  }
  const registration = await getRegistrationByShop(shop);
  if (!registration) {
    // Boutique inconnue de nous : rien a faire, mais ne pas faire echouer le
    // webhook (Shopify reessaierait indefiniment).
    throw new Response();
  }
  const instance = getInstance(registration);
  return instance.authenticate.webhook(request);
}

export async function authenticateAdmin(request) {
  const shop = resolveShopFromRequest(request);
  if (!shop) {
    throw new Response("Missing shop", { status: 400 });
  }
  const registration = await getRegistrationByShop(shop);
  if (!registration) {
    throw new Response(`Unknown shop: ${shop}`, { status: 404 });
  }
  const instance = getInstance(registration);
  return instance.authenticate.admin(request);
}

// Page de login manuelle (/auth/login) : cas marginal dans notre flux reel
// (on arrive toujours via /auth?shop=X genere par notre outil d'onboarding,
// boutique deja enregistree) mais gardee fonctionnelle pour ne pas casser le
// template.
export async function login(request) {
  const url = new URL(request.url);
  let shop = url.searchParams.get("shop");
  if (!shop && request.method === "POST") {
    const formData = await request.clone().formData();
    shop = formData.get("shop");
  }
  if (!shop) {
    return { shop: LoginErrorType.MissingShop };
  }
  const registration = await getRegistrationByShop(shop);
  if (!registration) {
    return { shop: LoginErrorType.InvalidShop };
  }
  const instance = getInstance(registration);
  return instance.login(request);
}

// Equivalent generique de shopify.addDocumentResponseHeaders : ne depend pas
// d'une instance precise (ne fait que lire le shop dans l'URL et poser les
// headers CSP/Link standards pour une app embarquee), voir
// node_modules/@shopify/shopify-app-react-router/src/server/authenticate/helpers/add-response-headers.ts.
export function addDocumentResponseHeaders(request, headers) {
  const { searchParams } = new URL(request.url);
  const shop = searchParams.get("shop");
  if (shop) {
    headers.set(
      "Content-Security-Policy",
      `frame-ancestors https://${shop} https://admin.shopify.com https://*.spin.dev https://admin.myshopify.io https://admin.shop.dev;`,
    );
  } else {
    headers.set("Content-Security-Policy", `frame-ancestors 'none';`);
  }
}
