# Milgoma Home Store Stocktake

A household and pantry stocktake for one home. It is a plain static site: no build step, no server, no accounts.

Open `index.html` in a browser, or host the folder anywhere that serves static files.

- The inventory is saved in the browser's local storage. It is **not** shared between browsers or devices. Use Settings → Download backup / Import a file to move it.
- `js/starter-list.js`: the starting 154 items, used only the first time the site is opened in a browser, and the category each known item belongs to.
- `js/inventory.js`: name matching, counts, review dates, import and export.
- `js/app.js`: the page itself.
- `npm test` runs the rule checks (Node 22 or later, nothing to install).

The font is Atkinson Hyperlegible Next, under the licence in `fonts/LICENSE`.
