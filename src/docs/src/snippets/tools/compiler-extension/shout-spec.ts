import { parseTemplate } from '@xaendar/compiler';
import { createRegistry, type ExtensionNode } from '@xaendar/compiler/extension';
import { compileWith } from '@xaendar/compiler/testing';
import { compileServer } from '@xaendar/ssr-compiler';
import { describe, expect, it } from 'vitest';
import { analytics } from './analytics';
import audit from './audit';
import shout from './compiler';
import loud from './runtime-call';

describe('@acme/shout', () => {
  it('writes the same functions for the browser and for the server', async () => {
    const { client, server, diagnostics } = await compileWith([shout], '@shout (name()) { <b>{loud}</b> } @other { nobody }', { signals: ['name'], server: compileServer });

    expect(diagnostics).toEqual([]);
    expect(client).toContain('import { _shout, _shoutBang } from \'@acme/shout/runtime\';');
    expect(server).toContain('import { _shoutUpper } from \'@acme/shout/server\';');
    // The browser and the server give the functions of a block the same names: the hydration relies on it
    for (const name of ['shout0', 'shoutOther0']) {
      expect(client).toContain(`function ${name}(`);
      expect(server).toContain(`function ${name}(`);
    }
  });

  it('imports its helpers only for a template using it', async () => {
    const { client, server } = await compileWith([shout], '<p>text</p>', { server: compileServer });

    expect(client).not.toContain('@acme/shout');
    expect(server).not.toContain('@acme/shout');
  });

  it('reads the syntax of its own and renders it on both sides', async () => {
    const { client, server, diagnostics } = await compileWith([shout], '@bang 3;', { server: compileServer });

    expect(diagnostics).toEqual([]);
    expect(client).toContain('_shoutBang(');
    expect(server).toContain('out.push(\'!!!\')');
  });

  it('reports what is wrong where it is written', async () => {
    const { diagnostics } = await compileWith([shout], '@shout (a, b) { x } @bang 0;');

    expect(diagnostics.map(({ message, span }) => [message.split('\n')[0], span])).toEqual([
      ['[TypeChecker] @shout takes one text between parentheses: write @shout (name) { … }', { start: 11, end: 12 }],
      ['[TypeChecker] @bang writes at least one mark: write @bang 1; or more', { start: 20, end: 28 }]
    ]);
  });

  it('shows the editor what the extension says of its keyword', () => {
    const source = '@shout (name()) { x }';
    const registry = createRegistry([shout]);
    const [node] = parseTemplate(source, registry) as ExtensionNode[];
    const editor = registry.getEditor('@acme/shout');

    expect(editor?.hover?.(node, { templatePath: '/app/page.xd.component.html', source, offset: 2, registry })?.contents).toContain('@shout');
    expect(editor?.hover?.(node, { templatePath: '/app/page.xd.component.html', source, offset: 12, registry })).toBeUndefined();
  });
});

describe('@acme/audit', () => {
  it('takes the attribute out: the code is the one of the element without it', async () => {
    const audited = await compileWith([audit], '<button audit="save-order">Save</button>', { server: compileServer });
    const plain = await compileWith([audit], '<button>Save</button>', { server: compileServer });

    expect(audited.diagnostics).toEqual([]);
    expect(audited.client).toBe(plain.client);
    expect(audited.server).toBe(plain.server);
  });

  it('is an ordinary attribute where the extension is not registered', async () => {
    const { client } = await compileWith([], '<button audit="save-order">Save</button>');

    expect(client).toContain('audit');
  });

  it('reports a label that is bound, and an audited element inside another', async () => {
    const bound = await compileWith([audit], '<button audit="{label()}">Save</button>', { signals: ['label'] });
    const nested = await compileWith([audit], '<div audit="page"><p><button audit="save">Save</button></p></div>');

    expect(bound.diagnostics).toHaveLength(1);
    expect(bound.diagnostics[0].message).toContain('audit on <button> takes a static label');
    expect(nested.diagnostics).toHaveLength(1);
    expect(nested.diagnostics[0].message).toContain('<div> is audited and holds an audited element');
  });
});

describe('@acme/loud', () => {
  it('calls its function on both sides, for a text and for an expression', async () => {
    const { client, server, diagnostics } = await compileWith([loud], '<h1 title="Hi">{ name() }</h1>', { signals: ['name'], server: compileServer });

    expect(diagnostics).toEqual([]);
    for (const code of [client, server]) {
      expect(code).toContain('import { loud } from \'@acme/loud/runtime\';');
      expect(code).toContain('loud(\'Hi\')');
      expect(code).toContain('loud(this.name())');
    }
  });
});

describe('@acme/analytics', () => {
  it('writes the prefix of the project on both sides, in a block too', async () => {
    const { client, server, diagnostics } = await compileWith([analytics({ prefix: 'acme' })], '@if (open()) { <button data-event="save">Save</button> }', { signals: ['open'], server: compileServer });

    expect(diagnostics).toEqual([]);
    expect(client).toContain('acme.save');
    expect(server).toContain('acme.save');
  });
});
