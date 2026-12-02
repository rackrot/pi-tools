#!/usr/bin/env node
// Node refuses to strip types for files under node_modules, so load the TS CLI through jiti.
import { createJiti } from "jiti";

await createJiti(import.meta.url).import("../src/cli.ts");
