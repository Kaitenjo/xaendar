git clone https://github.com/Kaitenjo/xaendar.git
cd xaendar
npm ci --ignore-scripts
npm run build:schematics
npm run build:projects
(cd attacks && npm ci --ignore-scripts && npx playwright install chromium)
npm run test:attacks
