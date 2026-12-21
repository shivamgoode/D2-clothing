import axios from "axios";

const API_URL = import.meta.env.VITE_API_URL || "/api";
const storeClient = axios.create({ baseURL: API_URL, headers: { Accept: "application/json" }, timeout: 15000 });

export function setCustomerToken(token = "") {
  if (token) storeClient.defaults.headers.common.Authorization = `Bearer ${token}`;
  else delete storeClient.defaults.headers.common.Authorization;
}

export async function storeApi(path, options = {}) {
  const { body, ...requestOptions } = options;
  const data = typeof body === "string" ? JSON.parse(body) : body;

  try {
    const response = await storeClient.request({ url: path, ...requestOptions, data });
    if (!response.data || typeof response.data !== "object") {
      throw new Error("D2 is temporarily unavailable. Please try again.");
    }
    return response.data;
  } catch (requestError) {
    const message = requestError.response?.data?.error
      || (requestError.code === "ERR_NETWORK"
        ? "D2 is temporarily unavailable. Please try again."
        : requestError.message || "The store could not complete that request.");
    const error = new Error(message);
    error.status = requestError.response?.status;
    throw error;
  }
}

export const loadProducts = (options, signal) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options)) {
    if (value) params.set(key === "query" ? "search" : key, value === true ? "1" : value);
  }
  return storeApi(`/products?${params}`, { signal });
};
export const loadProduct = (id, signal) => storeApi(`/products/${encodeURIComponent(id)}`, { signal }).then(({ product }) => product);
export const loadStoreConfig = (signal) => storeApi("/store-config", { signal });
export const loadStory = (signal) => storeApi("/story", { signal }).then(({ story }) => story);
export const createStoreOrder = (order, key) => storeApi("/orders", { method: "POST", headers: { "Idempotency-Key": key }, body: order });
export const loadStripeOrderPayment = (orderId) => storeApi(`/account/orders/${encodeURIComponent(orderId)}/payment-status`).then((result) => result.order);
export const cancelStripeOrderPayment = (orderId) => storeApi(`/account/orders/${encodeURIComponent(orderId)}/payment-cancel`, { method: "POST" }).then((result) => result.order);
export const signupCustomer = (details) => storeApi("/account/signup", { method: "POST", body: JSON.stringify(details) });
export const loginCustomer = (credentials) => storeApi("/account/login", { method: "POST", body: JSON.stringify(credentials) });
export const loadCurrentCustomer = () => storeApi("/account/me").then((result) => result.customer);
export const loadCustomerOrders = () => storeApi("/account/orders").then((result) => result.orders);
export const requestOrderCancellation = (orderNumber, reason) => storeApi(`/account/orders/${encodeURIComponent(orderNumber)}/cancellation-request`, { method: "POST", body: JSON.stringify({ reason }) }).then((result) => result.cancellationRequest);
export const lookupOrder = (number) => storeApi("/orders/track", { method: "POST", body: JSON.stringify({ number }) }).then((result) => result.order);
