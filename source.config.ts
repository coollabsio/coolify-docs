import { defineConfig, defineDocs } from 'fumadocs-mdx/config';
import { llmsMarkdownOptions } from './src/lib/docs/llms-markdown';

export const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    // In dev, compile a page only when it is opened. Compiling all pages at once uses about 2 GB of memory.
    async: process.env.NODE_ENV !== 'production',
    postprocess: {
      includeProcessedMarkdown: llmsMarkdownOptions,
    },
  },
});

export default defineConfig();
