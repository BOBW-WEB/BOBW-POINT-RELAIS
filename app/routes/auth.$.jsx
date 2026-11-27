import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticateAdmin } from "../shopify-multi.server";

export const loader = async ({ request }) => {
  await authenticateAdmin(request);

  return null;
};

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
