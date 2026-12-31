import { afterEach, describe, expect, it, vi } from 'vitest';
import { compileRoutes, recordsOf, RouteRecord } from './route-record.model';

const component = class extends EventTarget {} as unknown as CustomElementConstructor;

describe('RouteRecord', () => {
  it('splits the path into segments and compiles the nested routes', () => {
    const record = new RouteRecord({ path: '/a/:b/', component, children: [{ path: 'c' }] });
    expect(record.segments).toEqual(['a', ':b']);
    expect(record.children.map(child => child.route.path)).toEqual(['c']);
    expect(record.component).toBe(component);
    expect(record.renders).toBe(true);
    expect(record.children[0].renders).toBe(false);
    expect(new RouteRecord({ path: '' }).segments).toEqual([]);
  });

  it('loads the class once, shared by the loadings running meanwhile', async () => {
    const load = vi.fn(() => Promise.resolve(component));
    const record = new RouteRecord({ path: 'a', load });
    expect(record.renders).toBe(true);
    const first = record.load();
    expect(record.load()).toBe(first);
    await first;
    expect(record.component).toBe(component);
    expect(record.load()).toBeUndefined();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('keeps the guards and the redirect, and tells whether it or a nested route has one', () => {
    const guard = () => true;
    const plain = new RouteRecord({ path: 'a', component, children: [{ path: 'b' }] });
    expect([plain.canMatch, plain.canActivate, plain.canDeactivate, plain.redirectTo, plain.guarded]).toEqual([[], [], [], undefined, false]);
    const guarded = new RouteRecord({ path: 'a', canMatch: [guard], canActivate: [guard], canDeactivate: [guard] });
    expect([guarded.canMatch, guarded.canActivate, guarded.canDeactivate, guarded.guarded]).toEqual([[guard], [guard], [guard], true]);
    expect(new RouteRecord({ path: 'a', canActivate: [guard] }).guarded).toBe(true);
    expect(new RouteRecord({ path: 'a', canDeactivate: [guard] }).guarded).toBe(true);
    expect(new RouteRecord({ path: 'a', redirectTo: '/b' }).guarded).toBe(true);
    const preload = () => 1;
    const preloading = new RouteRecord({ path: 'a', preload: { one: preload } });
    expect([preloading.preload, preloading.guarded, plain.preload]).toEqual([[['one', preload]], true, []]);
    expect(new RouteRecord({ path: 'a', children: [{ path: 'b', canMatch: [guard] }] }).guarded).toBe(true);
  });

  it('loads nothing for a route without load', () => {
    expect(new RouteRecord({ path: 'a', component }).load()).toBeUndefined();
    expect(new RouteRecord({ path: 'a' }).load()).toBeUndefined();
  });

  it('tries the loading again after a failure', async () => {
    const error = new Error('offline');
    const load = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce(component);
    const record = new RouteRecord({ path: 'a', load });
    await expect(record.load()).rejects.toBe(error);
    await record.load();
    expect(record.component).toBe(component);
  });

  it('compiles a list in order', () => {
    expect(compileRoutes([{ path: 'a' }, { path: 'b' }]).map(record => record.route.path)).toEqual(['a', 'b']);
  });
});

describe('recordsOf()', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives the routers of the server the same records of a table, and each router its own where there is a document', () => {
    const routes = [{ path: 'a' }];
    expect(recordsOf(routes)).toBe(recordsOf(routes));
    expect(recordsOf([...routes])).not.toBe(recordsOf(routes));
    vi.stubGlobal('document', {});
    expect(recordsOf(routes)).not.toBe(recordsOf(routes));
  });
});
