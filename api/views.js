const modes = ["isometric", "explore", "platform", "flight"];
const packs = ["studio", "orbital"];

export function checkOptions(options, allowed) {
  if (!options || typeof options !== "object" || ![Object.prototype, null].includes(Object.getPrototypeOf(options)) ||
      Reflect.ownKeys(options).some((key) => !allowed.includes(key))) {
    throw new TypeError(`Expected options from ${allowed.join(", ")}`);
  }
}

export function selection(options, defaults) {
  const { mode = defaults.mode, pack = defaults.pack } = options;
  if (!modes.includes(mode)) throw new TypeError(`Expected mode from ${modes.join(", ")}`);
  if (!packs.includes(pack)) throw new TypeError(`Expected pack from ${packs.join(", ")}`);
  return { mode, pack };
}
