/** The layout's replaceable parts (#361) and their files in src/parts/. */
export declare const PARTS: {
    header: string;
    sidebar: string;
    contents: string;
    pageFooter: string;
    footer: string;
    tabBar: string;
    localNav: string;
    megaMenu: string;
};
/**
 * A part's file, by its name: only the parts' own names (#2037), not ones every object has (toString, constructor).
 * @param {string} key
 * @returns {string | undefined}
 */
export declare const partFile: (key: string) => string | undefined;
/**
 * A part's text as the site's own file: its relative imports point at the package (they'd resolve nowhere from the
 * site), and its first line stamps the version and the part's text, so themeDocs() notices when the theme's part changes.
 * @param {string} key the part's name in `components` (header, sidebar, contents, pageFooter, footer, tabBar, localNav, megaMenu)
 * @returns {string}
 */
export declare function ejected(key: string): string;
/**
 * Writes a part's copy into the site (`src/theme/<file>` unless `to` says where) and returns its path, relative to
 * the site. An existing file is left as it is.
 * @param {string} key
 * @param {string} root the site's folder
 * @param {string} [to]
 */
export declare function eject(key: string, root: string, to?: string): string;
/**
 * The site's copied parts whose theme part changed since they were copied, as warnings: by the hash of the part's
 * text, so a release that leaves the part alone says nothing.
 * @param {Map<string, string>} overrides the site's file for each part's file (as themeDocs() resolves them)
 * @param {string} root
 * @returns {string[]}
 */
export declare function staleCopies(overrides: Map<string, string>, root: string): string[];
/**
 * Marks a copied part as up to date with the installed theme, once you've compared it with the theme's part: its
 * first line gets the current version and the part's current text. Returns the part's file name.
 * `revision` is the one you compared with, as the build's warning names it (#1872 review): if the installed part is
 * another by now, nothing is marked.
 * @param {string} file the copy
 * @param {string} revision
 */
export declare function restamp(file: string, revision: string): string;
