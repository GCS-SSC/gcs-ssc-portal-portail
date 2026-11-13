# Portal logos

The red GCDS-palette logo is the user-selected official logo. The original blue artwork is retained as the blue variant. Both use the larger-opening O inside the final C and have transparent backgrounds.

| Version | Artwork source | App-owned public asset |
| --- | --- | --- |
| Official red | [Red SVG](13-circle-portal-red.svg) | [Default logo and favicon](../../../portal/public/images/gcs-ssc-portal-logo.svg) |
| Blue variant | [Blue SVG](12-circle-portal-open.svg) | [Blue logo](../../../portal/public/images/gcs-ssc-portal-logo-blue.svg) |

The public assets are exact byte copies of their artwork sources. The existing favicon href selects the official red logo. Government of Canada page branding is owned separately; see [UI conventions](../../ui-conventions.md).

## Construction

The blue variant preserves every original GCS–SSC SVG path, colour, position, and dimension, with one added O: centre `(1734, 856)`, radius `134`, stroke width `96`, colour `#178bea`.

The official red artwork preserves all geometry and uses the [official GCDS red colour tokens](https://design-system.canada.ca/en/foundations/colour/). Minor traced edge shades map to the nearest original main colour before recolouring.

| Shape | GCDS token | Hex |
| --- | --- | --- |
| Dark lower sweep and upper lettering | `red-650` | `#9c1628` |
| Upper outer sweep | `red-500` | `#df2039` |
| Small C and inner curve | `red-350` | `#e96375` |
| Added O | `red-400` | `#e64d61` |

Other design drafts, comparison scripts, and logo-judging artifacts were removed at the user's request. Geometry and transparency were checked unchanged between variants.
