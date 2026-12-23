import { config, refreshSkeleton } from "./fonts.ts";

for (const f of config) if (f.skeleton) console.log(`${f.name}: ${refreshSkeleton(f, true)}`);
