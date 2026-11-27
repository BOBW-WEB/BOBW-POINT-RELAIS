// Webhook GDPR obligatoire : envoyé ~48h après la désinstallation, demande
// la suppression de toutes les données liées à la boutique. La session a
// déjà normalement été supprimée par le webhook app/uninstalled ; on s'assure
// ici qu'il n'en reste aucune trace (idempotent si déjà fait). Supprime aussi
// les points retrait sauvegardés (table PickupPoint, contient nom/adresse/
// téléphone) et l'enregistrement d'app (table AppRegistration) - une
// réinstallation future repasserait par l'outil d'onboarding.
import { authenticateWebhook } from "../shopify-multi.server";
import db from "../db.server";

export const action = async ({ request }) => {
  const { shop, topic } = await authenticateWebhook(request);
  console.log(`Received ${topic} webhook for ${shop}`);
  await db.session.deleteMany({ where: { shop } });
  await db.pickupPoint.deleteMany({ where: { shop } });
  await db.appRegistration.deleteMany({ where: { shop } });
  return new Response();
};
