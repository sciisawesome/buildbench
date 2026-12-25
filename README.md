# BuildBench

BuildBench is a workbench for assembling a car and driving it.

The first kit is **No. 1 · How to Build a Car** (`car-01`). Pick the part that fits, ten times, and the finished car drives off onto its own road. Steer with `W` `A` `S` `D`, the arrow keys, or the controls on screen. Stay on the road: past the edge it's a long way down.

[FEATURE_MAP.md](FEATURE_MAP.md) lists what the site does and where the code for it is.

## Local development

```bash
npm install
npm run dev
```

Other commands:

```bash
npm run build
npm run typecheck
npm run verify:kits
npm run check:palette
```

These open the built site in a browser, so start it first. Set `CHROME_PATH` to use an installed Chrome instead of Playwright's.

```bash
npm run build && npx vite preview --port 4173 &
npm test
npm run qa:v3
npm run measure:drive
npm run share-card   # redraws public/og-buildbench-car.png from the car
```

`npm run build` writes a static site to `dist/`, served at `/`.

## Attribution

The rack-and-pinion steering on this kit follows Henry T. Brown's public-domain *507 Mechanical Movements* (1868), movement 113.

## Links

- [nightlab.dev](https://nightlab.dev)
- [@multipotatohead](https://x.com/multipotatohead)

## License

MIT. See [LICENSE](LICENSE).
