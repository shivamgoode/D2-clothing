import axios from "axios";

const API_URL = import.meta.env.VITE_API_URL || "/api";
const adminClient = axios.create({ baseURL: API_URL, headers: { Accept: "application/json" }, timeout: 30000 });

export async function api(path, { token, body, ...requestOptions } = {}) {
  const data = typeof body === "string" ? JSON.parse(body) : body;
  const headers = { ...requestOptions.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (data && !(typeof FormData !== "undefined" && data instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  try {
    const response = await adminClient.request({ url: path, ...requestOptions, data, headers });
    return response.data;
  } catch (requestError) {
    const retryAfter = Number(requestError.response?.headers?.["retry-after"]);
    const rateLimitMessage = requestError.response?.status === 429
      ? `Too many sign-in attempts. Try again in ${Math.max(1, Math.ceil(retryAfter / 60))} minute(s).`
      : null;
    const message = requestError.response?.data?.error
      || rateLimitMessage
      || (requestError.code === "ERR_NETWORK"
        ? "D2 is temporarily unavailable. Please try again."
        : requestError.message || "The request could not be completed.");
    const error = new Error(message);
    error.status = requestError.response?.status;
    throw error;
  }
}
