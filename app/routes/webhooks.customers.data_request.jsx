// Webhook GDPR obligatoire : un client demande ses données à la boutique.
// Les seules données que nous gardons (table PickupPoint : nom/adresse/
// téléphone du point retrait/Domicile choisi) sont une copie de ce qui est
// déjà dans la commande Shopify elle-même (accessible nativement par le
// marchand) : rien à transmettre en plus, on accuse simplement réception.
import { authenticateWebhook } from "../shopify-multi.server";

export const action = async ({ request }) => {
  const { shop, topic } = await authenticateWebhook(request);
  console.log(`Received ${topic} webhook for ${shop}`);
  return new Response();
};
