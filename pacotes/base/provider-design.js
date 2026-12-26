import { marcaDoProvedor } from "./identidades.js";

// A connector keeps its silhouette when a session changes models. These are
// enamel and trim colours for physical parts, independent of status lights.
const designs = new Map();
function finish(key, accent, secondary, shape) {
  designs.set(key, Object.freeze({ key, accent, secondary, shape }));
}
finish("openai",      0x50ebc0, 0xe0fff6, "stack");
finish("claude",      0xff8656, 0xffddad, "turbine");
finish("antigravity", 0x65ceff, 0xac83ff, "orb");
finish("cursor",      0xf0f1e9, 0x8da5be, "prism");
finish("opencode",    0xc9c2fd, 0xfaf8ff, "relay");
finish("copilot",     0xbda1ff, 0x7cebff, "optic");
finish("gemini",      0x73a9ff, 0xff99c1, "coil");
finish("anthropic",   0xffd8b7, 0xd48169, "array");
finish("kiro",        0xdc99ff, 0x7d83fb, "orb");
finish("grok",        0xe1edf8, 0x6bb6ff, "coil");
finish("pi",          0x60e2be, 0xf2cc82, "relay");
finish("muse",        0xf883ad, 0xffd76b, "optic");
finish("deepseek",    0x588eff, 0x9be8ff, "turbine");
finish("fx",          0xffaa63, 0xffec98, "prism");
finish("hermes",      0xf3c461, 0x77e9c5, "array");
finish("google",      0x71c6ff, 0xffbc4a, "prism");
finish("azure",       0x67caff, 0xacfbfe, "stack");
finish("vertex",      0x81ddfd, 0x8c9dff, "relay");
finish("openrouter",  0x92baff, 0xc9fffa, "array");
finish("generic",     0x90afc8, 0xcdd8e2, "stack");

// Session indexes can have opaque IDs and product names without a local
// glyph. Never guess a brand from a model, a substring or a custom alias.
const products = new Map([
  ["google", "google"], ["azure", "azure"], ["openrouter", "openrouter"],
  ["google-vertex", "vertex"], ["vertex ai", "vertex"],
]);
const product = (value) => products.get(String(value ?? "").trim().toLowerCase());
export function providerDesign(provider) {
  const key = marcaDoProvedor(provider) ??
    (provider?.origem ? product(provider.origem) : product(provider?.id) ?? product(provider?.nome));
  return designs.get(key) ?? designs.get("generic");
}
