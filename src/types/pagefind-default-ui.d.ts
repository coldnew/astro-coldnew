// @pagefind/default-ui ships no types; astro-pagefind 1.x declared this module.
declare module '@pagefind/default-ui' {
  export class PagefindUI {
    constructor(options: Record<string, unknown>);
  }
}
