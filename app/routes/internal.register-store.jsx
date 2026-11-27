// Route interne (reseau prive Railway, jamais exposee publiquement en
// pratique - voir Railway private networking) appelee par l'outil
// d'onboarding (BOBW-AUTH) quand une nouvelle boutique recoit sa propre app
// "bobw-point-relais" (une app par boutique, creee dans sa propre
// organisation - voir shopify-multi.server.js pour le pourquoi).
//
// Fait le travail qu'on ne veut pas dupliquer ailleurs : enregistrer les
// identifiants en base, puis deployer notre config/extensions existantes sur
// cette app precise (meme repo, meme CLI, juste un --client-id different).
//
// Protection : un secret partage en header, en plus du reseau prive. Ce
// n'est volontairement pas authenticate.admin/webhook (ce n'est pas une
// requete Shopify) - c'est un appel interne entre nos deux projets.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { upsertRegistration } from "../shopify-multi.server";

const execFileAsync = promisify(execFile);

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

  try {
    await execFileAsync(
      "npx",
      [
        "-y",
        "@shopify/cli@4.9.4",
        "app",
        "deploy",
        "--client-id",
        clientId,
        "--config",
        "bobw-point-relais",
        "--no-input",
        "--allow-updates",
      ],
      {
        cwd: process.cwd(),
        timeout: 120_000,
        shell: true,
      },
    );
  } catch (err) {
    console.error("[internal/register-store] shopify app deploy failed", {
      shop,
      clientId,
      message: err?.message,
      stdout: err?.stdout,
      stderr: err?.stderr,
    });
    return Response.json(
      {
        error: "deploy_failed",
        details: err?.stderr || err?.message || "Erreur inconnue",
      },
      { status: 500 },
    );
  }

  const appUrl = process.env.SHOPIFY_APP_URL || "";
  return Response.json({
    success: true,
    installUrl: `${appUrl}/auth?shop=${encodeURIComponent(shop)}`,
  });
}
