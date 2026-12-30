/** Copies the workshop's GLB files to public/models, where the browser can load them by URL. */
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const target = new URL("../public/models/", import.meta.url);
mkdirSync(target, { recursive: true });
for (const [name, from] of [["drone-blender.glb", "../../assets/"], ["drone-web.glb", "../../assets/"]]) {
  const source = new URL(from + name, import.meta.url);
  if (existsSync(source)) {
    copyFileSync(source, new URL(name, target));
    console.log(`copied ${name}`);
  } else {
    rmSync(new URL(name, target), { force: true }); // never serve an outdated copy
    console.log(`not found: ${fileURLToPath(source)}`);
  }
}
