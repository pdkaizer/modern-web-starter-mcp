# Fonts

`Inter-Bold-initials.ttf` draws the initials in the placeholder icons that `create_project` and
`/starter.zip` make (`favicon.ico` and `apple-touch-icon.png`, see `src/core/icons.ts`). The
renderer needs a font file because the hosted server's machines have no system fonts.

It is Inter Bold by Rasmus Andersson and the Inter Project Authors, from the `inter-ui` npm
package (4.1.1), cut down to Basic Latin, Latin-1 and Latin Extended-A and converted to TrueType:

```bash
pyftsubset Inter-Bold-subset.woff2 --unicodes="U+0020-007E,U+00A0-017F" \
  --layout-features='' --no-hinting --desubroutinize --flavor= \
  --output-file=Inter-Bold-initials.ttf
```

Licensed under the SIL Open Font License 1.1: see `OFL.txt`.
