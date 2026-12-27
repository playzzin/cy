import { copyFile } from 'node:fs/promises';

// Deploy the same verified address list the browser uses, without the WebP assets.
await copyFile(
    new URL('../../src/pages/site/siteAerialCatalog.json', import.meta.url),
    new URL('../lib/siteAerialCatalog.json', import.meta.url)
);
