import { Node, mergeAttributes } from '@tiptap/core';
import {
  INTERACTIVE_DEFAULT_HEIGHT,
  INTERACTIVE_FALLBACK_CLASS,
  INTERACTIVE_FALLBACK_LABEL,
  clampInteractiveHeight,
  interactiveAbsoluteUrl,
  normalizeInteractiveUrl,
} from '@shared/interactiveEmbed';

export interface InteractiveEmbedOptions {
  HTMLAttributes: Record<string, any>;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    interactiveEmbed: {
      setInteractiveEmbed: (options: { url: string; height?: number; title?: string }) => ReturnType;
    };
  }
}

/**
 * كتلة «محتوى تفاعلي»: تضمّن صفحة من sabq.org/interactive/ داخل المتن (على غرار
 * VideoEmbed). تُحفظ هكذا:
 *
 *   <div data-interactive-embed data-url="/interactive/x" data-height="1800">
 *     <iframe src="/interactive/x" ...></iframe>
 *     <a class="interactive-embed-fallback" href="https://sabq.org/interactive/x">استعرض المحتوى التفاعلي</a>
 *   </div>
 *
 * الرابط البديل يخفيه الويب، ويظهر للزواحف (المعقّم على الخادم يحذف iframe)
 * ولتطبيقي iOS/Android اللذين لا يعرضان iframe خارج كتلة الفيديو.
 */
export const InteractiveEmbed = Node.create<InteractiveEmbedOptions>({
  name: 'interactiveEmbed',

  group: 'block',

  atom: true,

  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      url: { default: null },
      height: { default: INTERACTIVE_DEFAULT_HEIGHT },
      title: { default: null },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-interactive-embed]',
        getAttrs: (dom) => {
          if (typeof dom === 'string') return {};
          const element = dom as HTMLElement;
          const url = normalizeInteractiveUrl(element.getAttribute('data-url'));
          if (!url) return false;
          return {
            url,
            height: clampInteractiveHeight(element.getAttribute('data-height')),
            title: element.querySelector('iframe')?.getAttribute('title') || null,
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const url = normalizeInteractiveUrl(HTMLAttributes.url);
    const absolute = interactiveAbsoluteUrl(HTMLAttributes.url);
    if (!url || !absolute) {
      return ['div', { class: 'my-4 p-4 border rounded-md text-muted-foreground' }, 'رابط المحتوى التفاعلي غير مقبول'];
    }
    const height = clampInteractiveHeight(HTMLAttributes.height);
    const title = typeof HTMLAttributes.title === 'string' && HTMLAttributes.title.trim()
      ? HTMLAttributes.title.trim()
      : 'محتوى تفاعلي من سبق';

    return [
      'div',
      mergeAttributes(this.options.HTMLAttributes, {
        'data-interactive-embed': '',
        'data-url': url,
        'data-height': String(height),
        class: 'interactive-embed-wrapper my-4',
      }),
      [
        'iframe',
        {
          src: url,
          title,
          width: '100%',
          height: String(height),
          loading: 'lazy',
          frameborder: '0',
          style: `width: 100%; height: ${height}px; border: 0; display: block;`,
        },
      ],
      [
        'a',
        {
          class: INTERACTIVE_FALLBACK_CLASS,
          href: absolute,
          target: '_blank',
          rel: 'noopener',
        },
        INTERACTIVE_FALLBACK_LABEL,
      ],
    ];
  },

  addCommands() {
    return {
      setInteractiveEmbed:
        (options) =>
        ({ commands }) => {
          const url = normalizeInteractiveUrl(options.url);
          if (!url) return false;
          return commands.insertContent({
            type: this.name,
            attrs: {
              url,
              height: clampInteractiveHeight(options.height),
              title: options.title || null,
            },
          });
        },
    };
  },
});
