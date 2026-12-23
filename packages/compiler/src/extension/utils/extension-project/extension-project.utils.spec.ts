import * as typescript from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { createExtensionProject } from './extension-project.utils';

describe('createExtensionProject', () => {
  it('asks for the program and its checker once, when an extension reads them', () => {
    const checker = {};
    const program = { getTypeChecker: vi.fn(() => checker) } as unknown as typescript.Program;
    const getProgram = vi.fn(() => program);
    const project = createExtensionProject(typescript, getProgram);

    expect(project.typescript).toBe(typescript);
    expect(getProgram).not.toHaveBeenCalled();
    expect(project.checker).toBe(checker);
    expect(project.checker).toBe(checker);
    expect(project.program).toBe(program);
    expect(getProgram).toHaveBeenCalledOnce();
    expect(program.getTypeChecker).toHaveBeenCalledOnce();
  });
});
