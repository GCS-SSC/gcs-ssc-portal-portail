# Official local assets

- Fonts: published @gcds-core/fonts 1.1.1 static assets, from https://registry.npmjs.org/@gcds-core/fonts/-/fonts-1.1.1.tgz. Original license files are retained by family. No package installation or vendor code execution was used to retrieve these files.
- The family CSS path placeholders are adapted to their local font files. Font binaries are unchanged.
- app/assets/css/gcds.css is official @gcds-core/components 1.7.0 global CSS with the published font faces inlined and font URLs pointed at this app’s /fonts/. Remaining component/token CSS is unchanged.
- Runtime custom elements come from this app’s pinned installed @gcds-core/components 1.7.0 package public registration exports. No Portal runtime import or asset URL is used.

- GCDS components MIT notice: GCDS-components-LICENSE.txt, copied from https://raw.githubusercontent.com/cds-snc/gcds-components/main/LICENSE.
