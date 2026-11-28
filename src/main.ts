import { mount } from "svelte";
import "./styles/tokens.css";
import App from "./App.svelte";

const app = mount(App, { target: document.getElementById("app")! });

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
    /* offline support is a bonus; the app works without it */
  });
}

export default app;
