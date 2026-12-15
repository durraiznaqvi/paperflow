'use strict';
const path = require('node:path');
const { createApp } = require('./app');
const { seedSampleDocs } = require('./db');

const port = Number(process.env.PORT) || 3000;
const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'app.db');
const app = createApp({ dbPath });
if (process.env.SEED_SAMPLE !== '0') seedSampleDocs(app.locals.db);
app.listen(port, () => console.log(`PAPERFLOW running on http://localhost:${port} (db: ${dbPath})`));
