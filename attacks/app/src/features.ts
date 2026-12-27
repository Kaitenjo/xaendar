import { withGuards, withHead, withPreloads } from '@xaendar/router';

/**
 * The features of the router, the same in the browser and on the server. The page `/head` writes what it is given
 * everywhere the head of a page takes a text.
 */
export const features = [
  withGuards(),
  withPreloads(),
  withHead(({ url, query }) => {
    const text = typeof query['t'] === 'string' ? query['t'] : undefined;
    return text === undefined ? undefined : {
      lang: text,
      links: [{ rel: 'canonical', href: url }, { rel: 'preload', href: text }],
      meta: [{ name: 'description', content: text }],
      jsonLd: [{ name: text }]
    };
  })
] as const;
