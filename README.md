# snakefangame

## Tests

With Node.js 22 or later, install the test dependency and Chromium, then run:

```sh
npm ci
npx playwright install chromium
npm test
```

On Linux CI runners that also need Chromium's system dependencies, use
`npx playwright install --with-deps chromium` for the browser install step.
