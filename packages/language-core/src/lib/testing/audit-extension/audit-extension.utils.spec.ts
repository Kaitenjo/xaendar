import { createRegistry, getElementData, parseTemplate, type ElementNode } from '@xaendar/compiler';
import { describe, expect, it } from 'vitest';
import { AUDIT_EXTENSION_NAME, createAuditExtension } from './audit-extension.utils';

describe('createAuditExtension', () => {
  it('takes the audit attribute out of an element, keeping its label and its span', () => {
    const registry = createRegistry([createAuditExtension()]);
    const [audited, plain] = parseTemplate('<b audit="save" title="x">a</b><i title="y">b</i>', registry) as ElementNode[];

    expect(audited.attributes.map(({ name }) => name)).toEqual(['title']);
    expect(getElementData(audited, AUDIT_EXTENSION_NAME)).toEqual({ label: 'save', span: expect.objectContaining({ start: 3 }) });
    expect(plain.extensions).toBeUndefined();
  });
});
