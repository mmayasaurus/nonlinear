declare module "*?raw" {
  const content: string;
  export default content;
}

declare namespace Cloudflare {
  interface Env {
    BOXES: DurableObjectNamespace<import("../src/boxes").Boxes>;
    MAC_DOOR: string;
    ASSETS: Fetcher;
  }
}
