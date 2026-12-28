declare module '*.yml' {
  const content: string;
  export default content;
}

/**
 * Build-time flag from `angular.json` (`define`): true only in the development configuration.
 * Unlike `isDevMode()`, which is a call the bundler cannot fold, this is a literal, so the
 * `/dev/ui` route and its component are removed from the production bundle instead of shipping
 * as an unreachable lazy chunk.
 */
declare const DEV_ROUTES: boolean;
