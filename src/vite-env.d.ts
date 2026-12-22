/// <reference types="vite/client" />

declare module 'virtual:offline-report' {
  const script: { content: string; hash: string };
  export default script;
}

declare module 'virtual:offline-styles' {
  const styles: { content: string; hash: string };
  export default styles;
}
