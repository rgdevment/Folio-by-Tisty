import { existsSync, readdirSync, readFileSync } from "node:fs";
import { CONTRACTS } from "@tisty/contracts";
import { defineConfig, type Plugin } from "vite";
import { fontFaces, fontLicenses } from "./scripts/own-fonts";
import { withoutTasks } from "./scripts/read-contract";
import { HOME_FILES, POLICIES, policyPage, sitemap } from "./scripts/site-pages";
import { type DesignsValues, designStyles, type StyleValues, styleTokens } from "./scripts/style-tokens";

const TOKENS = "virtual:tisty-tokens.css";
const RESOLVED_TOKENS = `\0${TOKENS}`;

const SHEET = /\/sheet\.css(?:\?(?!url|raw)|$)/;

const valuesOf = <T>(name: "style" | "designs"): T => (CONTRACTS[name] as { values: T }).values;

// The colors come from the contract when building, so they change with it and no copy of them is kept here.
const tokens = (): Plugin => ({
  name: "tisty-tokens",
  resolveId: (id) => (id === TOKENS ? RESOLVED_TOKENS : null),
  load(id) {
    if (id !== RESOLVED_TOKENS) return null;
    return styleTokens(valuesOf<StyleValues>("style")) + fontFaces(valuesOf<DesignsValues>("designs").own.fonts);
  },
});

const designs = (): Plugin => ({
  name: "tisty-designs",
  enforce: "pre",
  transform(code, id) {
    if (!SHEET.test(id)) return null;
    return `${code}${designStyles(valuesOf<DesignsValues>("designs"), valuesOf<StyleValues>("style"))}`;
  },
});

const CHECK = /@tisty\/contracts\/check\.js$/;

const readContract = (): Plugin => ({
  name: "folio-read-contract",
  enforce: "pre",
  transform: (code, id) => (CHECK.test(id) ? withoutTasks(code) : null),
});

const PRELOADER = "vite/preload-helper";

// Vite's own only asks ahead for what the same import asks for, and its code weighs on every link.
const plainImports = (): Plugin => ({
  name: "folio-plain-imports",
  enforce: "pre",
  transform: (_, id) => (id.includes(PRELOADER) ? "export const __vitePreload = (load) => load();" : null),
});

const dompurifyFile = (name: string): string => readFileSync(`node_modules/dompurify/${name}`, "utf8");
const contractFile = (name: string): string => readFileSync(`node_modules/@tisty/contracts/${name}`, "utf8");

// Folio, DOMPurify and the contract travel minified in what every reader downloads, and their licenses ask for their notices to go with them.
const licenses = (): Plugin => ({
  name: "folio-licenses",
  generateBundle() {
    const { version } = JSON.parse(dompurifyFile("package.json")) as { version: string };
    const contract = JSON.parse(contractFile("package.json")) as { version: string };
    this.emitFile({
      type: "asset",
      fileName: "licenses.txt",
      source: `Folio by Tisty, Copyright 2026 Mario Hidalgo G. (rgdevment)\nUnder FSL-1.1-ALv2: https://github.com/rgment-dev/Folio-by-Tisty/blob/main/LICENSE\n\nDOMPurify ${version}, (c) Cure53 and other contributors\nUnder Apache-2.0 or MPL-2.0, at your choice.\nSource: https://github.com/cure53/DOMPurify\n\n${dompurifyFile("LICENSE")}\n${dompurifyFile("LICENSE-MPL")}\n\n@tisty/contracts ${contract.version}, (c) Mario Hidalgo G. (rgdevment)\nUnder AGPL-3.0-only, with the additional permission that lets Folio include it.\nSource: https://github.com/rgment-dev/Tisty\n\n${contractFile("ADDITIONAL-PERMISSION.md")}\n${contractFile("LICENSE")}\n\nThe fonts a design of its own may wear, under the SIL Open Font License 1.1\n\n${fontLicenses(valuesOf<DesignsValues>("designs").own.fonts)}`,
    });
  },
});

// A checkout of the domains branch, made only by deploy.yml; without one the page carries no shard.
const SHARDS = process.env.FOLIO_DOMAINS;

const shardNames = (): string[] =>
  SHARDS && existsSync(SHARDS) ? readdirSync(SHARDS).filter((one) => /^[0-9a-f]{2}\.json$/.test(one)) : [];

const domains = (): Plugin => ({
  name: "folio-domains",
  generateBundle() {
    for (const name of shardNames()) {
      this.emitFile({ type: "asset", fileName: `domains/${name}`, source: readFileSync(`${SHARDS}/${name}`, "utf8") });
    }
  },
});

// Rendered from docs/ at every build, so the site cannot say other words than the policies in the repository.
const sitePages = (): Plugin => ({
  name: "folio-site-pages",
  generateBundle() {
    for (const policy of POLICIES) {
      this.emitFile({
        type: "asset",
        fileName: `${policy.path.slice(1)}index.html`,
        source: policyPage(
          policy,
          readFileSync(`docs/${policy.source}`, "utf8"),
          readFileSync(HOME_FILES[policy.language], "utf8"),
        ),
      });
    }
    this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap() });
  },
});

export default defineConfig({
  root: "src/page",
  plugins: [tokens(), designs(), plainImports(), readContract(), licenses(), domains(), sitePages()],
  define: { __FOLIO_SHARDS__: JSON.stringify(shardNames().map((name) => name.slice(0, 2))) },
  build: {
    outDir: "../../dist/page",
    emptyOutDir: true,
    target: "es2022",
    modulePreload: { polyfill: false },
  },
});
