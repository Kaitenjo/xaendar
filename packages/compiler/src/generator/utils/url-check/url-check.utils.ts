import { holdsUrlList, holdsUrls, isResourceUrlAttribute, showsUrl } from '@xaendar/internals';
import type { InterpolationNode } from '../../../parser/types/nodes/interpolation-node.type';
import type { AttributeUrlCheck } from '../../types/attribute-url-check.type';

/**
 * The function of core making each check: `_checkUrl` makes any, the others only theirs, so that the applications
 * binding single URLs, nearly every one, link neither the reader of the lists nor the check of the origins.
 */
const URL_CHECKS: Readonly<Record<AttributeUrlCheck, string>> = {
  link: '_checkLinkUrl',
  media: '_checkMediaUrl',
  list: '_checkUrl',
  resource: '_checkUrl'
};

/**
 * Tells what the runtime checks in the value an expression binds to an attribute, written into the attribute (not an
 * input): an attribute holding URLs (`href`, `src`, `srcset`, `ping`…, see `holdsUrls`) the URLs running code, one loading
 * a resource into the page (the `src` of an `<iframe>`…, see `isResourceUrlAttribute`) the origin of the resource too.
 * It depends on the attribute alone: the runtime applies the `security` of the project using the component, so that a
 * component compiled in a library carries no configuration of its own. A text an extension checked while building is
 * written as the one of the template (see `InterpolationNode.checkedUrl`).
 *
 * @param tagName - The tag name of the element, as written.
 * @param name - The name of the attribute.
 * @param value - The value bound to it.
 * @returns What the runtime checks, `undefined` when the attribute holds no URL, or one already checked.
 */
export function getUrlCheck(tagName: string, name: string, { checkedUrl }: Pick<InterpolationNode, 'checkedUrl'>): AttributeUrlCheck | undefined {
  if (checkedUrl) {
    return undefined;
  }

  const lowerCase = name.toLowerCase();
  const lowerCaseTag = tagName.toLowerCase();
  if (isResourceUrlAttribute(lowerCaseTag, lowerCase)) {
    return 'resource';
  }

  if (holdsUrlList(lowerCase)) {
    return 'list';
  }

  if (showsUrl(lowerCaseTag, lowerCase)) {
    return 'media';
  }

  return holdsUrls(lowerCase) ? 'link' : undefined;
}

/**
 * Appends to the members of the descriptor of an attribute what the runtime checks in the URLs bound to it (see
 * `RenderElementAttribute.url` and `RenderElementAttribute.resource` of core): `url: _checkLinkUrl`, the function
 * checking them (see {@link URL_CHECKS}), plus `resource: true` for an attribute loading a resource.
 *
 * N.B. Deliberate, for the size of the bundles: the function, never a flag, so that the checks are linked only into the
 * applications whose templates bind a URL.
 *
 * @param members - The members of the descriptor, filled.
 * @param check - What the runtime checks (see {@link getUrlCheck}).
 */
export function appendUrlCheck(members: string[], check: AttributeUrlCheck): void {
  members.push(`url: ${URL_CHECKS[check]}`);
  if (check === 'resource') {
    members.push('resource: true');
  }
}

/**
 * Writes the call checking the URLs an expression binds to an attribute, around the value the server writes (see
 * {@link URL_CHECKS}): `_checkLinkUrl('href', value)`, `_checkUrl('src', value, true)` for an attribute loading a resource.
 *
 * @param name - The name of the attribute.
 * @param expression - The code of the value.
 * @param check - What the runtime checks (see {@link getUrlCheck}).
 * @returns The code of the call.
 */
export function toUrlCheckCall(name: string, expression: string, check: AttributeUrlCheck): string {
  return `${URL_CHECKS[check]}('${name}', ${expression}${check === 'resource' ? ', true' : ''})`;
}
