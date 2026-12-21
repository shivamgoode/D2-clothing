export const apiHealthPath = "/api/health";
export const apiServiceName = "d2-store";

export async function isDevApiRunning(port) {
  let response;
  try {
    response = await fetch(`http://127.0.0.1:${port}${apiHealthPath}`, {
      redirect: "manual",
      signal: AbortSignal.timeout(2000),
    });
  } catch (error) {
    if (error.cause?.code === "ECONNREFUSED") return false;
    throw new Error(`Could not check port ${port} for the D2 API.`);
  }

  const health = await response.json().catch(() => null);
  if (health?.service !== apiServiceName) {
    throw new Error(`Port ${port} is in use by another service. Free it before starting the D2 API.`);
  }
  if (!response.ok || health.ok !== true) {
    throw new Error(`The D2 API on port ${port} is running, but its database health check failed.`);
  }
  return true;
}
