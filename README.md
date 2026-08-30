# Flopram

This repository contains the Flopram server and client applications.

Logo and icons
- Place your main logo at `client/public/logo.png`.
- To generate multiple icon sizes, run the generator from the `client` folder:

```bash
cd client
npm install
npm run generate-icons
```

This will produce files like `logo-48.png`, `logo-192.png`, `logo-512.png`, and `apple-touch-icon.png` in `client/public/` and the PWA manifest already references them.

CI
- A GitHub Actions workflow is included to generate icons during the client build so the hosted app always has appropriately sized icons.
