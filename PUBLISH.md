# Publishing the TickTape JS SDK

Everything is ready to ship; only the steps that need YOUR accounts remain.
Name availability was checked on 2026-07-15: both `ticktape` and
`ticktape-sdk` were free on npm - `package.json` uses `ticktape`. Re-check
right before publishing (`npm view ticktape`; E404 = still free).

## 1. Create the public GitHub repo

```bash
# from a clean copy of venture/sdk/js/ (do NOT publish the trading-bot repo)
mkdir ~/ticktape-js && cp -R venture/sdk/js/ ~/ticktape-js/ && cd ~/ticktape-js
git init && git add -A && git commit -m "ticktape 0.1.0"
gh repo create ticktape-js --public --source=. --push
```

## 2. Update the repository field

In `package.json`, replace the placeholder:

```json
"repository": { "type": "git", "url": "git+https://github.com/<your-user>/ticktape-js.git" }
```

Commit and push. (Also delete `PUBLISH.md` from the public copy if you
don't want these notes published - it is harmless either way.)

## 3. Run the smoke test

```bash
node --test test/smoke.mjs
# hits only free endpoints: sandbox responses + one expected 402 challenge
```

## 4. Publish to npm

```bash
npm login                       # your npm account
npm publish --access public
```

Optional but recommended - provenance attestation (requires publishing from
GitHub Actions with `id-token: write`, or use a granular token locally):

```bash
npm publish --access public --provenance
```

If `ticktape` got taken between the check and your publish, rename to
`ticktape-sdk` in `package.json` (also checked free) and publish that.

## 5. After publishing

- Verify the page: https://www.npmjs.com/package/ticktape
- `npm install ticktape` in a scratch dir and run the sandbox example from README
- Add the npm badge/link to ticktape.cc (llms.txt "SDK" section + landing page)
