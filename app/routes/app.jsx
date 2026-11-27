import { Outlet, useLoaderData, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { authenticateAdmin, getRegistrationByShop } from "../shopify-multi.server";

export const loader = async ({ request }) => {
  const { session } = await authenticateAdmin(request);
  // L'apiKey cote client depend de QUELLE app est installee sur CETTE
  // boutique (chaque boutique a la sienne, voir shopify-multi.server.js) -
  // jamais une valeur globale fixe.
  const registration = await getRegistrationByShop(session.shop);
  return { apiKey: registration?.clientId || "" };
};

export default function App() {
  const { apiKey } = useLoaderData();

  return (
    <AppProvider embedded apiKey={apiKey}>
      <s-app-nav>
        <s-link href="/app">Home</s-link>
        <s-link href="/app/additional">Additional page</s-link>
      </s-app-nav>
      <Outlet />
    </AppProvider>
  );
}

// Shopify needs React Router to catch some thrown responses, so that their headers are included in the response.
export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
