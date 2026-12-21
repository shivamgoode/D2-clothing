import { renderToString } from "react-dom/server";
import App from "./App.jsx";
export { getMetadata } from "./lib/seo.js";

export function renderStorefront(initial) {
  return renderToString(<App initial={initial} />);
}
