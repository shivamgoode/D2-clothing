import { execFileSync } from "node:child_process";

// Render services rooted in server/ can use Yarn as their build command.
if (process.env.RENDER === "true" && process.env.npm_config_user_agent?.startsWith("yarn/")) {
  const options = {
    cwd: new URL("../../", import.meta.url),
    env: { ...process.env, VITE_API_URL: process.env.VITE_API_URL || "/api" },
    stdio: "inherit",
  };
  execFileSync("npm", ["run", "install:web"], options);
  execFileSync("npm", ["run", "build:all"], options);
}
