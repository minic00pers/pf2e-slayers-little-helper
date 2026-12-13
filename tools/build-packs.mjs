// Compiles the JSON sources in packs/_source/<pack> into Foundry LevelDB packs in packs/<pack>.
import { compilePack, extractPack } from "@foundryvtt/foundryvtt-cli";
import { readdirSync } from "node:fs";

const packs = readdirSync("packs/_source", { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const extract = process.argv.includes("--unpack");
for (const pack of packs) {
  if (extract) await extractPack(`packs/${pack}`, `packs/_source/${pack}`, { clean: true });
  else await compilePack(`packs/_source/${pack}`, `packs/${pack}`, { recursive: true });
  console.log(`${extract ? "Unpacked" : "Packed"} ${pack}`);
}
