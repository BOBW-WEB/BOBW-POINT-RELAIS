// Appel partage a l'API REST Colissimo (findRDVPointRetraitAcheminement),
// utilise a la fois par la recherche cote extension (api.pickup-points.jsx)
// et par l'ecriture automatique a la creation de commande
// (webhooks.orders.create.jsx).

const COLISSIMO_REST_URL =
  "https://ws.colissimo.fr/pointretrait-ws-cxf/rest/v2/pointretrait/findRDVPointRetraitAcheminement";

// Codes d'erreur documentes par Colissimo pour cet endpoint.
export const COLISSIMO_ERROR_MESSAGES = {
  300: "Aucun point relais trouvé à proximité de cette adresse.",
  301: "Aucun point relais trouvé à proximité de cette adresse.",
  201: "Identifiants Colissimo invalides.",
  202: "Identifiants Colissimo invalides.",
  1000: "Le service Colissimo est momentanément indisponible.",
  // Constate en direct le 2026-12-09 pour CH/GB/FI/NO : le compte Colissimo
  // n'est pas (encore) contractuellement éligible à "Colissimo Europe" pour
  // ce pays, indépendamment d'optionInter ou du format du code postal.
  146: "La livraison en point retrait n'est pas encore disponible pour ce pays.",
};

// Colissimo rejette le code postal au moindre espace ou tiret ("Code postal
// incorrect format non respecté", errorCode 144) : constate en direct le
// 2026-12-09 sur NL ("1012 JS"), PT ("1100-048"), PL ("00-001") et IE
// ("D02 AF30"), des formats pourtant valides dans leur pays d'origine et
// stockes tels quels par Shopify. On ne peut pas se permettre de perdre ces
// pays a cause d'un espace.
function sanitizeZipCode(zipCode) {
  return String(zipCode || "").replace(/[\s-]/g, "");
}

export function formatShippingDate(daysFromNow = 3) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

// Retourne { points } en cas de succes, ou { error, errorCode, errorMessage }
// en cas d'echec reseau ou d'erreur Colissimo.
export async function findColissimoPoints({
  address,
  zipCode,
  city,
  countryCode,
  weight,
  requestId,
  shop,
}) {
  const accountNumber = process.env.COLISSIMO_ACCOUNT_NUMBER;
  const password = process.env.COLISSIMO_PASSWORD;

  if (!accountNumber || !password) {
    console.error("[colissimo] identifiants manquants (COLISSIMO_ACCOUNT_NUMBER/PASSWORD)", {
      shop,
    });
    return { error: "colissimo_credentials_missing" };
  }

  const resolvedCountryCode = countryCode || "FR";

  const payload = {
    accountNumber,
    password,
    address: address || "",
    zipCode: sanitizeZipCode(zipCode),
    city,
    countryCode: resolvedCountryCode,
    weight: String(weight || 1000),
    shippingDate: formatShippingDate(),
    filterRelay: "1",
    // Colissimo rejette toute recherche hors France (erreur 203 "Option
    // international non compatible avec le pays") tant qu'optionInter reste a
    // "0" : ce flag active le reseau international. Teste en direct le
    // 2026-12-09 : fonctionne pour la Belgique (points retournes), mais pas
    // pour la Suisse (erreur 146 "Pays n'est pas eligible a Colissimo
    // Europe" - l'eligibilite CH depend du contrat du compte Colissimo, pas
    // de ce flag). "1" ne change rien aux resultats pour la France, verifie
    // sur le meme test.
    optionInter: resolvedCountryCode === "FR" ? "0" : "1",
    requestId: requestId || `req-${Date.now()}`,
    lang: "FR",
  };

  let colissimoResponse;
  try {
    const res = await fetch(COLISSIMO_REST_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    colissimoResponse = await res.json();
  } catch (err) {
    console.error("[colissimo] findRDVPointRetraitAcheminement unreachable", {
      shop,
      zipCode,
      city,
      message: err?.message,
    });
    return { error: "colissimo_unreachable" };
  }

  if (colissimoResponse.errorCode !== 0) {
    console.error("[colissimo] findRDVPointRetraitAcheminement error", {
      shop,
      zipCode,
      city,
      errorCode: colissimoResponse.errorCode,
      errorMessage: colissimoResponse.errorMessage,
    });
    return {
      error: "colissimo_error",
      errorCode: colissimoResponse.errorCode,
      errorMessage:
        COLISSIMO_ERROR_MESSAGES[colissimoResponse.errorCode] ||
        colissimoResponse.errorMessage ||
        "Erreur Colissimo inconnue.",
    };
  }

  const points = (colissimoResponse.listePointRetraitAcheminement || [])
    .filter((p) => !p.congesTotal)
    .map((p) => ({
      id: p.identifiant,
      type: p.typeDePoint,
      name: p.nom,
      address1: p.adresse1,
      zipCode: p.codePostal,
      city: p.localite,
      distanceMeters: p.distanceEnMetre,
      phone: "",
      lat: p.coordGeolocalisationLatitude,
      lon: p.coordGeolocalisationLongitude,
      hours: {
        lundi: p.horairesOuvertureLundi || "",
        mardi: p.horairesOuvertureMardi || "",
        mercredi: p.horairesOuvertureMercredi || "",
        jeudi: p.horairesOuvertureJeudi || "",
        vendredi: p.horairesOuvertureVendredi || "",
        samedi: p.horairesOuvertureSamedi || "",
        dimanche: p.horairesOuvertureDimanche || "",
      },
    }));

  return { points };
}
