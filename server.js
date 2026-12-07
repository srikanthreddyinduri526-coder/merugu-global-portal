import { loadConfig, ownerConfigured } from './src/config.js';
import { createApp } from './src/app.js';

const config = loadConfig();
const app = createApp(config);

app.listen(config.port, () => {
  console.log(`Merugu Global portal on http://localhost:${config.port}`);
  if (!ownerConfigured(config)) console.warn('Owner dashboard is off: run `npm run owner:setup` and set the printed variables.');
  for (const p of ['hospital', 'matrimony']) {
    if (!config.products[p].consoleKey) console.warn(`${p}: ${p.toUpperCase()}_CONSOLE_KEY not set; the dashboard will not show this product.`);
  }
});
