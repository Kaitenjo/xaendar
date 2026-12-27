import { describe, expect, it } from 'vitest';
import { findClassNameEnd } from './class-name.utils';

describe('findClassNameEnd', () => {
  it.each([
    'active', 'is-active', 'hover:underline', 'py-1.5', 'w-1/2', 'text-[12px]', '[&>p]:mt-4', '[&[data-open]]:flex', 'md:w-[calc(100%-1rem)]', 'data-[state=open]:flex',
    'bg-[url(\'/a.png\')]', '*:p-4', '!mt-0', 'bg-(--accent)/50', 'bg-(image:--photo)'
  ])('reads the whole name %s, up to its value', name => {
    expect(findClassNameEnd(`${name}="{ on() }"`, 0)).toBe(name.length);
    expect(findClassNameEnd(`class.${name}`, 6)).toBe(6 + name.length);
  });

  it.each([
    ['a space', 'on x'],
    ['a line break', 'on\n'],
    ['the end of the tag', 'on>'],
    ['the end of a tag closing itself', 'on/>'],
    ['a / that no name follows', 'on/ >'],
    ['a / the text ends with', 'on/'],
    ['the end of a directive', 'on)'],
    ['the end of a block', 'on}'],
    ['a brace', 'on{'],
    ['an event', 'on(click)="a()"'],
    ['a quote', 'on\'x'],
    ['a double quote', 'on"x'],
    ['a <', 'on<x'],
    ['a \\', 'on\\x'],
    ['a bracket it does not open', 'on]x'],
    ['a bracket it does not close', 'on[12px="{ a() }"'],
    ['a parenthesis it does not close', 'on[(12px]="{ a() }"'],
    ['a bracket holding a space', 'on[a b]'],
    ['a bracket holding a <', 'on[a<b]']
  ])('ends the name at %s', (_description, source) => {
    expect(findClassNameEnd(source, 0)).toBe(2);
  });
});
