// Meme rattrapage CORS que checkout-auth.server.js, pour les requetes venant
// de l'extension Customer Account (page de statut de la commande,
// authenticate.public.customerAccount) : partage le meme mecanisme interne
// que authenticate.public.checkout (authenticateExtensionFactory cote
// @shopify/shopify-app-react-router), donc les memes cas limites (401 sans
// header CORS, 410 bot) s'appliquent.

import { authenticate } from "./shopify.server";

export async function authenticateCustomerAccount(request) {
  try {
    return await authenticate.public.customerAccount(request);
  } catch (error) {
    if (!(error instanceof Response) || error.headers.has("Access-Control-Allow-Origin")) {
      throw error;
    }
    if (error.status === 401) {
      throw new Response(JSON.stringify({ error: "invalid_session_token" }), {
        status: 401,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      });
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
