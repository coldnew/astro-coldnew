import { cleanUrl } from '../../lib/clean-url';
import { LEGACY_VIDEO_ATTRIBUTES, youtubeVideo } from '../../lib/video-embed';
import type { VideoEmbedProps } from '../VideoEmbed';

export function readVideoEmbed(node: any): VideoEmbedProps | undefined {
  if (
    node.type !== 'mdxJsxFlowElement' ||
    !['iframe', 'VideoEmbed'].includes(node.name) ||
    node.children.length
  )
    return;
  const legacy = node.name === 'iframe';
  const props: Record<string, string> = {};
  for (const attribute of node.attributes) {
    if (
      attribute.type !== 'mdxJsxAttribute' ||
      !(legacy
        ? LEGACY_VIDEO_ATTRIBUTES.has(attribute.name)
        : ['url', 'title', 'caption'].includes(attribute.name))
    )
      return;
    if (
      legacy &&
      ['allowFullScreen', 'allowfullscreen'].includes(attribute.name) &&
      attribute.value === null
    )
      continue;
    if (typeof attribute.value !== 'string') return;
    props[attribute.name] = attribute.value;
  }
  const url = props[legacy ? 'src' : 'url'];
  if (
    typeof url !== 'string' ||
    (url && !youtubeVideo(url)) ||
    (legacy && !url)
  )
    return;
  return {
    url,
    title: props.title || 'YouTube 影片',
    caption: props.caption || '',
  };
}

export function writeVideoEmbed(props: VideoEmbedProps) {
  if (typeof props.url !== 'string' || (props.url && !youtubeVideo(props.url)))
    throw new Error('請使用有效的 YouTube 影片網址');
  const quote = (value: string) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/\r/g, '&#13;')
      .replace(/\n/g, '&#10;');
  return `<VideoEmbed url="${quote(cleanUrl(props.url))}" title="${quote(props.title || 'YouTube 影片')}"${props.caption ? ` caption="${quote(props.caption)}"` : ''} />`;
}
