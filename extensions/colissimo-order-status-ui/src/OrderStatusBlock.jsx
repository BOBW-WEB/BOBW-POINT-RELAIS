import '@shopify/ui-extensions/preact';
import {render} from "preact";
import {useState, useEffect} from "preact/hooks";

// URL publique de notre backend (voir shopify.server.js / .env SHOPIFY_APP_URL).
const APP_BACKEND_URL = "https://web-production-9de13.up.railway.app";

const DAY_KEYS = [
  "lundi",
  "mardi",
  "mercredi",
  "jeudi",
  "vendredi",
  "samedi",
  "dimanche",
];
const DAY_LABELS = [
  "Lundi",
  "Mardi",
  "Mercredi",
  "Jeudi",
  "Vendredi",
  "Samedi",
  "Dimanche",
];
const DAY_LABELS_SHORT = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];

// Colissimo renvoie les noms/adresses TOUT EN MAJUSCULES ; on adoucit pour
// l'affichage uniquement (meme logique que l'extension Checkout).
/** @param {string} value */
function toTitleCase(value) {
  if (!value) return value;
  return value.toLowerCase().replace(/(^|[\s-])\S/g, (m) => m.toUpperCase());
}

// Types Colissimo observes : "BPR" = bureau de poste, le reste (A2P, CDS...)
// couvre les commerces/casiers du reseau relais.
function pointCategory(type) {
  return type && String(type).toUpperCase().includes("BPR") ? "post" : "shop";
}

/** @param {string} value @returns {string[][]} */
function parseHourRanges(value) {
  if (!value) return [];
  return value
    .trim()
    .split(/\s+/)
    .map((range) => range.split("-"))
    .filter(
      /** @param {string[]} parts */
      (parts) =>
        parts.length === 2 && parts[0] && parts[1] && parts[0] !== parts[1],
    );
}

/** @param {string} value */
function formatDayHours(value) {
  const ranges = parseHourRanges(value);
  if (!ranges.length) return null;
  return ranges
    .map(([start, end]) => `${start.replace(":", "h")} – ${end.replace(":", "h")}`)
    .join(" · ");
}

/** @param {string} t */
function toMinutes(t) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

function pointStatus(hours) {
  if (!hours) return { open: false, text: "" };
  const now = new Date();
  const dayIndex = (now.getDay() + 6) % 7; // 0 = lundi
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const todayRanges = parseHourRanges(hours[DAY_KEYS[dayIndex]]);

  for (const [start, end] of todayRanges) {
    if (nowMin >= toMinutes(start) && nowMin < toMinutes(end)) {
      return { open: true, text: `Ouvert · ferme à ${end.replace(":", "h")}` };
    }
  }
  for (const [start] of todayRanges) {
    if (toMinutes(start) > nowMin) {
      return { open: false, text: `Fermé · ouvre à ${start.replace(":", "h")}` };
    }
  }
  for (let i = 1; i <= 7; i++) {
    const idx = (dayIndex + i) % 7;
    const ranges = parseHourRanges(hours[DAY_KEYS[idx]]);
    if (ranges.length) {
      const when = i === 1 ? "demain" : DAY_LABELS_SHORT[idx];
      return {
        open: false,
        text: `Fermé · ouvre ${when} à ${ranges[0][0].replace(":", "h")}`,
      };
    }
  }
  return { open: false, text: "Fermé" };
}

export default async () => {
  render(<Extension />, document.body);
};

/* eslint-disable react/prop-types */
function PointRetraitSummary({ point }) {
  const st = pointStatus(point.hours);
  const todayIndex = (new Date().getDay() + 6) % 7;
  const category = pointCategory(point.type);

  return (
    <s-section heading="Votre point retrait Colissimo">
      <s-stack gap="base">
        <s-stack gap="small">
          <s-stack direction="inline" gap="small" alignItems="center">
            <s-icon
              type={category === "post" ? "email" : "store"}
              size="small"
            ></s-icon>
            <s-text type="strong">{toTitleCase(point.name)}</s-text>
          </s-stack>
          <s-text color="subdued">
            {toTitleCase(point.address1)}
            {point.address2 ? `, ${toTitleCase(point.address2)}` : ""}, {point.zipCode}{" "}
            {point.city}
          </s-text>
          {point.phone ? <s-text color="subdued">{point.phone}</s-text> : null}
          {st.text ? (
            <s-text tone={st.open ? "success" : "neutral"}>{st.text}</s-text>
          ) : null}
        </s-stack>

        {point.hours ? (
          <s-details>
            <s-summary>Voir les horaires</s-summary>
            <s-stack
              gap="small-100"
              background="subdued"
              borderRadius="base"
              padding="base"
            >
              {DAY_KEYS.map((key, idx) => {
                const isToday = idx === todayIndex;
                const formatted = formatDayHours(point.hours?.[key]);
                return (
                  <s-stack
                    key={key}
                    direction="inline"
                    justifyContent="space-between"
                    gap="base"
                  >
                    <s-text type={isToday ? "strong" : "generic"}>
                      {DAY_LABELS[idx]}
                      {isToday ? " (aujourd’hui)" : ""}
                    </s-text>
                    <s-text
                      type={isToday ? "strong" : "generic"}
                      color={isToday ? "base" : "subdued"}
                    >
                      {formatted || "Fermé"}
                    </s-text>
                  </s-stack>
                );
              })}
            </s-stack>
          </s-details>
        ) : null}
      </s-stack>
    </s-section>
  );
}

function Extension() {
  // undefined = pas encore verifie, null = rien a afficher (Domicile ou
  // aucun point sauvegarde pour cette commande), objet = point a afficher.
  const [savedPoint, setSavedPoint] = useState(undefined);
  const order = shopify.order?.value;

  useEffect(() => {
    if (!order?.id) return;
    (async () => {
      try {
        const token = await shopify.sessionToken.get();
        const res = await fetch(`${APP_BACKEND_URL}/api/order-status-pickup-point`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ orderId: order.id }),
        });
        const data = await res.json();
        const point = data.pickupPoint;
        setSavedPoint(point && !point.isHome ? point : null);
      } catch {
        setSavedPoint(null);
      }
    })();
  }, [order?.id]);

  if (!savedPoint) return null;

  return <PointRetraitSummary point={savedPoint} />;
}
