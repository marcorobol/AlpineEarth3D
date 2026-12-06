import type { Plugin } from 'vite';

/**
 * Cloudflare Web Analytics (senza cookie) solo nelle build pubblicate: lo script è
 * aggiunto a ogni pagina HTML se al build è definito CF_WEB_ANALYTICS_TOKEN (workflow
 * GitHub Pages). Il token non è segreto: identifica il sito, finisce nell'HTML pubblico.
 */
export function webAnalytics(token = process.env.CF_WEB_ANALYTICS_TOKEN): Plugin {
  return {
    name: 'cf-web-analytics',
    apply: 'build',
    transformIndexHtml() {
      if (!token) return [];
      if (!/^[0-9a-f]{32}$/.test(token)) throw new Error('CF_WEB_ANALYTICS_TOKEN non valido');
      return [
        {
          tag: 'script',
          attrs: {
            defer: true,
            src: 'https://static.cloudflareinsights.com/beacon.min.js',
            'data-cf-beacon': JSON.stringify({ token }),
          },
          injectTo: 'body',
        },
      ];
    },
  };
}
